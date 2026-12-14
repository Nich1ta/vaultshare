/*
 * Remembers whether files are shown as a grid or a list. The choice is a
 * harmless display preference, so it is kept in localStorage when available.
 */
import { useState } from "react";

const VIEW_KEY = "vaultshare.view";

function readViewPreference() {
  try {
    return localStorage.getItem(VIEW_KEY) === "list" ? "list" : "grid";
  } catch {
    return "grid";
  }
}

export default function useViewPreference() {
  const [view, setView] = useState(readViewPreference);

  function changeView(next) {
    setView(next);
    try {
      localStorage.setItem(VIEW_KEY, next);
    } catch {
      return;
    }
  }

  return [view, changeView];
}
