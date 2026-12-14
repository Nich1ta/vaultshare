/*
 * Dialogs shared by pages that manage files: renaming, confirming a
 * dangerous action, and editing tags. Each keeps its own form state and
 * calls an async callback; errors from the callback are shown inside.
 */
import { useState } from "react";
import Dialog from "./Dialog.jsx";
import { MAX_TAG_LENGTH, MAX_TAGS, normalizeTag } from "../vault.js";

export function RenameDialog({ title, initialName, isFile, takenNames = [], onSave, onClose }) {
  const [value, setValue] = useState(initialName);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  function selectBaseName(event) {
    const dot = event.target.value.lastIndexOf(".");
    event.target.setSelectionRange(0, isFile && dot > 0 ? dot : event.target.value.length);
  }

  async function submit(event) {
    event.preventDefault();
    const name = value.trim();
    if (!name) return;
    if (name === initialName) return onClose();
    if (takenNames.includes(name)) {
      setError("This name is already taken here.");
      return;
    }
    setBusy(true);
    try {
      await onSave(name);
      onClose();
    } catch (err) {
      setError(err.message);
      setBusy(false);
    }
  }

  return (
    <Dialog title={title} onClose={() => !busy && onClose()}>
      <form onSubmit={submit}>
        <input
          autoFocus
          aria-label="New name"
          value={value}
          maxLength={isFile ? 255 : 100}
          onFocus={selectBaseName}
          onChange={(event) => {
            setValue(event.target.value);
            setError("");
          }}
        />
        {error && <p className="error">{error}</p>}
        <div className="dialog-actions">
          <button type="button" className="secondary" onClick={onClose} disabled={busy}>
            Cancel
          </button>
          <button type="submit" disabled={busy || !value.trim()}>
            {busy ? "Saving..." : "Rename"}
          </button>
        </div>
      </form>
    </Dialog>
  );
}

export function ConfirmDialog({ title, confirmLabel, busyLabel, onConfirm, onClose, children }) {
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function confirm() {
    setBusy(true);
    try {
      await onConfirm();
      onClose();
    } catch (err) {
      setError(err.message);
      setBusy(false);
    }
  }

  return (
    <Dialog title={title} onClose={() => !busy && onClose()}>
      {children}
      {error && <p className="error">{error}</p>}
      <div className="dialog-actions">
        <button className="secondary" onClick={onClose} disabled={busy}>
          Cancel
        </button>
        <button className="danger" onClick={confirm} disabled={busy}>
          {busy ? busyLabel : confirmLabel}
        </button>
      </div>
    </Dialog>
  );
}

export function TagsDialog({ fileName, initialTags, onSave, onClose }) {
  const [tags, setTags] = useState(initialTags);
  const [input, setInput] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  function withTag(text) {
    const tag = normalizeTag(text);
    if (!tag || tags.includes(tag)) return tags;
    if (tags.length >= MAX_TAGS) {
      setError(`A file can have up to ${MAX_TAGS} tags.`);
      return null;
    }
    return [...tags, tag];
  }

  function handleKey(event) {
    if ((event.key === "Enter" || event.key === ",") && input.trim()) {
      event.preventDefault();
      const next = withTag(input);
      if (next) {
        setTags(next);
        setInput("");
      }
    } else if (event.key === "Backspace" && !input && tags.length > 0) {
      setTags(tags.slice(0, -1));
    }
  }

  async function submit(event) {
    event.preventDefault();
    const next = input.trim() ? withTag(input) : tags;
    if (!next) return;
    setBusy(true);
    try {
      await onSave(next);
      onClose();
    } catch (err) {
      setError(err.message);
      setBusy(false);
    }
  }

  return (
    <Dialog title={`Tags for "${fileName}"`} onClose={() => !busy && onClose()}>
      <form onSubmit={submit}>
        <div className="tag-editor">
          {tags.map((tag) => (
            <span className="tag removable" key={tag}>
              #{tag}
              <button
                type="button"
                aria-label={`Remove tag ${tag}`}
                onClick={() => setTags(tags.filter((other) => other !== tag))}
              >
                ×
              </button>
            </span>
          ))}
          <input
            autoFocus
            aria-label="New tag"
            placeholder={tags.length ? "Add another..." : "e.g. exams, receipts"}
            value={input}
            maxLength={MAX_TAG_LENGTH + 1}
            onChange={(event) => {
              setInput(event.target.value);
              setError("");
            }}
            onKeyDown={handleKey}
          />
        </div>
        <p className="hint">Press Enter or comma to add a tag. Tags are encrypted.</p>
        {error && <p className="error">{error}</p>}
        <div className="dialog-actions">
          <button type="button" className="secondary" onClick={onClose} disabled={busy}>
            Cancel
          </button>
          <button type="submit" disabled={busy}>
            {busy ? "Saving..." : "Save tags"}
          </button>
        </div>
      </form>
    </Dialog>
  );
}
