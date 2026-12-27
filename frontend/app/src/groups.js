/*
 * Group operations, built on the API client and the crypto module. Every group
 * has its own AES key, stored on the server wrapped with each member's public
 * key, and the group name is encrypted with it. A member still waiting for
 * their copy of the key can see that the group exists, but not its name.
 */
import { api } from "./api.js";
import * as c from "./crypto.js";
import { downloadFile, listFiles, openFileWithKey, uniqueName, uploadEncrypted, uploadFile } from "./vault.js";

async function openGroup(session, group) {
  if (!group.encryptedGroupKey) return { ...group, name: "Waiting for access", locked: true };
  try {
    const groupKey = await c.openGroupKey(group.encryptedGroupKey, session.privateKey);
    return { ...group, groupKey, name: await c.decryptText(group.encryptedName, groupKey) };
  } catch {
    return { ...group, name: "Unreadable group", locked: true };
  }
}

export async function listGroups(session) {
  const groups = await api("/groups");
  return Promise.all(groups.map((group) => openGroup(session, group)));
}

export async function createGroup(session, name) {
  const { groupKey, encryptedName, encryptedGroupKey } = await c.createGroupKeys(name, session.publicKey);
  const group = await api("/groups", { method: "POST", json: { encryptedName, encryptedGroupKey } });
  return { ...group, groupKey, name };
}

export async function loadGroup(session, groupId) {
  const group = await api(`/groups/${encodeURIComponent(groupId)}`);
  return openGroup(session, group);
}

export async function listGroupFiles(group) {
  const files = await api(`/files?groupId=${encodeURIComponent(group.id)}`);
  return Promise.all(files.map((file) => openFileWithKey(group.groupKey, file)));
}

export function uploadGroupFile(group, file, name) {
  return uploadEncrypted(group.groupKey, file, name, { groupId: group.id, keyVersion: group.keyVersion });
}

export async function copyToGroup(group, file, name) {
  const plaintext = await downloadFile(file);
  const copy = new File([plaintext], name, { type: file.mimeType });
  return uploadEncrypted(group.groupKey, copy, name, { groupId: group.id, keyVersion: group.keyVersion }, {
    tags: file.tags,
    expiry: file.expiry,
  });
}

export async function saveToVault(session, file, folderId) {
  const plaintext = await downloadFile(file);
  const neighbours = await listFiles(session, folderId);
  const name = uniqueName(file.name, new Set(neighbours.map((other) => other.name)));
  const copy = new File([plaintext], name, { type: file.mimeType });
  return uploadFile(session, copy, folderId, name, { tags: file.tags, expiry: file.expiry });
}

export async function renameGroup(group, name) {
  await api(`/groups/${group.id}`, {
    method: "PATCH",
    json: { encryptedName: await c.encryptText(name, group.groupKey), keyVersion: group.keyVersion },
  });
  return { ...group, name };
}

export function deleteGroup(group) {
  return api(`/groups/${group.id}`, { method: "DELETE" });
}

export function createInvite(group, email, role) {
  return api(`/groups/${group.id}/invites`, { method: "POST", json: { email: email.trim(), role } });
}

export function listInvites(group) {
  return api(`/groups/${group.id}/invites`);
}

export function cancelInvite(group, inviteId) {
  return api(`/groups/${group.id}/invites/${inviteId}`, { method: "DELETE" });
}

export function listMyInvitations() {
  return api("/invites");
}

export function declineInvitation(inviteId) {
  return api(`/invites/${encodeURIComponent(inviteId)}`, { method: "DELETE" });
}

export function acceptInvite(inviteId, signature) {
  return api(`/invites/${encodeURIComponent(inviteId)}/accept`, { method: "POST", json: { signature } });
}

export async function sendKeyToMember(group, member) {
  const encryptedGroupKey = await c.wrapGroupKeyForMember(group.groupKey, member.publicKey);
  return api(`/groups/${group.id}/members/${member.userId}`, { method: "PATCH", json: { encryptedGroupKey } });
}

export function changeRole(group, member, role) {
  return api(`/groups/${group.id}/members/${member.userId}`, { method: "PATCH", json: { role } });
}

export function removeMember(group, member) {
  return api(`/groups/${group.id}/members/${member.userId}`, { method: "DELETE" });
}

export function leaveGroup(session, group) {
  return api(`/groups/${group.id}/members/${session.user.id}`, { method: "DELETE" });
}

export function transferOwnership(group, member) {
  return api(`/groups/${group.id}/transfer`, { method: "POST", json: { userId: member.userId } });
}

async function rotateKey(group) {
  const files = await listGroupFiles(group);
  if (files.some((file) => file.unreadable)) {
    throw new Error("some files can't be read with the current key. Delete them, then reload the group");
  }
  const { groupKey, body } = await c.rotateGroupKey({
    oldGroupKey: group.groupKey,
    name: group.name,
    keyVersion: group.keyVersion,
    members: group.members.filter((member) => member.status === "active"),
    files,
  });
  await api(`/groups/${group.id}/keys`, { method: "PUT", json: body });
  return { ...group, groupKey, keyVersion: body.keyVersion, needsRotation: false };
}

export async function replaceGroupKey(session, group) {
  try {
    return await rotateKey(group);
  } catch (err) {
    if (err.status !== 400 && err.status !== 409) throw err;
    const latest = await loadGroup(session, group.id);
    return latest.needsRotation ? rotateKey(latest) : latest;
  }
}

export const ROLE_LABELS = {
  owner: "Owner",
  admin: "Admin",
  member: "Member",
  "read-only": "Read-only",
};
