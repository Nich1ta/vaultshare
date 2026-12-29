import { useEffect, useRef, useState } from "react";
import { Link, useLocation, useNavigate, useOutletContext, useSearchParams } from "react-router-dom";
import { useAuth } from "../auth/AuthContext.js";
import ClippedText from "../components/ClippedText.jsx";
import Dialog from "../components/Dialog.jsx";
import ExpiryDialog from "../components/ExpiryDialog.jsx";
import { FileCollection, SortSelect, ViewToggle } from "../components/FileViews.jsx";
import FolderPicker from "../components/FolderPicker.jsx";
import ItemMenu from "../components/ItemMenu.jsx";
import useFavoriteToggle from "../components/useFavoriteToggle.js";
import useFileOpener from "../components/useFileOpener.js";
import useLeaveWarning from "../components/useLeaveWarning.js";
import useSortPreference from "../components/useSortPreference.js";
import useViewPreference from "../components/useViewPreference.js";
import { ClockIcon, CloseIcon, PlusIcon, UploadIcon } from "../components/Icons.jsx";
import { reminderText, setFileExpiry } from "../expiry.js";
import { findPeriod, inPeriod, sortItems } from "../file-lists.js";
import {
  canPreview,
  createFolder,
  deleteFile,
  deleteFolder,
  downloadFolderAsZip,
  formatDate,
  formatFullDate,
  listFiles,
  listFolders,
  loadFolderTree,
  loadVaultIndex,
  matchesQuery,
  MAX_TAG_LENGTH,
  MAX_TAGS,
  moveFile,
  moveFolder,
  normalizeTag,
  pathLabel,
  renameFile,
  renameFolder,
  safeFileName,
  saveBlob,
  setFileTags,
  uniqueName,
  uploadFile,
} from "../vault.js";

export default function Vault() {
  const { session, refreshProfile } = useAuth();
  const { refreshReminders, reminders, closeReminder } = useOutletContext();
  const location = useLocation();
  const navigate = useNavigate();
  const path = location.state?.path ?? [];
  const [data, setData] = useState({ key: undefined, folders: [], files: [], error: "" });
  const [newFolderName, setNewFolderName] = useState(null);
  const [busy, setBusy] = useState(false);
  const [actionError, setActionError] = useState("");
  const [status, setStatus] = useState("");
  const [dialog, setDialog] = useState(null);
  const [view, changeView] = useViewPreference();
  const [sort, changeSort] = useSortPreference();
  const [dragging, setDragging] = useState(false);
  const fileInput = useRef(null);
  useLeaveWarning(Boolean(status));
  const { handleOpen, handleDownload } = useFileOpener(setStatus, setActionError);
  const toggleFavorite = useFavoriteToggle(changeFavorite, setActionError);
  const dragDepth = useRef(0);
  const [searchParams] = useSearchParams();
  const query = (searchParams.get("q") || "").trim();
  const period = findPeriod(searchParams.get("added"));
  const searching = query.length > 0 || period.value !== "";
  const [index, setIndex] = useState({ ready: false, folders: [], files: [], error: "" });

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

  useEffect(() => {
    if (!searching) return;
    let cancelled = false;
    loadVaultIndex(session)
      .then(({ folders, files }) => {
        if (!cancelled) setIndex({ ready: true, folders, files, error: "" });
      })
      .catch((err) => {
        if (!cancelled) setIndex({ ready: true, folders: [], files: [], error: err.message });
      });
    return () => {
      cancelled = true;
    };
  }, [session, searching]);

  function changeFavorite(file, favorite) {
    const change = (current) => ({
      ...current,
      files: current.files.map((other) => (other.id === file.id ? { ...other, favorite } : other)),
    });
    setData(change);
    setIndex(change);
  }

  function goTo(newPath) {
    setNewFolderName(null);
    setActionError("");
    navigate("/vault", { state: { path: newPath } });
  }

  function openFolder(folder) {
    goTo([...path, { id: folder.id, name: folder.name }]);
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
    if (!hasFiles(event) || searching) return;
    event.preventDefault();
    dragDepth.current++;
    setDragging(true);
  }

  function handleDragOver(event) {
    if (!hasFiles(event) || searching) return;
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
    if (!hasFiles(event) || searching) return;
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

  async function handleZip(folder) {
    setActionError("");
    setStatus(`Preparing ${folder.name}.zip...`);
    try {
      const { blob, skipped } = await downloadFolderAsZip(session, folder, (current, total, name) =>
        setStatus(`Downloading and decrypting ${current} of ${total}: ${name}`),
      );
      saveBlob(blob, `${safeFileName(folder.name)}.zip`);
      if (skipped.length > 0) {
        setActionError(
          `${skipped.length} file${skipped.length === 1 ? " was" : "s were"} left out because ` +
            `${skipped.length === 1 ? "it" : "they"} couldn't be verified or decrypted: ${skipped.join(", ")}`,
        );
      }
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

  function openMoveDialog(kind, item) {
    setDialog({ action: "move", kind, item, tree: null, target: undefined, error: "" });
    const sameDialog = (current) => current?.action === "move" && current.item.id === item.id;
    loadFolderTree(session)
      .then((tree) => setDialog((current) => (sameDialog(current) ? { ...current, tree } : current)))
      .catch((err) =>
        setDialog((current) => (sameDialog(current) ? { ...current, tree: [], error: err.message } : current)),
      );
  }

  async function confirmMove() {
    const { kind, item, target } = dialog;
    if (target === undefined || target === folderId) return;
    setBusy(true);
    try {
      if (kind === "file") await moveFile(session, item, target);
      else await moveFolder(session, item, target);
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

  function addTag(text) {
    const tag = normalizeTag(text);
    if (!tag) return dialog.tags;
    if (dialog.tags.includes(tag)) return dialog.tags;
    if (dialog.tags.length >= MAX_TAGS) {
      setDialog({ ...dialog, error: `A file can have up to ${MAX_TAGS} tags.` });
      return null;
    }
    return [...dialog.tags, tag];
  }

  function handleTagKey(event) {
    if ((event.key === "Enter" || event.key === ",") && dialog.input.trim()) {
      event.preventDefault();
      const tags = addTag(dialog.input);
      if (tags) setDialog({ ...dialog, tags, input: "", error: "" });
    } else if (event.key === "Backspace" && !dialog.input && dialog.tags.length > 0) {
      setDialog({ ...dialog, tags: dialog.tags.slice(0, -1), error: "" });
    }
  }

  async function confirmTags(event) {
    event.preventDefault();
    const tags = dialog.input.trim() ? addTag(dialog.input) : dialog.tags;
    if (!tags) return;
    const { item } = dialog;
    setBusy(true);
    try {
      const updated = await setFileTags(item, tags);
      setData((current) => ({
        ...current,
        files: current.files.map((other) => (other.id === item.id ? updated : other)),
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
      { label: "Download as .zip", onClick: () => handleZip(folder) },
      renameAction("folder", folder),
      { label: "Move to...", onClick: () => openMoveDialog("folder", folder) },
      deleteAction("folder", folder),
    ];
  }

  function fileActions(file) {
    if (file.unreadable) return [deleteAction("file", file)];
    return [
      ...(canPreview(file) ? [{ label: "Open in new tab", onClick: () => handleOpen(file) }] : []),
      { label: "Download", onClick: () => handleDownload(file) },
      renameAction("file", file),
      { label: "Move to...", onClick: () => openMoveDialog("file", file) },
      {
        label: "Edit tags",
        onClick: () => setDialog({ action: "tags", kind: "file", item: file, tags: [...file.tags], input: "", error: "" }),
      },
      {
        label: file.expiry ? "Change expiry date" : "Set expiry date",
        onClick: () => setDialog({ action: "expiry", item: file }),
      },
      deleteAction("file", file),
    ];
  }

  function searchFileActions(file) {
    if (file.unreadable) return [{ label: "Show in folder", onClick: () => goTo(file.path) }];
    return [
      ...(canPreview(file) ? [{ label: "Open in new tab", onClick: () => handleOpen(file) }] : []),
      { label: "Download", onClick: () => handleDownload(file) },
      { label: "Show in folder", onClick: () => goTo(file.path) },
    ];
  }

  function openTitle(file) {
    return file.unreadable ? "This file can't be decrypted" : "";
  }

  const isEmpty = !data.error && data.folders.length === 0 && data.files.length === 0;
  const isResult = (item) => matchesQuery(item, query) && inPeriod(item, period.value);
  const folderResults = searching ? sortItems(index.folders.filter(isResult), sort) : [];
  const fileResults = searching ? sortItems(index.files.filter(isResult), sort) : [];
  const periodText = period.value && `added ${period.value === "year" ? "" : "in the "}${period.label.toLowerCase()}`;
  const reminder = reminders ? reminderText(reminders) : "";

  if (searching) {
    return (
      <div className="vault">
        <div className="toolbar">
          <h2 className="breadcrumb">
            {query ? <>Results for &ldquo;{query}&rdquo;</> : "Everything"}
            {periodText && ` ${periodText}`}
            {index.ready && (
              <span className="result-count">
                {" "}
                · {folderResults.length + fileResults.length}{" "}
                {folderResults.length + fileResults.length === 1 ? "match" : "matches"}
              </span>
            )}
          </h2>
          <div className="toolbar-actions">
            <SortSelect sort={sort} onChange={changeSort} />
            <ViewToggle view={view} onChange={changeView} />
          </div>
        </div>

        {status && <p className="status">{status}</p>}
        {actionError && <p className="error">{actionError}</p>}
        {index.error && <p className="error">{index.error}</p>}

        {!index.ready ? (
          <p className="empty">Decrypting your vault to search it...</p>
        ) : (
          <>
            {folderResults.length > 0 && (
              <>
                <h3 className="section-label">Folders · {folderResults.length}</h3>
                <div className="grid">
                  {folderResults.map((folder) => (
                    <div className="card folder" key={folder.id}>
                      <button className="card-main" onClick={() => goTo(folder.fullPath)}>
                        <span className="type-badge type-folder">Folder</span>
                        <ClippedText as="p" className="card-title">
                        {folder.name}
                      </ClippedText>
                        <p className="card-path">in {pathLabel(folder.path)}</p>
                      </button>
                    </div>
                  ))}
                </div>
              </>
            )}

            {fileResults.length > 0 && (
              <>
                <h3 className="section-label">Files · {fileResults.length}</h3>
                <FileCollection
                  files={fileResults}
                  view={view}
                  status={status}
                  onOpen={handleOpen}
                  onToggleFavorite={toggleFavorite}
                  actionsFor={searchFileActions}
                  titleFor={openTitle}
                  showPath
                />
              </>
            )}

            {!index.error && folderResults.length === 0 && fileResults.length === 0 && (
              <div className="empty-drop">
                <p className="empty-title">No matches</p>
                <p>
                  {query ? (
                    <>
                      Nothing in your vault{periodText && ` ${periodText}`} has a name or tag containing &ldquo;{query}
                      &rdquo;.
                    </>
                  ) : (
                    `Nothing in your vault was ${periodText}.`
                  )}
                </p>
              </div>
            )}
          </>
        )}
      </div>
    );
  }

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
          {crumbs.map((crumb, position) => (
            <span key={crumb.id ?? "root"}>
              {position > 0 && <span className="crumb-separator"> / </span>}
              {position === crumbs.length - 1 ? (
                <span aria-current="page">{crumb.name}</span>
              ) : (
                <button className="link crumb-parent" onClick={() => goTo(path.slice(0, position))}>
                  {crumb.name}
                </button>
              )}
            </span>
          ))}
        </nav>
        <div className="toolbar-actions">
          <SortSelect sort={sort} onChange={changeSort} />
          <ViewToggle view={view} onChange={changeView} />
          {newFolderName === null && (
            <button className="secondary with-icon" onClick={() => setNewFolderName("")}>
              <PlusIcon />
              New folder
            </button>
          )}
          <button className="with-icon" onClick={() => fileInput.current.click()} disabled={Boolean(status)}>
            <UploadIcon />
            Upload
          </button>
          <input ref={fileInput} type="file" multiple hidden onChange={handleFileInput} />
        </div>
      </div>

      {reminder && (
        <div className="notice warning">
          <ClockIcon />
          <p>
            {reminder} <Link to="/expiring">See expiring documents</Link>
          </p>
          <button className="notice-close" aria-label="Close" title="Close" onClick={closeReminder}>
            <CloseIcon />
          </button>
        </div>
      )}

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
                {sortItems(data.folders, sort).map((folder) => (
                  <div className="card folder" key={folder.id}>
                    <button
                      className="card-main"
                      onClick={() => openFolder(folder)}
                      disabled={folder.unreadable}
                    >
                      <span className="type-badge type-folder">Folder</span>
                      <ClippedText as="p" className="card-title">
                        {folder.name}
                      </ClippedText>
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
              <FileCollection
                files={sortItems(data.files, sort)}
                view={view}
                status={status}
                onOpen={handleOpen}
                onToggleFavorite={toggleFavorite}
                actionsFor={fileActions}
                titleFor={openTitle}
              />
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

      {dialog?.action === "move" && (
        <Dialog title={`Move "${dialog.item.name}"`} onClose={closeDialog}>
          {dialog.tree === null ? (
            <p className="empty">Decrypting your folders...</p>
          ) : (
            <FolderPicker
              tree={dialog.tree}
              currentId={folderId}
              movingId={dialog.kind === "folder" ? dialog.item.id : null}
              target={dialog.target}
              onSelect={(target) => setDialog({ ...dialog, target, error: "" })}
            />
          )}
          {dialog.error && <p className="error">{dialog.error}</p>}
          <div className="dialog-actions">
            <button className="secondary" onClick={closeDialog} disabled={busy}>
              Cancel
            </button>
            <button onClick={confirmMove} disabled={busy || dialog.target === undefined}>
              {busy ? "Moving..." : "Move here"}
            </button>
          </div>
        </Dialog>
      )}

      {dialog?.action === "tags" && (
        <Dialog title={`Tags for "${dialog.item.name}"`} onClose={closeDialog}>
          <form onSubmit={confirmTags}>
            <div className="tag-editor">
              {dialog.tags.map((tag) => (
                <span className="tag removable" key={tag}>
                  #{tag}
                  <button
                    type="button"
                    aria-label={`Remove tag ${tag}`}
                    onClick={() =>
                      setDialog({ ...dialog, tags: dialog.tags.filter((other) => other !== tag), error: "" })
                    }
                  >
                    ×
                  </button>
                </span>
              ))}
              <input
                autoFocus
                aria-label="New tag"
                placeholder={dialog.tags.length ? "Add another..." : "e.g. exams, receipts"}
                value={dialog.input}
                maxLength={MAX_TAG_LENGTH + 1}
                onChange={(event) => setDialog({ ...dialog, input: event.target.value, error: "" })}
                onKeyDown={handleTagKey}
              />
            </div>
            <p className="hint">
              Press Enter or comma to add a tag. Tags are encrypted, and you can search them with #tag.
            </p>
            {dialog.error && <p className="error">{dialog.error}</p>}
            <div className="dialog-actions">
              <button type="button" className="secondary" onClick={closeDialog} disabled={busy}>
                Cancel
              </button>
              <button type="submit" disabled={busy}>
                {busy ? "Saving..." : "Save tags"}
              </button>
            </div>
          </form>
        </Dialog>
      )}

      {dialog?.action === "expiry" && (
        <ExpiryDialog
          file={dialog.item}
          onSave={async (expiry) => {
            const updated = await setFileExpiry(dialog.item, expiry);
            setData((current) => ({
              ...current,
              files: current.files.map((other) => (other.id === updated.id ? updated : other)),
            }));
            refreshReminders();
          }}
          onClose={() => setDialog(null)}
        />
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
