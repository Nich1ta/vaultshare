/*
 * Dialogs of the Settings page that ask for the password: changing it and
 * deleting the account. The password never leaves the browser: only the keys
 * derived from it do. The groups the user owns must be transferred or deleted
 * before the account, so that dialog lists them first.
 */
import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { accountErrorMessage, changePassword, deleteAccount, MIN_PASSWORD_LENGTH } from "../account.js";
import { useAuth } from "../auth/AuthContext.js";
import { listGroups } from "../groups.js";
import Dialog from "./Dialog.jsx";

export function ChangePasswordDialog({ onChanged, onClose }) {
  const { session, updateSession } = useAuth();
  const [form, setForm] = useState({ current: "", password: "", confirm: "" });
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  function update(field) {
    return (event) => {
      setForm({ ...form, [field]: event.target.value });
      setError("");
    };
  }

  async function submit(event) {
    event.preventDefault();
    if (form.password.length < MIN_PASSWORD_LENGTH) {
      setError(`Use at least ${MIN_PASSWORD_LENGTH} characters: this password also protects your encryption keys.`);
      return;
    }
    if (form.password !== form.confirm) {
      setError("The two new passwords don't match.");
      return;
    }
    if (form.password === form.current) {
      setError("The new password is the same as the current one.");
      return;
    }
    setBusy(true);
    setError("");
    try {
      updateSession(await changePassword(session, { currentPassword: form.current, newPassword: form.password }));
      onChanged();
    } catch (err) {
      setError(accountErrorMessage(err));
      setBusy(false);
    }
  }

  return (
    <Dialog title="Change password" onClose={() => !busy && onClose()}>
      <form onSubmit={submit}>
        <input type="email" autoComplete="username" value={session.user.email} readOnly hidden />

        <label htmlFor="current-password">Current password</label>
        <input
          type="password"
          id="current-password"
          autoFocus
          required
          autoComplete="current-password"
          value={form.current}
          onChange={update("current")}
        />

        <label htmlFor="new-password">New password</label>
        <input
          type="password"
          id="new-password"
          required
          minLength={MIN_PASSWORD_LENGTH}
          autoComplete="new-password"
          value={form.password}
          onChange={update("password")}
        />

        <label htmlFor="confirm-new-password">Confirm new password</label>
        <input
          type="password"
          id="confirm-new-password"
          required
          autoComplete="new-password"
          value={form.confirm}
          onChange={update("confirm")}
        />

        <p className="hint">
          Your files aren&apos;t touched and your recovery key stays the same. Your other devices are logged out.
        </p>
        {error && <p className="error">{error}</p>}
        <div className="dialog-actions">
          <button type="button" className="secondary" onClick={onClose} disabled={busy}>
            Cancel
          </button>
          <button type="submit" disabled={busy}>
            {busy ? "Changing..." : "Change password"}
          </button>
        </div>
      </form>
    </Dialog>
  );
}

export function DeleteAccountDialog({ onDeleted, onClose }) {
  const { session } = useAuth();
  const [ownedGroups, setOwnedGroups] = useState(null);
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let cancelled = false;
    listGroups(session)
      .then((groups) => {
        if (!cancelled) setOwnedGroups(groups.filter((group) => group.role === "owner"));
      })
      .catch((err) => {
        if (!cancelled) setError(accountErrorMessage(err));
      });
    return () => {
      cancelled = true;
    };
  }, [session]);

  async function submit(event) {
    event.preventDefault();
    setBusy(true);
    setError("");
    try {
      await deleteAccount(session, password);
      onDeleted();
    } catch (err) {
      setError(accountErrorMessage(err));
      setBusy(false);
    }
  }

  if (!ownedGroups || ownedGroups.length > 0) {
    return (
      <Dialog title="Delete account" onClose={onClose}>
        {ownedGroups && (
          <>
            <p>You own these groups. Transfer them to another member or delete them first:</p>
            <ul className="owned-groups">
              {ownedGroups.map((group) => (
                <li key={group.id}>
                  <Link to={`/groups/${group.id}`}>{group.name}</Link>
                </li>
              ))}
            </ul>
          </>
        )}
        {!ownedGroups && !error && <p>Checking your groups...</p>}
        {error && <p className="error">{error}</p>}
        <div className="dialog-actions">
          <button type="button" className="secondary" onClick={onClose}>
            Close
          </button>
        </div>
      </Dialog>
    );
  }

  return (
    <Dialog title="Delete account" onClose={() => !busy && onClose()}>
      <form onSubmit={submit}>
        <p>
          This deletes your account, your folders and <strong>every file you uploaded</strong>, including the ones
          you shared in groups. It can&apos;t be undone, not even with the recovery key.
        </p>
        <input type="email" autoComplete="username" value={session.user.email} readOnly hidden />
        <label htmlFor="delete-password">Enter your password to confirm</label>
        <input
          type="password"
          id="delete-password"
          autoFocus
          required
          autoComplete="current-password"
          value={password}
          onChange={(event) => {
            setPassword(event.target.value);
            setError("");
          }}
        />
        {error && <p className="error">{error}</p>}
        <div className="dialog-actions">
          <button type="button" className="secondary" onClick={onClose} disabled={busy}>
            Cancel
          </button>
          <button type="submit" className="danger" disabled={busy || !password}>
            {busy ? "Deleting..." : "Delete my account"}
          </button>
        </div>
      </form>
    </Dialog>
  );
}
