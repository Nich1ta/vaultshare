/*
 * Settings: account details, storage, password, sessions and account deletion.
 */
import { useState } from "react";
import { accountErrorMessage, changeName, logOutEverywhere } from "../account.js";
import { useAuth } from "../auth/AuthContext.js";
import { forgetEmail } from "../auth/remembered-email.js";
import { ChangePasswordDialog, DeleteAccountDialog } from "../components/AccountDialogs.jsx";
import { ConfirmDialog } from "../components/FileDialogs.jsx";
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
  const { session, profile, signOut } = useAuth();
  const [dialog, setDialog] = useState(null);
  const [passwordChanged, setPasswordChanged] = useState(false);
  const closeDialog = () => setDialog(null);

  async function endAllSessions() {
    try {
      await logOutEverywhere();
    } catch (err) {
      throw new Error(accountErrorMessage(err), { cause: err });
    }
    signOut("You're logged out on every device.");
  }

  function leaveForGood() {
    forgetEmail();
    signOut("Your account and all your files were deleted.");
  }

  return (
    <div className="settings-page">
      <h2>Settings</h2>

      <div className="settings-columns">
        <div>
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
        </div>

        <div>
          <section className="settings-card">
            <h3 className="section-label">Security</h3>
            <div className="setting-row">
              <div>
                <p>Password</p>
                <p className="hint">It also protects your encryption keys. Changing it logs out your other devices.</p>
                {passwordChanged && (
                  <p className="saved" role="status">
                    Password changed. Your other devices were logged out.
                  </p>
                )}
              </div>
              <button
                className="secondary"
                onClick={() => {
                  setPasswordChanged(false);
                  setDialog("password");
                }}
              >
                Change password
              </button>
            </div>
            <div className="setting-row">
              <div>
                <p>Log out everywhere</p>
                <p className="hint">Ends every session, including this one. Useful if you left a device logged in.</p>
              </div>
              <button className="secondary" onClick={() => setDialog("sessions")}>
                Log out everywhere
              </button>
            </div>
          </section>

          <section className="settings-card">
            <h3 className="section-label">Delete account</h3>
            <div className="setting-row">
              <p className="hint">Deletes your account and every file you uploaded, forever.</p>
              <button className="danger" onClick={() => setDialog("delete")}>
                Delete account
              </button>
            </div>
          </section>
        </div>
      </div>

      {dialog === "password" && (
        <ChangePasswordDialog
          onChanged={() => {
            setPasswordChanged(true);
            closeDialog();
          }}
          onClose={closeDialog}
        />
      )}
      {dialog === "sessions" && (
        <ConfirmDialog
          title="Log out everywhere?"
          confirmLabel="Log out everywhere"
          busyLabel="Logging out..."
          onConfirm={endAllSessions}
          onClose={closeDialog}
        >
          <p>Every device, including this one, will have to log in again. Your files aren&apos;t touched.</p>
        </ConfirmDialog>
      )}
      {dialog === "delete" && <DeleteAccountDialog onDeleted={leaveForGood} onClose={closeDialog} />}
    </div>
  );
}
