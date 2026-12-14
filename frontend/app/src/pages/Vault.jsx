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
  fileType,
  formatDate,
  formatFullDate,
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

const VIEW_KEY = "vaultshare.view";

function readViewPreference() {
  try {
    return localStorage.getItem(VIEW_KEY) === "list" ? "list" : "grid";
  } catch {
    return "grid";
  }
}

function TypeBadge({ file }) {
  const type = fileType(file);
  return <span className={`type-badge ${type.className}`}>{type.label}</span>;
}

function Tags({ tags }) {
  return tags.map((tag) => (
    <span className="tag" key={tag}>
      #{tag}
    </span>
  ));
}

export default function Vault() {
  const { session, refreshProfile } = useAuth();
  const [path, setPath] = useState([]);
  const [data, setData] = useState({ key: undefined, folders: [], files: [], error: "" });
  const [newFolderName, setNewFolderName] = useState(null);
  const [busy, setBusy] = useState(false);
  const [actionError, setActionError] = useState("");
  const [status, setStatus] = useState("");
  const [dialog, setDialog] = useState(null);
  const [view, setView] = useState(readViewPreference);
  const [dragging, setDragging] = useState(false);
  const fileInput = useRef(null);
  const dragDepth = useRef(0);

  const folderId = path.length ? path[path.length - 1].id : null;
  const currentName = path.length ? path[path.length - 1].name : "My files";
  const loading = data.key !== folderId;
  const crumbs = [{ id: null, name: "My files" }, ...path];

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

  function changeView(next) {
    setView(next);
    try {
      localStorage.setItem(VIEW_KEY, next);
    } catch {
      return;
    }
  }

  function openFolder(folder) {
    setNewFolderName(null);
    setActionError("");
    setPath([...path, { id: folder.id, name: folder.name }]);
  }

  async function submitNewFolder(event) {
    event.preventDefault();
    const name = newFolderName.trim();
    if (!name) return;
    if (data.folders.some((folder) => folder.name === name)) {
      setActionError("A folder with this name already exists here.");
      return;
    }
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

  async function uploadFiles(chosen) {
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
      refreshProfile().catch(() => {});
    }
  }

  function handleFileInput(event) {
    const chosen = [...event.target.files];
    event.target.value = "";
    uploadFiles(chosen);
  }

  function hasFiles(event) {
    return [...event.dataTransfer.types].includes("Files");
  }

  function handleDragEnter(event) {
    if (!hasFiles(event)) return;
    event.preventDefault();
    dragDepth.current++;
    setDragging(true);
  }

  function handleDragOver(event) {
    if (!hasFiles(event)) return;
    event.preventDefault();
    event.dataTransfer.dropEffect = status ? "none" : "copy";
  }

  function handleDragLeave(event) {
    if (!hasFiles(event)) return;
    dragDepth.current--;
    if (dragDepth.current <= 0) {
      dragDepth.current = 0;
      setDragging(false);
    }
  }

  function handleDrop(event) {
    if (!hasFiles(event)) return;
    event.preventDefault();
    dragDepth.current = 0;
    setDragging(false);
    if (status) return;

    const dropped = [];
    let skipped = 0;
    for (const item of event.dataTransfer.items) {
      if (item.kind !== "file") continue;
      const entry = item.webkitGetAsEntry?.();
      const file = item.getAsFile();
      if (!file || entry?.isDirectory) skipped++;
      else dropped.push(file);
    }
    uploadFiles(dropped);
    if (skipped > 0) {
      setActionError("Folders can't be dropped: open them and drop the files inside instead.");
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
      refreshProfile().catch(() => {});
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

  function openTitle(file) {
    if (file.unreadable) return "This file can't be decrypted";
    return canPreview(file) ? `Open ${file.name} in a new tab` : `Download ${file.name}`;
  }

  const isEmpty = !data.error && data.folders.length === 0 && data.files.length === 0;

  return (
    <div
      className="vault"
      onDragEnter={handleDragEnter}
      onDragOver={handleDragOver}
      onDragLeave={handleDragLeave}
      onDrop={handleDrop}
    >
      <div className="toolbar">
        <nav className="breadcrumb" aria-label="Folder path">
          {crumbs.map((crumb, index) => (
            <span key={crumb.id ?? "root"}>
              {index > 0 && <span className="crumb-separator"> / </span>}
              {index === crumbs.length - 1 ? (
                <span aria-current="page">{crumb.name}</span>
              ) : (
                <button className="link crumb-parent" onClick={() => setPath(path.slice(0, index))}>
                  {crumb.name}
                </button>
              )}
            </span>
          ))}
        </nav>
        <div className="toolbar-actions">
          <div className="view-toggle" role="group" aria-label="View">
            <button
              className={view === "grid" ? "active" : undefined}
              aria-pressed={view === "grid"}
              onClick={() => changeView("grid")}
            >
              Grid
            </button>
            <button
              className={view === "list" ? "active" : undefined}
              aria-pressed={view === "list"}
              onClick={() => changeView("list")}
            >
              List
            </button>
          </div>
          {newFolderName === null && (
            <button className="secondary" onClick={() => setNewFolderName("")}>
              + New folder
            </button>
          )}
          <button onClick={() => fileInput.current.click()} disabled={Boolean(status)}>
            + Upload
          </button>
          <input ref={fileInput} type="file" multiple hidden onChange={handleFileInput} />
        </div>
      </div>

      {newFolderName !== null && (
        <form className="inline-form" onSubmit={submitNewFolder}>
          <input
            autoFocus
            placeholder="Folder name"
            aria-label="Folder name"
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
              <h3 className="section-label">Folders · {data.folders.length}</h3>
              <div className="grid">
                {data.folders.map((folder) => (
                  <div className="card folder" key={folder.id}>
                    <button
                      className="card-main"
                      onClick={() => openFolder(folder)}
                      disabled={folder.unreadable}
                      title={folder.name}
                    >
                      <span className="type-badge type-folder">Folder</span>
                      <p className="card-title">{folder.name}</p>
                      <p className="card-meta" title={formatFullDate(folder.createdAt)}>
                        {formatDate(folder.createdAt)}
                      </p>
                    </button>
                    <ItemMenu label={folder.name} items={folderActions(folder)} />
                  </div>
                ))}
              </div>
            </>
          )}

          {data.files.length > 0 && (
            <>
              <h3 className="section-label">Files · {data.files.length}</h3>
              {view === "grid" ? (
                <div className="grid">
                  {data.files.map((file) => (
                    <div className="card file" key={file.id}>
                      <button
                        className="card-main"
                        onClick={() => handleOpen(file)}
                        disabled={file.unreadable || Boolean(status)}
                        title={openTitle(file)}
                      >
                        <TypeBadge file={file} />
                        <p className="card-title">{file.name}</p>
                        <p className="card-meta" title={formatFullDate(file.createdAt)}>
                          {formatSize(file.size)} · {formatDate(file.createdAt)}
                        </p>
                        <Tags tags={file.tags} />
                      </button>
                      <ItemMenu label={file.name} items={fileActions(file)} />
                    </div>
                  ))}
                </div>
              ) : (
                <table className="file-table">
                  <thead>
                    <tr>
                      <th>Name</th>
                      <th>Size</th>
                      <th>Added</th>
                      <th>
                        <span className="visually-hidden">Actions</span>
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {data.files.map((file) => (
                      <tr key={file.id}>
                        <td className="name-cell">
                          <button
                            className="row-main"
                            onClick={() => handleOpen(file)}
                            disabled={file.unreadable || Boolean(status)}
                            title={openTitle(file)}
                          >
                            <TypeBadge file={file} />
                            <span className="row-name">{file.name}</span>
                            <Tags tags={file.tags} />
                          </button>
                        </td>
                        <td className="muted">{formatSize(file.size)}</td>
                        <td className="muted" title={formatFullDate(file.createdAt)}>
                          {formatDate(file.createdAt)}
                        </td>
                        <td className="actions-cell">
                          <ItemMenu label={file.name} items={fileActions(file)} />
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </>
          )}

          {isEmpty && (
            <div className="empty-drop">
              <p className="empty-title">This folder is empty</p>
              <p>
                Drop files here, or{" "}
                <button className="link-inline" onClick={() => fileInput.current.click()}>
                  choose files
                </button>{" "}
                to upload them.
              </p>
            </div>
          )}
        </>
      )}

      {dragging && (
        <div className="drop-overlay">
          <p>
            Drop to encrypt and upload to <strong>{currentName}</strong>
          </p>
        </div>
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
    </div>
  );
}
