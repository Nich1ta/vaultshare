/*
 * Choosing one folder of the personal vault, from a tree that opens level by
 * level or a filter by name. Used for moving files and folders, and for
 * saving group files to the vault.
 */
import { useState } from "react";
import { pathLabel } from "../vault.js";
import ClippedText from "./ClippedText.jsx";
import { ChevronIcon, FilesIcon as FolderIcon } from "./Icons.jsx";

export default function FolderPicker({ tree, currentId, movingId, target, onSelect }) {
  const [filter, setFilter] = useState("");
  const [expanded, setExpanded] = useState(() => {
    const current = tree.find((folder) => folder.id === currentId);
    return new Set(current ? current.fullPath.map((folder) => folder.id) : []);
  });

  const children = new Map();
  for (const folder of tree) {
    const key = folder.parentId ?? null;
    if (!children.has(key)) children.set(key, []);
    children.get(key).push(folder);
  }

  function toggle(id) {
    setExpanded((current) => {
      const next = new Set(current);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  function visibleRows(parentId, depth) {
    return (children.get(parentId) || []).flatMap((folder) => [
      { folder, depth },
      ...(expanded.has(folder.id) ? visibleRows(folder.id, depth + 1) : []),
    ]);
  }

  const needle = filter.trim().toLowerCase();
  const root = { id: null, name: "My files", fullPath: [] };
  const rows = needle
    ? tree
        .filter((folder) => folder.name.toLowerCase().includes(needle))
        .map((folder) => ({ folder, depth: 0, showPath: true }))
    : [{ folder: root, depth: 0 }, ...visibleRows(null, 1)];

  return (
    <>
      <input
        type="search"
        className="picker-filter"
        aria-label="Filter folders"
        placeholder="Filter folders..."
        value={filter}
        onChange={(event) => setFilter(event.target.value)}
      />
      <ul className="folder-picker" role="listbox" aria-label="Destination folder">
        {rows.map(({ folder, depth, showPath }) => {
          const current = folder.id === currentId;
          const inside = movingId && folder.fullPath.some((step) => step.id === movingId);
          const hasChildren = folder.id !== null && children.has(folder.id);
          const open = expanded.has(folder.id);
          return (
            <li key={folder.id ?? "root"} className="picker-row" style={{ paddingLeft: depth * 18 }}>
              {hasChildren && !needle ? (
                <button
                  className={open ? "picker-toggle open" : "picker-toggle"}
                  aria-label={open ? `Collapse ${folder.name}` : `Expand ${folder.name}`}
                  aria-expanded={open}
                  onClick={() => toggle(folder.id)}
                >
                  <ChevronIcon />
                </button>
              ) : (
                <span className="picker-toggle-space" />
              )}
              <button
                role="option"
                aria-selected={target === folder.id}
                className={target === folder.id ? "picker-option selected" : "picker-option"}
                disabled={current || inside || folder.unreadable}
                onClick={() => onSelect(folder.id)}
              >
                <FolderIcon />
                <span className="picker-text">
                  <ClippedText className="nav-label">{folder.name}</ClippedText>
                  {showPath && <span className="picker-path">in {pathLabel(folder.fullPath.slice(0, -1))}</span>}
                </span>
                {current && <span className="picker-note">current</span>}
                {folder.id === movingId && <span className="picker-note">this folder</span>}
              </button>
            </li>
          );
        })}
        {rows.length === 0 && <li className="picker-empty">No folder matches &ldquo;{filter.trim()}&rdquo;</li>}
      </ul>
    </>
  );
}
