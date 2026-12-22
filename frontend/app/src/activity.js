/*
 * Activity: the events of one group, of all the user's groups, and the
 * account security log. The server only knows ids, so the names of groups
 * and files are added here, after decrypting them in the browser.
 */
import { api } from "./api.js";
import { listGroupFiles, listGroups } from "./groups.js";

export function listGroupActivity(groupId) {
  return api(`/groups/${encodeURIComponent(groupId)}/activity`);
}

export function listSecurityEvents() {
  return api("/activity/security");
}

export function fileNames(files) {
  return new Map(files.filter((file) => !file.unreadable).map((file) => [file.id, file.name]));
}

async function eventsOf(groupId) {
  if (!groupId) return api("/activity/groups");
  const events = await listGroupActivity(groupId);
  return events.map((event) => ({ ...event, groupId }));
}

export async function loadGroupsActivity(session, groupId) {
  const [groups, events] = await Promise.all([listGroups(session), eventsOf(groupId)]);
  const withUploads = new Set(
    events.filter((event) => event.action === "file_uploaded").map((event) => event.groupId),
  );
  const fileLists = await Promise.all(
    groups
      .filter((group) => !group.locked && withUploads.has(group.id))
      .map((group) => listGroupFiles(group).catch(() => [])),
  );
  return {
    events,
    groups: new Map(groups.map((group) => [group.id, group])),
    names: fileNames(fileLists.flat()),
  };
}
