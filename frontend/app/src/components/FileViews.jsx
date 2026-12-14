/*
 * Shared pieces for showing files: the type badge, the tags, the grid/list
 * toggle, and the file collection itself in grid or list view. Used by the
 * personal vault and by group pages.
 */
import ClippedText from "./ClippedText.jsx";
import ItemMenu from "./ItemMenu.jsx";
import { GridIcon, ListIcon } from "./Icons.jsx";
import { fileType, formatDate, formatFullDate, formatSize, pathLabel } from "../vault.js";

export function TypeBadge({ file }) {
  const type = fileType(file);
  return <span className={`type-badge ${type.className}`}>{type.label}</span>;
}

export function Tags({ tags }) {
  return tags.map((tag) => (
    <span className="tag" key={tag}>
      #{tag}
    </span>
  ));
}

export function ViewToggle({ view, onChange }) {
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

export function FileCollection({ files, view, status, onOpen, actionsFor, titleFor, showPath, showUploader }) {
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
              {showUploader && <p className="card-uploader">by {file.uploader}</p>}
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
          {showUploader && <th>Uploaded by</th>}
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
            {showUploader && <td className="muted">{file.uploader}</td>}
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
