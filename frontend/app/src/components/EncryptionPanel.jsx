import { useEffect, useState } from "react";
import Dialog from "./Dialog.jsx";
import { formatExpiry } from "../expiry.js";
import { listGroupFiles, listGroups } from "../groups.js";
import { canPreview, downloadWithSample, formatSize, loadVaultIndex } from "../vault.js";

const MAX_SAMPLE_SIZE = 10 * 1024 * 1024;

function shorten(text) {
  return text.length > 120 ? `${text.slice(0, 120)}...` : text;
}

async function loadExamples(session) {
  const { files } = await loadVaultIndex(session);
  let examples = files.filter((file) => !file.unreadable);
  if (examples.length === 0) {
    const groups = (await listGroups(session)).filter((group) => !group.locked);
    const shared = await Promise.all(groups.map(listGroupFiles));
    examples = shared.flat().filter((file) => !file.unreadable);
  }
  return examples.sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
}

async function loadContents(file) {
  const { blob, sample } = await downloadWithSample(file);
  const isImage = file.mimeType.startsWith("image/") && canPreview(file);
  const isText = file.mimeType === "text/plain";
  return {
    fileId: file.id,
    sample,
    image: isImage ? blob : null,
    text: isText ? await blob.slice(0, 200).text() : null,
  };
}

function Contents({ file, contents, imageUrl }) {
  if (file.size > MAX_SAMPLE_SIZE) return "Too big to load here";
  if (!contents) return "Decrypting...";
  if (contents.error) return contents.error;
  if (imageUrl) return <img src={imageUrl} alt={file.name} />;
  if (contents.text !== null) return contents.text || "Empty file";
  return `The original file, ${formatSize(file.size)}`;
}

export default function EncryptionPanel({ session, onClose }) {
  const [files, setFiles] = useState(null);
  const [error, setError] = useState("");
  const [fileId, setFileId] = useState("");
  const [loaded, setLoaded] = useState(null);
  const [imageUrl, setImageUrl] = useState("");

  const file = files?.find((other) => other.id === fileId) ?? null;
  const contents = loaded?.fileId === fileId ? loaded : null;

  useEffect(() => {
    let cancelled = false;
    loadExamples(session)
      .then((examples) => {
        if (cancelled) return;
        setFiles(examples);
        setFileId(examples[0]?.id ?? "");
      })
      .catch((err) => {
        if (!cancelled) setError(err.message);
      });
    return () => {
      cancelled = true;
    };
  }, [session]);

  useEffect(() => {
    if (!file || file.size > MAX_SAMPLE_SIZE) return;
    let cancelled = false;
    let url = "";
    loadContents(file)
      .then((result) => {
        if (cancelled) return;
        if (result.image) url = URL.createObjectURL(result.image);
        setImageUrl(url);
        setLoaded(result);
      })
      .catch((err) => {
        if (cancelled) return;
        setImageUrl("");
        setLoaded({ fileId: file.id, sample: "", text: null, error: err.message });
      });
    return () => {
      cancelled = true;
      if (url) URL.revokeObjectURL(url);
    };
  }, [file]);

  return (
    <Dialog title="What the server sees" className="wide" onClose={onClose}>
      <p>Your browser encrypts each file before sending it. Here is one of yours, as each side sees it.</p>

      {error && <p className="error">{error}</p>}
      {!error && files === null && <p className="hint">Loading your files...</p>}
      {files?.length === 0 && <p className="hint">Upload a file first, then come back to see the comparison.</p>}

      {file && (
        <>
          <select aria-label="File to compare" value={fileId} onChange={(event) => setFileId(event.target.value)}>
            {files.map((other) => (
              <option key={other.id} value={other.id}>
                {other.name}
              </option>
            ))}
          </select>
          <table className="comparison">
            <thead>
              <tr>
                <td />
                <th scope="col">On the server</th>
                <th scope="col">In your browser</th>
              </tr>
            </thead>
            <tbody>
              <tr>
                <th scope="row">Name</th>
                <td className="scrambled">{shorten(file.encryptedName)}</td>
                <td>{file.name}</td>
              </tr>
              {file.tags.length > 0 && (
                <tr>
                  <th scope="row">Tags</th>
                  <td className="scrambled">{shorten(file.encryptedTags)}</td>
                  <td>{file.tags.map((tag) => `#${tag}`).join(" ")}</td>
                </tr>
              )}
              {file.expiry && (
                <tr>
                  <th scope="row">Expiry date</th>
                  <td className="scrambled">{shorten(file.encryptedExpiry)}</td>
                  <td>{formatExpiry(file.expiry)}</td>
                </tr>
              )}
              <tr>
                <th scope="row">Contents</th>
                <td className="scrambled">{contents?.sample || "Encrypted data"}</td>
                <td>
                  <Contents file={file} contents={contents} imageUrl={imageUrl} />
                </td>
              </tr>
              <tr>
                <th scope="row">File key</th>
                <td className="scrambled">{shorten(file.encryptedKey)}</td>
                <td>Unlocked in your browser, never sent in readable form</td>
              </tr>
            </tbody>
          </table>
        </>
      )}

      <p className="hint">
        The server does know some things: your name and email, who is in each group, and each file&apos;s size, type and
        upload date, which files you marked with a star, and which have an expiry date (but not the date itself).
      </p>
      <div className="dialog-actions">
        <button className="secondary" onClick={onClose}>
          Close
        </button>
      </div>
    </Dialog>
  );
}
