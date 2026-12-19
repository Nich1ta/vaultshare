/*
 * Invites someone to a group by email. The invitation appears in the app
 * for the account with that email, so no link has to be sent; a link signed
 * with HMAC is still available for sharing it by hand. Both are valid for
 * 7 days and only for that email address.
 */
import { useState } from "react";
import Dialog from "./Dialog.jsx";
import { createInvite } from "../groups.js";
import { formatFullDate } from "../vault.js";

export default function InviteDialog({ group, onCreated, onClose }) {
  const [email, setEmail] = useState("");
  const [role, setRole] = useState("member");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [created, setCreated] = useState(null);
  const [copied, setCopied] = useState(false);

  async function submit(event) {
    event.preventDefault();
    setBusy(true);
    setError("");
    try {
      const invite = await createInvite(group, email, role);
      setCreated({ ...invite, email: email.trim().toLowerCase(), role });
      onCreated();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  async function copy() {
    try {
      await navigator.clipboard.writeText(created.link);
      setCopied(true);
    } catch {
      setError("Couldn't copy automatically: select the link and copy it.");
    }
  }

  if (created) {
    return (
      <Dialog title="Invitation sent" onClose={onClose}>
        <p>
          <strong>{created.email}</strong> will find it under <strong>Invitations</strong> in VaultShare. If they
          don&apos;t have an account yet, it will be waiting for them when they sign up with this email.
        </p>
        <p className="hint">
          Valid until {formatFullDate(created.expiresAt).split(" at")[0]}, and only for this email address.
        </p>
        <details className="invite-extra">
          <summary>Or share a link yourself</summary>
          <input
            className="mono invite-link"
            readOnly
            value={created.link}
            onFocus={(event) => event.target.select()}
          />
          <button type="button" className="secondary" onClick={copy}>
            {copied ? "Copied!" : "Copy link"}
          </button>
        </details>
        {error && <p className="error">{error}</p>}
        <div className="dialog-actions">
          <button
            className="secondary"
            onClick={() => {
              setCreated(null);
              setEmail("");
              setCopied(false);
            }}
          >
            Invite someone else
          </button>
          <button onClick={onClose}>Done</button>
        </div>
      </Dialog>
    );
  }

  return (
    <Dialog title={`Invite to "${group.name}"`} onClose={() => !busy && onClose()}>
      <form onSubmit={submit}>
        <label htmlFor="invite-email">Email</label>
        <input
          id="invite-email"
          type="email"
          required
          autoFocus
          placeholder="friend@example.com"
          value={email}
          onChange={(event) => setEmail(event.target.value)}
        />
        <label htmlFor="invite-role">Role</label>
        <select id="invite-role" value={role} onChange={(event) => setRole(event.target.value)}>
          <option value="member">Member: can add and manage their own files</option>
          <option value="read-only">Read-only: can open and download files</option>
          {group.myRole === "owner" && <option value="admin">Admin: can also invite and manage members</option>}
        </select>
        {error && <p className="error">{error}</p>}
        <div className="dialog-actions">
          <button type="button" className="secondary" onClick={onClose} disabled={busy}>
            Cancel
          </button>
          <button type="submit" disabled={busy || !email.trim()}>
            {busy ? "Sending..." : "Send invitation"}
          </button>
        </div>
      </form>
    </Dialog>
  );
}
