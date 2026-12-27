/*
 * All the files with an expiry date, from the personal vault and from every
 * group, split into expired, expiring soon and later, the nearest date first.
 */
import { useEffect, useState } from "react";
import { useNavigate, useOutletContext } from "react-router-dom";
import { useAuth } from "../auth/AuthContext.js";
import ExpiryDialog from "../components/ExpiryDialog.jsx";
import { FileCollection, ViewToggle } from "../components/FileViews.jsx";
import useFavoriteToggle from "../components/useFavoriteToggle.js";
import useFileOpener from "../components/useFileOpener.js";
import useLeaveWarning from "../components/useLeaveWarning.js";
import useViewPreference from "../components/useViewPreference.js";
import { expiryStatus, listExpiring, REMINDER_DAYS, setFileExpiry } from "../expiry.js";
import { canPreview } from "../vault.js";

const SECTIONS = [
  { level: "expired", title: "Expired" },
  { level: "soon", title: `Next ${REMINDER_DAYS} days` },
  { level: "later", title: "Later" },
  { level: "unreadable", title: "Can't be decrypted" },
];

function levelOf(file) {
  return file.expiry ? expiryStatus(file.expiry).level : "unreadable";
}

export default function Expiring() {
  const { session } = useAuth();
  const { refreshReminders } = useOutletContext();
  const navigate = useNavigate();
  const [view, changeView] = useViewPreference();
  const [files, setFiles] = useState(null);
  const [loadError, setLoadError] = useState("");
  const [editing, setEditing] = useState(null);
  const [status, setStatus] = useState("");
  const [actionError, setActionError] = useState("");
  const { handleOpen, handleDownload } = useFileOpener(setStatus, setActionError);
  const toggleFavorite = useFavoriteToggle((file, favorite) => updateFile({ id: file.id, favorite }), setActionError);
  useLeaveWarning(Boolean(status));

  useEffect(() => {
    let cancelled = false;
    listExpiring(session)
      .then((list) => {
        if (!cancelled) setFiles(list);
      })
      .catch((err) => {
        if (!cancelled) setLoadError(err.message);
      });
    return () => {
      cancelled = true;
    };
  }, [session]);

  function updateFile(changes) {
    setFiles((current) => current.map((other) => (other.id === changes.id ? { ...other, ...changes } : other)));
  }

  async function saveExpiry(expiry) {
    const { id, encryptedExpiry } = await setFileExpiry(editing, expiry);
    if (expiry) updateFile({ id, encryptedExpiry, expiry });
    else setFiles((current) => current.filter((other) => other.id !== id));
    refreshReminders();
  }

  function showInPlace(file) {
    if (file.groupId) navigate(`/groups/${file.groupId}`);
    else navigate("/vault", { state: { path: file.path } });
  }

  function fileActions(file) {
    const show = { label: file.groupId ? "Open group" : "Show in folder", onClick: () => showInPlace(file) };
    if (file.unreadable) return [show];
    return [
      ...(canPreview(file) ? [{ label: "Open in new tab", onClick: () => handleOpen(file) }] : []),
      { label: "Download", onClick: () => handleDownload(file) },
      ...(file.canModify ? [{ label: "Change expiry date", onClick: () => setEditing(file) }] : []),
      show,
    ];
  }

  const sorted = [...(files ?? [])].sort((a, b) => (a.expiry ?? "").localeCompare(b.expiry ?? ""));

  return (
    <div className="vault">
      <div className="toolbar">
        <h2 className="breadcrumb">Expiring documents</h2>
        <div className="toolbar-actions">
          <ViewToggle view={view} onChange={changeView} />
        </div>
      </div>

      {status && <p className="status">{status}</p>}
      {actionError && <p className="error">{actionError}</p>}
      {loadError && <p className="error">{loadError}</p>}

      {!files && !loadError && <p className="empty">Decrypting your expiry dates...</p>}
      {SECTIONS.map(({ level, title }) => {
        const inside = sorted.filter((file) => levelOf(file) === level);
        if (inside.length === 0) return null;
        return (
          <section key={level} aria-label={title}>
            <h3 className="section-label">
              {title} · {inside.length}
            </h3>
            <FileCollection
              files={inside}
              view={view}
              status={status}
              onOpen={handleOpen}
              onToggleFavorite={toggleFavorite}
              actionsFor={fileActions}
              titleFor={(file) => (file.unreadable ? "This file can't be decrypted" : "")}
              showPath
            />
          </section>
        );
      })}
      {files?.length === 0 && (
        <div className="empty-drop">
          <p className="empty-title">No expiry dates yet</p>
          <p>
            Open the menu of a file, in your vault or in a group, and choose &ldquo;Set expiry date&rdquo;: for example
            for an ID card, a contract or an insurance policy.
          </p>
        </div>
      )}

      {editing && <ExpiryDialog file={editing} onSave={saveExpiry} onClose={() => setEditing(null)} />}
    </div>
  );
}
