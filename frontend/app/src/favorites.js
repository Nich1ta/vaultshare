/*
 * Favorites, built on the API client. A star belongs to one user: the other
 * members of a group never see it.
 */
import { api } from "./api.js";
import { openLocatedFiles } from "./located-files.js";

export function setFavorite(file, favorite) {
  return api(`/files/${file.id}/favorite`, { method: favorite ? "PUT" : "DELETE" });
}

export async function listFavorites(session) {
  return openLocatedFiles(session, await api("/files/favorites"));
}
