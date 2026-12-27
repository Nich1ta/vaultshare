/*
 * Favorites, built on the API client. A star belongs to one user: the other
 * members of a group never see it. The list mixes personal files, opened with
 * the private key, and group files, opened with the key of their group.
 */
import { api } from "./api.js";
import { listGroups } from "./groups.js";
import { loadFolderTree, openFileWithKey, pathLabel } from "./vault.js";

export function setFavorite(file, favorite) {
  return api(`/files/${file.id}/favorite`, { method: favorite ? "PUT" : "DELETE" });
}

export async function listFavorites(session) {
  const files = await api("/files/favorites");
  const [groups, folders] = await Promise.all([
    files.some((file) => file.groupId) ? listGroups(session) : [],
    files.some((file) => file.folderId) ? loadFolderTree(session) : [],
  ]);

  return Promise.all(
    files.map(async (file) => {
      if (file.groupId) {
        const group = groups.find((other) => other.id === file.groupId);
        const opened = await openFileWithKey(group?.groupKey, file);
        return { ...opened, location: `Groups / ${group?.name ?? "Unknown group"}` };
      }
      const opened = await openFileWithKey(session.privateKey, file);
      const path = folders.find((folder) => folder.id === file.folderId)?.fullPath ?? [];
      return { ...opened, path, location: pathLabel(path) };
    }),
  );
}
