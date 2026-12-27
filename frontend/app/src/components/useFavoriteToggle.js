/*
 * Adds or removes a star. The page changes right away through
 * onChange(file, favorite), and goes back if the server refuses. Clicks on a
 * file whose request is still running are ignored, so requests can't overlap.
 */
import { useRef } from "react";
import { setFavorite } from "../favorites.js";

export default function useFavoriteToggle(onChange, onError) {
  const pending = useRef(new Set());

  return async function toggleFavorite(file) {
    if (pending.current.has(file.id)) return;
    const favorite = !file.favorite;
    pending.current.add(file.id);
    onError("");
    onChange(file, favorite);
    try {
      await setFavorite(file, favorite);
    } catch (err) {
      onChange(file, !favorite);
      onError(`Couldn't ${favorite ? "add" : "remove"} the star on ${file.name}: ${err.message}`);
    } finally {
      pending.current.delete(file.id);
    }
  };
}
