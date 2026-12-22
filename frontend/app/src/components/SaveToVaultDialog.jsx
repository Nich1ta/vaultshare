/*
 * Asks where in the personal vault a group file should be saved. It only
 * returns the chosen folder (null for the top level) and its label; the
 * caller makes the copy.
 */
import { useEffect, useState } from "react";
import { loadFolderTree, pathLabel } from "../vault.js";
import Dialog from "./Dialog.jsx";
import FolderPicker from "./FolderPicker.jsx";

export default function SaveToVaultDialog({ session, file, onConfirm, onClose }) {
  const [tree, setTree] = useState(null);
  const [target, setTarget] = useState(null);
  const [error, setError] = useState("");

  useEffect(() => {
    let cancelled = false;
    loadFolderTree(session)
      .then((loaded) => {
        if (!cancelled) setTree(loaded);
      })
      .catch((err) => {
        if (!cancelled) setError(err.message);
      });
    return () => {
      cancelled = true;
    };
  }, [session]);

  function confirm() {
    const folder = tree.find((other) => other.id === target);
    onConfirm(target, pathLabel(folder ? folder.fullPath : []));
    onClose();
  }

  return (
    <Dialog title={`Save "${file.name}" to your vault`} onClose={onClose}>
      {!tree && !error && <p className="empty">Decrypting your folders...</p>}
      {tree && <FolderPicker tree={tree} target={target} onSelect={setTarget} />}
      <p className="hint">
        This makes a separate copy, encrypted with a new key that only you have. It counts toward your storage, and
        stays yours if the file is deleted or you leave the group.
      </p>
      {error && <p className="error">{error}</p>}
      <div className="dialog-actions">
        <button className="secondary" onClick={onClose}>
          Cancel
        </button>
        <button onClick={confirm} disabled={!tree}>
          Save here
        </button>
      </div>
    </Dialog>
  );
}
