import { formatSize } from "../vault.js";

function storageParts(profile) {
  const used = Number(profile.storageUsed);
  const inGroups = Math.min(Number(profile.groupStorageUsed) || 0, used);
  const limit = Number(profile.storageLimit);
  return { used, inGroups, personal: used - inGroups, limit, free: Math.max(limit - used, 0) };
}

export default function StorageMeter({ profile, detailed = false }) {
  if (!profile) return <p className="storage-text">Loading storage...</p>;

  const { used, inGroups, personal, limit, free } = storageParts(profile);
  const ratio = limit > 0 ? Math.min(used / limit, 1) : 0;
  const level = ratio >= 0.95 ? "critical" : ratio >= 0.8 ? "warning" : "";
  const share = (bytes) => (limit > 0 && bytes > 0 ? Math.max((bytes / limit) * 100, 1) : 0);
  const summary = `Personal files: ${formatSize(personal)}\nShared in groups: ${formatSize(inGroups)}`;

  return (
    <div className="storage-meter" title={detailed ? undefined : summary}>
      <div
        className={`storage-bar ${level}`}
        role="progressbar"
        aria-label="Storage used"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={Math.round(ratio * 100)}
      >
        <div className="storage-fill personal" style={{ width: `${share(personal)}%` }} />
        <div className="storage-fill groups" style={{ width: `${share(inGroups)}%` }} />
      </div>
      <p className="storage-text">
        {formatSize(used)} of {formatSize(limit)} used
      </p>
      {detailed && (
        <dl className="storage-table">
          <dt>
            <span className="dot personal" />
            Personal files
          </dt>
          <dd>{formatSize(personal)}</dd>
          <dt>
            <span className="dot groups" />
            Shared in groups
          </dt>
          <dd>{formatSize(inGroups)}</dd>
          <dt>
            <span className="dot free" />
            Free
          </dt>
          <dd>{formatSize(free, { roundDown: true })}</dd>
        </dl>
      )}
      {detailed && (
        <p className="hint">Files you add to a group count toward your own storage, not the group owner&apos;s.</p>
      )}
    </div>
  );
}
