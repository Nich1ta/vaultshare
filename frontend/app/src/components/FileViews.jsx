/*
 * Shared pieces for showing files: the type badge, the tags, the
 * expiry label, the star, the grid/list toggle, the sort menu, and the file collection itself
 * in grid or list view. Used by every page that lists files.
 */
import FileName from "./FileName.jsx";
import ItemMenu from "./ItemMenu.jsx";
import { GridIcon, ListIcon, StarIcon } from "./Icons.jsx";
import { expiryStatus, formatExpiry } from "../expiry.js";
import { SORTS } from "../file-lists.js";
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

function ExpiryLabel({ expiry }) {
  if (!expiry) return null;
  const { level, label } = expiryStatus(expiry);
  return (
    <span className={`expiry-label ${level}`} title={`Expiry date: ${formatExpiry(expiry)}`}>
      {label}
    </span>
  );
}

function StarButton({ file, onToggle }) {
  return (
    <button
      className={file.favorite ? "star-button starred" : "star-button"}
      aria-pressed={file.favorite}
      aria-label={`Favorite ${file.name}`}
      title={file.favorite ? "Remove from favorites" : "Add to favorites"}
      onClick={() => onToggle(file)}
    >
      <StarIcon size={16} filled={file.favorite} />
    </button>
  );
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

export function SortSelect({ sort, onChange }) {
  return (
    <select className="compact-select" aria-label="Sort by" title="Sort by" value={sort} onChange={(event) => onChange(event.target.value)}>
      {SORTS.map(({ value, label }) => (
        <option key={value} value={value}>
          {label}
        </option>
      ))}
    </select>
  );
}

export function FileCollection({
  files,
  view,
  status,
  onOpen,
  onToggleFavorite,
  actionsFor,
  titleFor,
  showPath,
  showUploader,
}) {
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
              <FileName as="p" className="card-title" name={file.name} />
              <p className="card-meta" title={formatFullDate(file.createdAt)}>
                {formatSize(file.size)} · {formatDate(file.createdAt)}
              </p>
              {showPath && <p className="card-path">in {file.location ?? pathLabel(file.path)}</p>}
              {showUploader && <p className="card-uploader">by {file.uploader}</p>}
              <Tags tags={file.tags} />
              <ExpiryLabel expiry={file.expiry} />
            </button>
            <StarButton file={file} onToggle={onToggleFavorite} />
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
                <FileName className="row-name" name={file.name} />
                <Tags tags={file.tags} />
                <ExpiryLabel expiry={file.expiry} />
              </button>
            </td>
            {showPath && <td className="muted">{file.location ?? pathLabel(file.path)}</td>}
            {showUploader && <td className="muted">{file.uploader}</td>}
            <td className="muted">{formatSize(file.size)}</td>
            <td className="muted" title={formatFullDate(file.createdAt)}>
              {formatDate(file.createdAt)}
            </td>
            <td className="actions-cell">
              <div className="row-actions">
                <StarButton file={file} onToggle={onToggleFavorite} />
                <ItemMenu label={file.name} items={actionsFor(file)} />
              </div>
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}
