import { useEffect, useRef, useState } from "react";
import { useAuth } from "../auth/AuthContext.js";
import Dialog from "../components/Dialog.jsx";
import ItemMenu from "../components/ItemMenu.jsx";
import {
  canPreview,
  createFolder,
  deleteFile,
  deleteFolder,
  downloadFile,
  formatDate,
  formatSize,
  listFiles,
  listFolders,
  renameFile,
  renameFolder,
  saveBlob,
  showInTab,
  uniqueName,
  uploadFile,
} from "../vault.js";

export default function Vault() {
  const { session } = useAuth();
  const [path, setPath] = useState([]);
  const [data, setData] = useState({ key: undefined, folders: [], files: [], error: "" });
  const [newFolderName, setNewFolderName] = useState(null);
  const [busy, setBusy] = useState(false);
  const [actionError, setActionError] = useState("");
  const [status, setStatus] = useState("");
  const [dialog, setDialog] = useState(null);
  const fileInput = useRef(null);

  const folderId = path.length ? path[path.length - 1].id : null;
  const loading = data.key !== folderId;

  useEffect(() => {
    let cancelled = false;
    Promise.all([listFolders(session, folderId), listFiles(session, folderId)])
      .then(([folders, files]) => {
        if (!cancelled) setData({ key: folderId, folders, files, error: "" });
      })
      .catch((err) => {
        if (!cancelled) setData({ key: folderId, folders: [], files: [], error: err.message });
      });
    return () => {
      cancelled = true;
    };
  }, [session, folderId]);

  function openFolder(folder) {
    setNewFolderName(null);
    setActionError("");
    setPath([...path, { id: folder.id, name: folder.name }]);
  }

  async function submitNewFolder(event) {
    event.preventDefault();
    const name = newFolderName.trim();
    if (!name) return;
    setBusy(true);
    setActionError("");
    try {
      const folder = await createFolder(session, name, folderId);
      setData((current) => ({ ...current, folders: [...current.folders, folder] }));
      setNewFolderName(null);
    } catch (err) {
      setActionError(err.message);
    } finally {
      setBusy(false);
    }
  }

  async function handleUpload(event) {
    const chosen = [...event.target.files];
    event.target.value = "";
    if (chosen.length === 0) return;
    const target = folderId;
    const takenNames = new Set(data.files.map((file) => file.name));
    setActionError("");
    try {
      for (const file of chosen) {
        const name = uniqueName(file.name, takenNames);
        takenNames.add(name);
        setStatus(`Encrypting and uploading ${name}...`);
        const uploaded = await uploadFile(session, file, target, name);
        setData((current) =>
          current.key === target ? { ...current, files: [...current.files, uploaded] } : current,
        );
      }
    } catch (err) {
      setActionError(err.message);
    } finally {
      setStatus("");
    }
  }

  async function handleOpen(file) {
    if (!canPreview(file)) return handleDownload(file);
    const tab = window.open("", "_blank");
    if (!tab) {
      setActionError("The browser blocked the new tab. Allow pop-ups for this site, or use Download.");
      return;
    }
    tab.opener = null;
    tab.document.title = "Decrypting...";
    setActionError("");
    setStatus(`Downloading and decrypting ${file.name}...`);
    try {
      showInTab(await downloadFile(file), file, tab);
    } catch (err) {
      tab.close();
      setActionError(err.message);
    } finally {
      setStatus("");
    }
  }

  async function handleDownload(file) {
    setActionError("");
    setStatus(`Downloading and decrypting ${file.name}...`);
    try {
      saveBlob(await downloadFile(file), file.name);
    } catch (err) {
      setActionError(err.message);
    } finally {
      setStatus("");
    }
  }

  function closeDialog() {
    if (!busy) setDialog(null);
  }

  function listKey(kind) {
    return kind === "file" ? "files" : "folders";
  }

  function selectBaseName(event) {
    const { value } = event.target;
    const dot = value.lastIndexOf(".");
    event.target.setSelectionRange(0, dialog.kind === "file" && dot > 0 ? dot : value.length);
  }

  async function confirmRename(event) {
    event.preventDefault();
    const { kind, item } = dialog;
    const name = dialog.value.trim();
    if (!name) return;
    if (name === item.name) {
      setDialog(null);
      return;
    }
    if (data[listKey(kind)].some((other) => other.id !== item.id && other.name === name)) {
      setDialog({ ...dialog, error: `A ${kind} with this name already exists here.` });
      return;
    }
    setBusy(true);
    try {
      const renamed =
        kind === "file" ? await renameFile(item, name) : await renameFolder(session, item, name);
      setData((current) => ({
        ...current,
        [listKey(kind)]: current[listKey(kind)].map((other) => (other.id === item.id ? renamed : other)),
      }));
      setDialog(null);
    } catch (err) {
      setDialog((current) => ({ ...current, error: err.message }));
    } finally {
      setBusy(false);
    }
  }

  async function confirmDelete() {
    const { kind, item } = dialog;
    setBusy(true);
    try {
      if (kind === "file") await deleteFile(item);
      else await deleteFolder(item);
      setData((current) => ({
        ...current,
        [listKey(kind)]: current[listKey(kind)].filter((other) => other.id !== item.id),
      }));
      setDialog(null);
    } catch (err) {
      setDialog((current) => ({ ...current, error: err.message }));
    } finally {
      setBusy(false);
    }
  }

  function renameAction(kind, item) {
    return {
      label: "Rename",
      onClick: () => setDialog({ action: "rename", kind, item, value: item.name, error: "" }),
    };
  }

  function deleteAction(kind, item) {
    return {
      label: "Delete",
      danger: true,
      onClick: () => setDialog({ action: "delete", kind, item, error: "" }),
    };
  }

  function folderActions(folder) {
    if (folder.unreadable) return [deleteAction("folder", folder)];
    return [
      { label: "Open", onClick: () => openFolder(folder) },
      renameAction("folder", folder),
      deleteAction("folder", folder),
    ];
  }

  function fileActions(file) {
    if (file.unreadable) return [deleteAction("file", file)];
    return [
      ...(canPreview(file) ? [{ label: "Open in new tab", onClick: () => handleOpen(file) }] : []),
      { label: "Download", onClick: () => handleDownload(file) },
      renameAction("file", file),
      deleteAction("file", file),
    ];
  }

  return (
    <>
      <div className="toolbar">
        <nav className="breadcrumb" aria-label="Folder path">
          <button className="link" onClick={() => setPath([])}>
            My files
          </button>
          {path.map((folder, index) => (
            <span key={folder.id}>
              {" / "}
              <button className="link" onClick={() => setPath(path.slice(0, index + 1))}>
                {folder.name}
              </button>
            </span>
          ))}
        </nav>
        <div className="toolbar-actions">
          {newFolderName === null && (
            <button className="secondary" onClick={() => setNewFolderName("")}>
              + New folder
            </button>
          )}
          <button onClick={() => fileInput.current.click()} disabled={Boolean(status)}>
            + Upload
          </button>
          <input ref={fileInput} type="file" multiple hidden onChange={handleUpload} />
        </div>
      </div>

      {newFolderName !== null && (
        <form className="inline-form" onSubmit={submitNewFolder}>
          <input
            autoFocus
            placeholder="Folder name"
            value={newFolderName}
            maxLength={100}
            onChange={(event) => setNewFolderName(event.target.value)}
          />
          <button type="submit" disabled={busy || !newFolderName.trim()}>
            Create
          </button>
          <button type="button" className="secondary" onClick={() => setNewFolderName(null)}>
            Cancel
          </button>
        </form>
      )}

      {status && <p className="status">{status}</p>}
      {actionError && <p className="error">{actionError}</p>}
      {data.error && <p className="error">{data.error}</p>}

      {loading ? (
        <p className="empty">Decrypting...</p>
      ) : (
        <>
          {data.folders.length > 0 && (
            <>
              <h3>Folders 📁</h3>
              <div className="grid">
                {data.folders.map((folder) => (
                  <div className="card folder" key={folder.id}>
                    <button
                      className="card-main"
                      onClick={() => openFolder(folder)}
                      disabled={folder.unreadable}
                    >
                      <p className="card-title">{folder.name}</p>
                      <p className="card-meta">Created {formatDate(folder.createdAt)}</p>
                    </button>
                    <ItemMenu label={folder.name} items={folderActions(folder)} />
                  </div>
                ))}
              </div>
            </>
          )}

          {data.files.length > 0 && (
            <>
              <h3>Files 📄</h3>
              <div className="grid">
                {data.files.map((file) => (
                  <div className="card file" key={file.id}>
                    <button
                      className="card-main"
                      onClick={() => handleOpen(file)}
                      disabled={file.unreadable || Boolean(status)}
                      title={
                        file.unreadable
                          ? "This file can't be decrypted"
                          : canPreview(file)
                            ? "Open in a new tab"
                            : "Download"
                      }
                    >
                      <p className="card-title">{file.name}</p>
                      <p className="card-meta">
                        {formatSize(file.size)} · {formatDate(file.createdAt)}
                      </p>
                      {file.tags.map((tag) => (
                        <span className="tag" key={tag}>
                          #{tag}
                        </span>
                      ))}
                    </button>
                    <ItemMenu label={file.name} items={fileActions(file)} />
                  </div>
                ))}
              </div>
            </>
          )}

          {!data.error && data.folders.length === 0 && data.files.length === 0 && (
            <p className="empty">This folder is empty.</p>
          )}
        </>
      )}

      {dialog?.action === "rename" && (
        <Dialog title={`Rename ${dialog.kind}`} onClose={closeDialog}>
          <form onSubmit={confirmRename}>
            <input
              autoFocus
              aria-label="New name"
              value={dialog.value}
              maxLength={dialog.kind === "folder" ? 100 : 255}
              onFocus={selectBaseName}
              onChange={(event) => setDialog({ ...dialog, value: event.target.value, error: "" })}
            />
            {dialog.error && <p className="error">{dialog.error}</p>}
            <div className="dialog-actions">
              <button type="button" className="secondary" onClick={closeDialog} disabled={busy}>
                Cancel
              </button>
              <button type="submit" disabled={busy || !dialog.value.trim()}>
                {busy ? "Saving..." : "Rename"}
              </button>
            </div>
          </form>
        </Dialog>
      )}

      {dialog?.action === "delete" && (
        <Dialog title={`Delete ${dialog.kind}`} onClose={closeDialog}>
          <p>
            Delete <strong>{dialog.item.name}</strong>?{" "}
            {dialog.kind === "folder" && "All its subfolders and files will be deleted too. "}
            This can&apos;t be undone.
          </p>
          {dialog.error && <p className="error">{dialog.error}</p>}
          <div className="dialog-actions">
            <button className="secondary" onClick={closeDialog} disabled={busy}>
              Cancel
            </button>
            <button className="danger" onClick={confirmDelete} disabled={busy}>
              {busy ? "Deleting..." : "Delete"}
            </button>
          </div>
        </Dialog>
      )}
    </>
  );
}
