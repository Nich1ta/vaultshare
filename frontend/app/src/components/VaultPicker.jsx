/*
 * A dialog for choosing files from the personal vault: browse folders or
 * search by name and #tag, and tick any number of files. It only returns
 * the chosen files; the caller decides what to do with them.
 */
import { useEffect, useState } from "react";
import ClippedText from "./ClippedText.jsx";
import Dialog from "./Dialog.jsx";
import { TypeBadge } from "./FileViews.jsx";
import { ChevronIcon, FilesIcon as FolderIcon } from "./Icons.jsx";
import { formatSize, loadVaultIndex, matchesQuery, pathLabel } from "../vault.js";

export default function VaultPicker({ session, title, confirmLabel, onConfirm, onClose }) {
  const [index, setIndex] = useState(null);
  const [error, setError] = useState("");
  const [path, setPath] = useState([]);
  const [filter, setFilter] = useState("");
  const [selected, setSelected] = useState(() => new Map());

  useEffect(() => {
    let cancelled = false;
    loadVaultIndex(session)
      .then((loaded) => {
        if (!cancelled) setIndex(loaded);
      })
      .catch((err) => {
        if (!cancelled) setError(err.message);
      });
    return () => {
      cancelled = true;
    };
  }, [session]);

  function toggle(file) {
    setSelected((current) => {
      const next = new Map(current);
      if (next.has(file.id)) next.delete(file.id);
      else next.set(file.id, file);
      return next;
    });
  }

  const folderId = path.length ? path[path.length - 1].id : null;
  const needle = filter.trim();
  const folders =
    index && !needle ? index.folders.filter((folder) => (folder.parentId ?? null) === folderId) : [];
  const files = !index
    ? []
    : needle
      ? index.files.filter((file) => !file.unreadable && matchesQuery(file, needle))
      : index.files.filter((file) => !file.unreadable && (file.folderId ?? null) === folderId);
  const crumbs = [{ id: null, name: "My files" }, ...path];

  return (
    <Dialog title={title} onClose={onClose}>
      <input
        type="search"
        className="picker-filter"
        aria-label="Search your vault"
        placeholder="Search your vault, or #tag..."
        value={filter}
        onChange={(event) => setFilter(event.target.value)}
      />

      {!needle && (
        <nav className="picker-crumbs" aria-label="Folder path">
          {crumbs.map((crumb, position) => (
            <span key={crumb.id ?? "root"}>
              {position > 0 && " / "}
              {position === crumbs.length - 1 ? (
                <strong>{crumb.name}</strong>
              ) : (
                <button className="link" onClick={() => setPath(path.slice(0, position))}>
                  {crumb.name}
                </button>
              )}
            </span>
          ))}
        </nav>
      )}

      <ul className="folder-picker vault-picker">
        {!index && !error && <li className="picker-empty">Decrypting your vault...</li>}
        {folders.map((folder) => (
          <li key={folder.id} className="picker-row">
            <button
              className="picker-option"
              disabled={folder.unreadable}
              onClick={() => setPath([...path, { id: folder.id, name: folder.name }])}
            >
              <FolderIcon />
              <ClippedText className="nav-label">{folder.name}</ClippedText>
              <span className="picker-note">
                <ChevronIcon />
              </span>
            </button>
          </li>
        ))}
        {files.map((file) => (
          <li key={file.id}>
            <label className={selected.has(file.id) ? "picker-file selected" : "picker-file"}>
              <input type="checkbox" checked={selected.has(file.id)} onChange={() => toggle(file)} />
              <TypeBadge file={file} />
              <span className="picker-text">
                <ClippedText className="nav-label">{file.name}</ClippedText>
                {needle && <span className="picker-path">in {pathLabel(file.path)}</span>}
              </span>
              <span className="picker-note">{formatSize(file.size)}</span>
            </label>
          </li>
        ))}
        {index && folders.length === 0 && files.length === 0 && (
          <li className="picker-empty">{needle ? `Nothing matches "${needle}"` : "This folder is empty"}</li>
        )}
      </ul>

      {error && <p className="error">{error}</p>}
      <div className="dialog-actions picker-actions">
        <span className="picker-count">
          {selected.size} {selected.size === 1 ? "file" : "files"} selected
        </span>
        <button className="secondary" onClick={onClose}>
          Cancel
        </button>
        <button
          disabled={selected.size === 0}
          onClick={() => {
            onConfirm([...selected.values()]);
            onClose();
          }}
        >
          {confirmLabel}
        </button>
      </div>
    </Dialog>
  );
}
