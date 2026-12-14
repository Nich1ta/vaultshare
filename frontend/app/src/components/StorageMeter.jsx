import { formatSize } from "../vault.js";

export default function StorageMeter({ profile }) {
  if (!profile) return <p className="storage-text">Loading storage...</p>;

  const used = Number(profile.storageUsed);
  const limit = Number(profile.storageLimit);
  const ratio = limit > 0 ? Math.min(used / limit, 1) : 0;
  const level = ratio >= 0.95 ? "critical" : ratio >= 0.8 ? "warning" : "";
  const width = used > 0 ? Math.max(ratio * 100, 1) : 0;

  return (
    <div className="storage-meter">
      <div
        className="storage-bar"
        role="progressbar"
        aria-label="Storage used"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={Math.round(ratio * 100)}
      >
        <div className={`storage-fill ${level}`} style={{ width: `${width}%` }} />
      </div>
      <p className="storage-text">
        {formatSize(used)} of {formatSize(limit)} used
      </p>
    </div>
  );
}
