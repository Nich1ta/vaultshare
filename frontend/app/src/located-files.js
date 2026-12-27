/*
 * Opens lists that mix personal files, read with the private key, and group
 * files, read with the key of their group. Each file also gets the place where
 * it is kept and whether the user may change it. Used by the favorites and the
 * expiring documents.
 */
import { listGroups } from "./groups.js";
import { loadFolderTree, openFileWithKey, pathLabel } from "./vault.js";

function groupsFor(session, files) {
  return files.some((file) => file.groupId) ? listGroups(session) : [];
}

function openWithGroups(session, groups, file) {
  const key = file.groupId ? groups.find((group) => group.id === file.groupId)?.groupKey : session.privateKey;
  return openFileWithKey(key, file);
}

export async function openFiles(session, files) {
  const groups = await groupsFor(session, files);
  return Promise.all(files.map((file) => openWithGroups(session, groups, file)));
}

export async function openLocatedFiles(session, files) {
  const [groups, folders] = await Promise.all([
    groupsFor(session, files),
    files.some((file) => file.folderId) ? loadFolderTree(session) : [],
  ]);

  return Promise.all(
    files.map(async (file) => {
      const opened = await openWithGroups(session, groups, file);
      if (file.groupId) {
        const group = groups.find((other) => other.id === file.groupId);
        return {
          ...opened,
          location: `Groups / ${group?.name ?? "Unknown group"}`,
          canModify: file.ownerId === session.user.id || group?.role === "owner" || group?.role === "admin",
        };
      }
      const path = folders.find((folder) => folder.id === file.folderId)?.fullPath ?? [];
      return { ...opened, path, location: pathLabel(path), canModify: true };
    }),
  );
}
