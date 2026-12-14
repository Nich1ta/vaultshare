import { useState } from "react";
import { changeName } from "../account.js";
import { useAuth } from "../auth/AuthContext.js";
import StorageMeter from "../components/StorageMeter.jsx";
import { formatFullDate } from "../vault.js";

const MAX_NAME_LENGTH = 100;

function NameField() {
  const { session, updateUser } = useAuth();
  const [editing, setEditing] = useState(false);
  const [value, setValue] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [saved, setSaved] = useState(false);

  function startEditing() {
    setValue(session.user.name);
    setError("");
    setSaved(false);
    setEditing(true);
  }

  async function submit(event) {
    event.preventDefault();
    const name = value.trim();
    if (!name) return;
    if (name === session.user.name) {
      setEditing(false);
      return;
    }
    setSaving(true);
    setError("");
    try {
      updateUser({ name: await changeName(name) });
      setEditing(false);
      setSaved(true);
    } catch (err) {
      setError(err.message);
    } finally {
      setSaving(false);
    }
  }

  if (!editing) {
    return (
      <dd className="editable">
        <span>{session.user.name}</span>
        {saved && <span className="saved">Saved</span>}
        <button className="link-inline" onClick={startEditing}>
          Change
        </button>
      </dd>
    );
  }

  return (
    <dd>
      <form className="inline-form" onSubmit={submit}>
        <input
          autoFocus
          aria-label="Name"
          value={value}
          maxLength={MAX_NAME_LENGTH}
          onChange={(event) => setValue(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === "Escape") setEditing(false);
          }}
        />
        <button type="submit" disabled={saving || !value.trim()}>
          {saving ? "Saving..." : "Save"}
        </button>
        <button type="button" className="secondary" onClick={() => setEditing(false)} disabled={saving}>
          Cancel
        </button>
      </form>
      <p className="hint">Group members see this name.</p>
      {error && <p className="error">{error}</p>}
    </dd>
  );
}

export default function Settings() {
  const { session, profile } = useAuth();

  return (
    <>
      <h2>Settings</h2>

      <section className="settings-card">
        <h3 className="section-label">Account</h3>
        <dl className="details">
          <dt>Name</dt>
          <NameField />
          <dt>Email</dt>
          <dd>{session.user.email}</dd>
          {profile && (
            <>
              <dt>Member since</dt>
              <dd>{formatFullDate(profile.createdAt)}</dd>
            </>
          )}
        </dl>
      </section>

      <section className="settings-card">
        <h3 className="section-label">Storage</h3>
        <StorageMeter profile={profile} detailed />
      </section>
    </>
  );
}
