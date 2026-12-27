/*
 * All the files the user marked with a star, from the personal vault and from
 * every group, the latest star first. Removing a star hides the file from the
 * list, and "Undo" puts it back in the same place.
 */
import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { useAuth } from "../auth/AuthContext.js";
import { FileCollection, ViewToggle } from "../components/FileViews.jsx";
import useFavoriteToggle from "../components/useFavoriteToggle.js";
import useFileOpener from "../components/useFileOpener.js";
import useLeaveWarning from "../components/useLeaveWarning.js";
import useViewPreference from "../components/useViewPreference.js";
import { listFavorites } from "../favorites.js";
import { canPreview } from "../vault.js";

export default function Favorites() {
  const { session } = useAuth();
  const navigate = useNavigate();
  const [view, changeView] = useViewPreference();
  const [files, setFiles] = useState(null);
  const [loadError, setLoadError] = useState("");
  const [removedId, setRemovedId] = useState(null);
  const [status, setStatus] = useState("");
  const [actionError, setActionError] = useState("");
  const { handleOpen, handleDownload } = useFileOpener(setStatus, setActionError);
  const toggleFavorite = useFavoriteToggle(changeFavorite, setActionError);
  useLeaveWarning(Boolean(status));

  useEffect(() => {
    let cancelled = false;
    listFavorites(session)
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

  function changeFavorite(file, favorite) {
    setFiles((current) => current.map((other) => (other.id === file.id ? { ...other, favorite } : other)));
    setRemovedId(favorite ? null : file.id);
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
      show,
    ];
  }

  const shown = files?.filter((file) => file.favorite) ?? [];
  const removed = files?.find((file) => file.id === removedId);

  return (
    <div className="vault">
      <div className="toolbar">
        <h2 className="breadcrumb">Favorites</h2>
        <div className="toolbar-actions">
          <ViewToggle view={view} onChange={changeView} />
        </div>
      </div>

      {status && <p className="status">{status}</p>}
      {removed && (
        <p className="status" role="status">
          Removed {removed.name} from your favorites.{" "}
          <button className="link-inline" onClick={() => toggleFavorite(removed)}>
            Undo
          </button>
        </p>
      )}
      {actionError && <p className="error">{actionError}</p>}
      {loadError && <p className="error">{loadError}</p>}

      {!files && !loadError && <p className="empty">Decrypting your favorites...</p>}
      {shown.length > 0 && (
        <>
          <h3 className="section-label">Files · {shown.length}</h3>
          <FileCollection
            files={shown}
            view={view}
            status={status}
            onOpen={handleOpen}
            onToggleFavorite={toggleFavorite}
            actionsFor={fileActions}
            titleFor={(file) => (file.unreadable ? "This file can't be decrypted" : "")}
            showPath
          />
        </>
      )}
      {files && shown.length === 0 && (
        <div className="empty-drop">
          <p className="empty-title">No favorites yet</p>
          <p>
            Click the star on a file, in your vault or in a group, to find it here. Other members don&apos;t see your
            stars.
          </p>
        </div>
      )}
    </div>
  );
}
