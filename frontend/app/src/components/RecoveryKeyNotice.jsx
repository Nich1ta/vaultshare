import { useState } from "react";

export default function RecoveryKeyNotice({
  recoveryKey,
  onContinue,
  title = "Your recovery key",
  subtitle = "This is the only time you'll see it.",
}) {
  const [saved, setSaved] = useState(false);
  const [copied, setCopied] = useState(false);

  async function copy() {
    await navigator.clipboard.writeText(recoveryKey);
    setCopied(true);
  }

  function download() {
    const text = `VaultShare recovery key\n\n${recoveryKey}\n\nKeep it somewhere safe. It's the only way to get back into your account if you forget your password.\n`;
    const url = URL.createObjectURL(new Blob([text], { type: "text/plain" }));
    const link = document.createElement("a");
    link.href = url;
    link.download = "vaultshare-recovery-key.txt";
    link.click();
    URL.revokeObjectURL(url);
  }

  return (
    <div className="auth-page">
      <main className="auth-card">
        <h1>{title}</h1>
        <p className="tagline">{subtitle}</p>

        <p className="recovery-key">{recoveryKey}</p>

        <div className="actions">
          <button type="button" className="secondary" onClick={copy}>
            {copied ? "Copied ✓" : "Copy"}
          </button>
          <button type="button" className="secondary" onClick={download}>
            Download .txt
          </button>
        </div>

        <div className="note-box">
          <strong>Why this matters:</strong> your files are encrypted with keys only your password can
          unlock. If you forget the password, this key is the only way back in. Nobody, not even the
          VaultShare server, can recover your files without it.
        </div>

        <label className="checkbox">
          <input type="checkbox" checked={saved} onChange={(e) => setSaved(e.target.checked)} />
          I&apos;ve saved my recovery key somewhere safe
        </label>

        <button type="button" className="full" disabled={!saved} onClick={onContinue}>
          Continue to my vault
        </button>
      </main>
    </div>
  );
}
