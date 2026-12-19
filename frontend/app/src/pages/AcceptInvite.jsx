import { useState } from "react";
import { Link, useNavigate, useOutletContext, useParams, useSearchParams } from "react-router-dom";
import { useAuth } from "../auth/AuthContext.js";
import { LockIcon } from "../components/Icons.jsx";
import { acceptInvite } from "../groups.js";

const ERRORS = {
  400: "This invite link isn't valid. It may have been cancelled, or copied incompletely.",
  403: "This invite was sent to a different email address. Log in with the account it was sent to.",
  409: "You're already a member of this group.",
  410: "This invite has expired or has already been used. Ask for a new one.",
};

export default function AcceptInvite() {
  const { inviteId } = useParams();
  const [searchParams] = useSearchParams();
  const { session } = useAuth();
  const { refreshGroups, refreshInvitations } = useOutletContext();
  const navigate = useNavigate();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const signature = searchParams.get("sig") || "";

  async function accept() {
    setBusy(true);
    setError("");
    try {
      const joined = await acceptInvite(inviteId, signature);
      refreshGroups();
      refreshInvitations();
      navigate(`/groups/${joined.groupId}`, { replace: true });
    } catch (err) {
      setError(ERRORS[err.status] || err.message);
      setBusy(false);
    }
  }

  return (
    <section className="settings-card invite-card">
      <h2>You&apos;ve been invited to a group</h2>
      <p>
        Accept to join as <strong>{session.user.email}</strong>. The invite only works for the email address it
        was sent to.
      </p>
      <div className="notice">
        <LockIcon />
        <p>
          The group&apos;s name and files are end-to-end encrypted, so you&apos;ll see them once an owner or admin
          has sent you the group key. Their browser does this automatically, encrypted with your public key, the
          next time they open the group.
        </p>
      </div>
      {!signature && <p className="error">This link is missing its signature. Copy the whole link again.</p>}
      {error && <p className="error">{error}</p>}
      <div className="dialog-actions">
        <Link to="/vault" className="button-link secondary">
          Not now
        </Link>
        <button onClick={accept} disabled={busy || !signature}>
          {busy ? "Joining..." : "Accept invite"}
        </button>
      </div>
    </section>
  );
}
