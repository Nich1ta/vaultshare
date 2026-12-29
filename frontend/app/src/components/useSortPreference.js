/*
 * Remembers the order chosen for files and folders. Like the grid or list view,
 * it is a harmless display preference, so it is kept in localStorage when
 * available.
 */
import { useState } from "react";
import { DEFAULT_SORT, isSort } from "../file-lists.js";

const SORT_KEY = "vaultshare.sort";

function readSortPreference() {
  try {
    const saved = localStorage.getItem(SORT_KEY);
    return isSort(saved) ? saved : DEFAULT_SORT;
  } catch {
    return DEFAULT_SORT;
  }
}

export default function useSortPreference() {
  const [sort, setSort] = useState(readSortPreference);

  function changeSort(next) {
    setSort(next);
    try {
      localStorage.setItem(SORT_KEY, next);
    } catch {
      return;
    }
  }

  return [sort, changeSort];
}
