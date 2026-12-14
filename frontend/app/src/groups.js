/*
 * Group operations, built on the API client and the crypto module. Every group
 * has its own AES key, stored on the server wrapped with each member's public
 * key, and the group name is encrypted with it. A member still waiting for
 * their copy of the key can see that the group exists, but not its name.
 */
import { api } from "./api.js";
import * as c from "./crypto.js";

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
