/*
 * Sets, changes or removes the expiry date of a file. The caller gets the
 * date as "YYYY-MM-DD", or null to remove it; errors are shown inside.
 */
import { useState } from "react";
import Dialog from "./Dialog.jsx";
import { REMINDER_DAYS } from "../expiry.js";

export default function ExpiryDialog({ file, onSave, onClose }) {
  const [value, setValue] = useState(file.expiry ?? "");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function save(expiry) {
    if (expiry === file.expiry) return onClose();
    setBusy(true);
    setError("");
    try {
      await onSave(expiry);
      onClose();
    } catch (err) {
      setError(err.message);
      setBusy(false);
    }
  }

  function submit(event) {
    event.preventDefault();
    save(value);
  }

  return (
    <Dialog title={`Expiry date of "${file.name}"`} onClose={() => !busy && onClose()}>
      <form onSubmit={submit}>
        <input
          autoFocus
          type="date"
          aria-label="Expiry date"
          min="1900-01-01"
          max="9999-12-31"
          value={value}
          onChange={(event) => setValue(event.target.value)}
        />
        <p className="hint">
          You get a reminder in the sidebar from {REMINDER_DAYS} days before. The date is encrypted, and an expired
          file is only marked, never deleted.
          {file.groupId && " Everyone in the group sees this date."}
        </p>
        {error && <p className="error">{error}</p>}
        <div className="dialog-actions">
          {file.expiry && (
            <button type="button" className="secondary dialog-extra" onClick={() => save(null)} disabled={busy}>
              Remove date
            </button>
          )}
          <button type="button" className="secondary" onClick={onClose} disabled={busy}>
            Cancel
          </button>
          <button type="submit" disabled={busy || !value}>
            {busy ? "Saving..." : "Save date"}
          </button>
        </div>
      </form>
    </Dialog>
  );
}
