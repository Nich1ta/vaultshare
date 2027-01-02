/*
 * Opening and downloading a file, shared by the vault, the groups and the
 * favorites. Files that are safe to preview open in a new tab, the others are
 * downloaded. Progress and errors go to the page through the two setters.
 */
import { showInTab } from "../preview.js";
import { canPreview, downloadFile, saveBlob } from "../vault.js";

export default function useFileOpener(setStatus, setError) {
  async function handleDownload(file) {
    setError("");
    setStatus(`Downloading and decrypting ${file.name}...`);
    try {
      saveBlob(await downloadFile(file), file.name);
    } catch (err) {
      setError(err.message);
    } finally {
      setStatus("");
    }
  }

  async function handleOpen(file) {
    if (!canPreview(file)) return handleDownload(file);
    const tab = window.open("", "_blank");
    if (!tab) {
      setError("The browser blocked the new tab. Allow pop-ups for this site, or use Download.");
      return;
    }
    tab.opener = null;
    tab.document.title = "Decrypting...";
    setError("");
    setStatus(`Downloading and decrypting ${file.name}...`);
    try {
      showInTab(await downloadFile(file), file, tab);
    } catch (err) {
      tab.close();
      setError(err.message);
    } finally {
      setStatus("");
    }
  }

  return { handleOpen, handleDownload };
}
