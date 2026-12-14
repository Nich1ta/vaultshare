import { useEffect, useRef, useState } from "react";
import { useLocation, useNavigate, useSearchParams } from "react-router-dom";
import { useAuth } from "../auth/AuthContext.js";
import ClippedText from "../components/ClippedText.jsx";
import Dialog from "../components/Dialog.jsx";
import ItemMenu from "../components/ItemMenu.jsx";
import { ChevronIcon, FilesIcon as FolderIcon, GridIcon, ListIcon, PlusIcon, UploadIcon } from "../components/Icons.jsx";
import {
  canPreview,
  createFolder,
  deleteFile,
  deleteFolder,
  downloadFile,
  downloadFolderAsZip,
  fileType,
  formatDate,
  formatFullDate,
  formatSize,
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

function FolderPicker({ tree, currentId, movingId, target, onSelect }) {
  const [filter, setFilter] = useState("");
  const [expanded, setExpanded] = useState(() => {
    const current = tree.find((folder) => folder.id === currentId);
    return new Set(current ? current.fullPath.map((folder) => folder.id) : []);
  });

  const children = new Map();
  for (const folder of tree) {
    const key = folder.parentId ?? null;
    if (!children.has(key)) children.set(key, []);
    children.get(key).push(folder);
  }

  function toggle(id) {
    setExpanded((current) => {
      const next = new Set(current);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  function visibleRows(parentId, depth) {
    return (children.get(parentId) || []).flatMap((folder) => [
      { folder, depth },
      ...(expanded.has(folder.id) ? visibleRows(folder.id, depth + 1) : []),
    ]);
  }

  const needle = filter.trim().toLowerCase();
  const root = { id: null, name: "My files", fullPath: [] };
  const rows = needle
    ? tree
        .filter((folder) => folder.name.toLowerCase().includes(needle))
        .map((folder) => ({ folder, depth: 0, showPath: true }))
    : [{ folder: root, depth: 0 }, ...visibleRows(null, 1)];

  return (
    <>
      <input
        type="search"
        className="picker-filter"
        aria-label="Filter folders"
        placeholder="Filter folders..."
        value={filter}
        onChange={(event) => setFilter(event.target.value)}
      />
      <ul className="folder-picker" role="listbox" aria-label="Destination folder">
        {rows.map(({ folder, depth, showPath }) => {
          const current = folder.id === currentId;
          const inside = movingId && folder.fullPath.some((step) => step.id === movingId);
          const hasChildren = folder.id !== null && children.has(folder.id);
          const open = expanded.has(folder.id);
          return (
            <li key={folder.id ?? "root"} className="picker-row" style={{ paddingLeft: depth * 18 }}>
              {hasChildren && !needle ? (
                <button
                  className={open ? "picker-toggle open" : "picker-toggle"}
                  aria-label={open ? `Collapse ${folder.name}` : `Expand ${folder.name}`}
                  aria-expanded={open}
                  onClick={() => toggle(folder.id)}
                >
                  <ChevronIcon />
                </button>
              ) : (
                <span className="picker-toggle-space" />
              )}
              <button
                role="option"
                aria-selected={target === folder.id}
                className={target === folder.id ? "picker-option selected" : "picker-option"}
                disabled={current || inside || folder.unreadable}
                onClick={() => onSelect(folder.id)}
              >
                <FolderIcon />
                <span className="picker-text">
                  <ClippedText className="nav-label">{folder.name}</ClippedText>
                  {showPath && <span className="picker-path">in {pathLabel(folder.fullPath.slice(0, -1))}</span>}
                </span>
                {current && <span className="picker-note">current</span>}
                {folder.id === movingId && <span className="picker-note">this folder</span>}
              </button>
            </li>
          );
        })}
        {rows.length === 0 && <li className="picker-empty">No folder matches &ldquo;{filter.trim()}&rdquo;</li>}
      </ul>
    </>
  );
}

function ViewToggle({ view, onChange }) {
  return (
    <div className="view-toggle" role="group" aria-label="View">
      <button
        className={view === "grid" ? "active" : undefined}
        aria-pressed={view === "grid"}
        aria-label="Grid view"
        title="Grid view"
        onClick={() => onChange("grid")}
      >
        <GridIcon />
      </button>
      <button
        className={view === "list" ? "active" : undefined}
        aria-pressed={view === "list"}
        aria-label="List view"
        title="List view"
        onClick={() => onChange("list")}
      >
        <ListIcon />
      </button>
    </div>
  );
}

function FileCollection({ files, view, status, onOpen, actionsFor, titleFor, showPath }) {
  if (view === "grid") {
    return (
      <div className="grid">
        {files.map((file) => (
          <div className="card file" key={file.id}>
            <button
              className="card-main"
              onClick={() => onOpen(file)}
              disabled={file.unreadable || Boolean(status)}
              title={titleFor(file) || undefined}
            >
              <TypeBadge file={file} />
              <ClippedText as="p" className="card-title">
                {file.name}
              </ClippedText>
              <p className="card-meta" title={formatFullDate(file.createdAt)}>
                {formatSize(file.size)} · {formatDate(file.createdAt)}
              </p>
              {showPath && <p className="card-path">in {pathLabel(file.path)}</p>}
              <Tags tags={file.tags} />
            </button>
            <ItemMenu label={file.name} items={actionsFor(file)} />
          </div>
        ))}
      </div>
    );
  }

  return (
    <table className="file-table">
      <thead>
        <tr>
          <th>Name</th>
          {showPath && <th>Location</th>}
          <th>Size</th>
          <th>Added</th>
          <th>
            <span className="visually-hidden">Actions</span>
          </th>
        </tr>
      </thead>
      <tbody>
        {files.map((file) => (
          <tr key={file.id}>
            <td className="name-cell">
              <button
                className="row-main"
                onClick={() => onOpen(file)}
                disabled={file.unreadable || Boolean(status)}
                title={titleFor(file) || undefined}
              >
                <TypeBadge file={file} />
                <ClippedText className="row-name">{file.name}</ClippedText>
                <Tags tags={file.tags} />
              </button>
            </td>
            {showPath && <td className="muted">{pathLabel(file.path)}</td>}
            <td className="muted">{formatSize(file.size)}</td>
            <td className="muted" title={formatFullDate(file.createdAt)}>
              {formatDate(file.createdAt)}
            </td>
            <td className="actions-cell">
              <ItemMenu label={file.name} items={actionsFor(file)} />
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

export default function Vault() {
  const { session, refreshProfile } = useAuth();
  const location = useLocation();
  const navigate = useNavigate();
  const path = location.state?.path ?? [];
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
  const [searchParams] = useSearchParams();
  const query = (searchParams.get("q") || "").trim();
  const searching = query.length > 0;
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

  function goTo(newPath) {
    setNewFolderName(null);
    setActionError("");
    navigate("/vault", { state: { path: newPath } });
  }

  function changeView(next) {
    setView(next);
    try {
      localStorage.setItem(VIEW_KEY, next);
    } catch {
      return;
    }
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
  const folderResults = searching ? index.folders.filter((folder) => matchesQuery(folder, query)) : [];
  const fileResults = searching ? index.files.filter((file) => matchesQuery(file, query)) : [];

  if (searching) {
    return (
      <div className="vault">
        <div className="toolbar">
          <h2 className="breadcrumb">
            Results for &ldquo;{query}&rdquo;
            {index.ready && (
              <span className="result-count">
                {" "}
                · {folderResults.length + fileResults.length}{" "}
                {folderResults.length + fileResults.length === 1 ? "match" : "matches"}
              </span>
            )}
          </h2>
          <div className="toolbar-actions">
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
                  actionsFor={searchFileActions}
                  titleFor={openTitle}
                  showPath
                />
              </>
            )}

            {!index.error && folderResults.length === 0 && fileResults.length === 0 && (
              <div className="empty-drop">
                <p className="empty-title">No matches</p>
                <p>Nothing in your vault has a name or tag containing &ldquo;{query}&rdquo;.</p>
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
                files={data.files}
                view={view}
                status={status}
                onOpen={handleOpen}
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
