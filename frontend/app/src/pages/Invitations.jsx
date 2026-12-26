import { useState } from "react";
import { useNavigate, useOutletContext } from "react-router-dom";
import { MailIcon } from "../components/Icons.jsx";
import { acceptInvite, declineInvitation, ROLE_LABELS } from "../groups.js";
import { formatDate, formatFullDate } from "../vault.js";

export default function Invitations() {
  const { invitations, refreshInvitations, refreshGroups } = useOutletContext();
  const navigate = useNavigate();
  const [busyId, setBusyId] = useState(null);
  const [error, setError] = useState("");

  async function accept(invitation) {
    setBusyId(invitation.id);
    setError("");
    try {
      const joined = await acceptInvite(invitation.id, invitation.signature);
      refreshGroups();
      refreshInvitations();
      navigate(`/groups/${joined.groupId}`);
    } catch (err) {
      setError(err.message);
      setBusyId(null);
      refreshInvitations();
    }
  }

  async function decline(invitation) {
    setBusyId(invitation.id);
    setError("");
    try {
      await declineInvitation(invitation.id);
    } catch (err) {
      setError(err.message);
    } finally {
      setBusyId(null);
      refreshInvitations();
    }
  }

  return (
    <div className="vault page-narrow">
      <div className="toolbar">
        <h2 className="breadcrumb">Invitations</h2>
      </div>
      {error && <p className="error">{error}</p>}

      {invitations.length === 0 ? (
        <div className="empty-drop">
          <p className="empty-title">No invitations</p>
          <p>When someone invites your email address to a group, it will appear here.</p>
        </div>
      ) : (
        <ul className="invitation-list">
          {invitations.map((invitation) => (
            <li key={invitation.id} className="settings-card invitation">
              <MailIcon />
              <div className="invitation-text">
                <p>
                  <strong>{invitation.invitedByName || "Someone"}</strong> invited you to a group as{" "}
                  <strong>{ROLE_LABELS[invitation.role].toLowerCase()}</strong>
                </p>
                <p className="hint" title={formatFullDate(invitation.createdAt)}>
                  Sent {formatDate(invitation.createdAt).toLowerCase()} · expires{" "}
                  {formatFullDate(invitation.expiresAt).split(" at")[0]}. You&apos;ll see the group&apos;s name once
                  you have its key: it&apos;s encrypted.
                </p>
              </div>
              <div className="invitation-actions">
                <button className="secondary" onClick={() => decline(invitation)} disabled={busyId !== null}>
                  Decline
                </button>
                <button onClick={() => accept(invitation)} disabled={busyId !== null}>
                  {busyId === invitation.id ? "Joining..." : "Accept"}
                </button>
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
