/*
 * Personal vault operations, built on the API client and the crypto module.
 * Folder names are sealed with the user's public key. Every file has its own
 * AES key, wrapped with the public key, and its name, tags and expiry date are
 * encrypted with that file key. Decryption happens here, in the browser; the server
 * only ever receives and returns encrypted data.
 */
import { zipSync } from "fflate";
import { api } from "./api.js";
import * as c from "./crypto.js";

export const MAX_FILE_SIZE = 100 * 1024 * 1024;
export const MAX_ZIP_SIZE = 500 * 1024 * 1024;
export const MAX_TAGS = 10;
export const MAX_TAG_LENGTH = 30;

async function openFolder(session, folder) {
  try {
    return { ...folder, name: await c.openText(folder.encryptedName, session.privateKey) };
  } catch {
    return { ...folder, name: "Unreadable folder", unreadable: true };
  }
}

function openFile(session, file) {
  return openFileWithKey(session.privateKey, file);
}

function isDate(text) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(text)) return false;
  const date = new Date(`${text}T00:00:00Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().startsWith(text);
}

async function openExpiry(encryptedExpiry, fileKey) {
  if (!encryptedExpiry) return null;
  const expiry = await c.decryptText(encryptedExpiry, fileKey);
  return isDate(expiry) ? expiry : null;
}

export async function openFileWithKey(unwrappingKey, file) {
  try {
    const fileKey = await c.unwrapSymmetricKey(file.encryptedKey, unwrappingKey);
    return {
      ...file,
      fileKey,
      name: await c.decryptText(file.encryptedName, fileKey),
      tags: await c.decryptTags(file.encryptedTags, fileKey),
      expiry: await openExpiry(file.encryptedExpiry, fileKey),
    };
  } catch {
    return { ...file, name: "Unreadable file", tags: [], expiry: null, unreadable: true };
  }
}

export async function listFolders(session, parentId) {
  const query = parentId ? `?parentId=${encodeURIComponent(parentId)}` : "";
  const folders = await api(`/folders${query}`);
  return Promise.all(folders.map((folder) => openFolder(session, folder)));
}

export async function listFiles(session, folderId) {
  const query = folderId ? `?folderId=${encodeURIComponent(folderId)}` : "";
  const files = await api(`/files${query}`);
  return Promise.all(files.map((file) => openFile(session, file)));
}

export async function loadVaultIndex(session) {
  const folders = [];
  const files = [];
  let level = [{ id: null, path: [] }];
  while (level.length > 0) {
    const results = await Promise.all(
      level.map(async (parent) => {
        const [subfolders, inside] = await Promise.all([
          listFolders(session, parent.id),
          listFiles(session, parent.id),
        ]);
        return { parent, subfolders, inside };
      }),
    );
    level = [];
    for (const { parent, subfolders, inside } of results) {
      for (const file of inside) files.push({ ...file, path: parent.path });
      for (const folder of subfolders) {
        const fullPath = [...parent.path, { id: folder.id, name: folder.name }];
        folders.push({ ...folder, path: parent.path, fullPath });
        level.push({ id: folder.id, path: fullPath });
      }
    }
  }
  return { folders, files };
}

export function matchesQuery(item, query) {
  const needle = query.toLowerCase();
  if (needle.startsWith("#")) {
    const tag = needle.slice(1);
    return tag.length > 0 && (item.tags || []).some((other) => other.startsWith(tag));
  }
  return (
    item.name.toLowerCase().includes(needle) ||
    (item.tags || []).some((tag) => tag.toLowerCase().includes(needle))
  );
}

export async function loadFolderTree(session) {
  const tree = [];
  let level = [{ id: null, path: [] }];
  while (level.length > 0) {
    const results = await Promise.all(
      level.map(async (parent) => ({ parent, subfolders: await listFolders(session, parent.id) })),
    );
    level = [];
    for (const { parent, subfolders } of results) {
      for (const folder of subfolders) {
        const fullPath = [...parent.path, { id: folder.id, name: folder.name }];
        tree.push({ ...folder, fullPath });
        level.push({ id: folder.id, path: fullPath });
      }
    }
  }
  return tree.sort((a, b) => pathLabel(a.fullPath).localeCompare(pathLabel(b.fullPath)));
}

export function pathLabel(path) {
  return ["My files", ...path.map((folder) => folder.name)].join(" / ");
}

export async function createFolder(session, name, parentId) {
  const folder = await api("/folders", {
    method: "POST",
    json: {
      encryptedName: await c.sealText(name, session.publicKey),
      parentId: parentId || null,
    },
  });
  return { ...folder, name };
}

export function uniqueName(name, takenNames) {
  if (!takenNames.has(name)) return name;
  const dot = name.lastIndexOf(".");
  const base = dot > 0 ? name.slice(0, dot) : name;
  const extension = dot > 0 ? name.slice(dot) : "";
  let copy = 2;
  while (takenNames.has(`${base} (${copy})${extension}`)) copy++;
  return `${base} (${copy})${extension}`;
}

export function uploadFile(session, file, folderId, name = file.name, labels = {}) {
  return uploadEncrypted(session.publicKey, file, name, folderId ? { folderId } : {}, labels);
}

export async function uploadEncrypted(wrappingKey, file, name, placement, { tags = [], expiry = null } = {}) {
  if (file.size + 16 > MAX_FILE_SIZE) throw new Error(`${name} is bigger than 100 MB`);

  const data = new Uint8Array(await file.arrayBuffer());
  const { fileKey, iv, ciphertext, sha256 } = await c.encryptFile(data);
  const metadata = {
    encryptedName: await c.encryptText(name, fileKey),
    mimeType: file.type || "application/octet-stream",
    iv,
    sha256,
    encryptedKey: await c.wrapSymmetricKey(fileKey, wrappingKey),
    ...(tags.length > 0 && { encryptedTags: await c.encryptTags(tags, fileKey) }),
    ...(expiry && { encryptedExpiry: await c.encryptText(expiry, fileKey) }),
    ...placement,
  };

  const form = new FormData();
  form.append("metadata", JSON.stringify(metadata));
  form.append("file", new Blob([ciphertext]), "encrypted");
  const created = await api("/files", { method: "POST", form });
  return { ...created, fileKey, name, tags, expiry };
}

export async function renameFile(file, name) {
  await api(`/files/${file.id}`, {
    method: "PATCH",
    json: { encryptedName: await c.encryptText(name, file.fileKey) },
  });
  return { ...file, name };
}

export async function renameFolder(session, folder, name) {
  await api(`/folders/${folder.id}`, {
    method: "PATCH",
    json: { encryptedName: await c.sealText(name, session.publicKey) },
  });
  return { ...folder, name };
}

export async function moveFile(session, file, folderId) {
  const neighbours = await listFiles(session, folderId);
  const name = uniqueName(file.name, new Set(neighbours.map((other) => other.name)));
  const json = { folderId };
  if (name !== file.name) json.encryptedName = await c.encryptText(name, file.fileKey);
  await api(`/files/${file.id}`, { method: "PATCH", json });
  return { ...file, folderId, name };
}

export async function moveFolder(session, folder, parentId) {
  const neighbours = await listFolders(session, parentId);
  const name = uniqueName(folder.name, new Set(neighbours.map((other) => other.name)));
  const json = { parentId };
  if (name !== folder.name) json.encryptedName = await c.sealText(name, session.publicKey);
  await api(`/folders/${folder.id}`, { method: "PATCH", json });
  return { ...folder, parentId, name };
}

export function normalizeTag(text) {
  return text
    .trim()
    .replace(/^#+/, "")
    .replace(/\s+/g, "-")
    .toLowerCase()
    .slice(0, MAX_TAG_LENGTH);
}

export async function setFileTags(file, tags) {
  const encryptedTags = tags.length > 0 ? await c.encryptTags(tags, file.fileKey) : null;
  await api(`/files/${file.id}`, { method: "PATCH", json: { encryptedTags } });
  return { ...file, tags };
}

export function deleteFile(file) {
  return api(`/files/${file.id}`, { method: "DELETE" });
}

export function deleteFolder(folder) {
  return api(`/folders/${folder.id}`, { method: "DELETE" });
}

export async function downloadWithSample(file) {
  const res = await api(`/files/${file.id}/content`, { raw: true });
  const ciphertext = new Uint8Array(await res.arrayBuffer());
  await c.checkIntegrity(ciphertext, file.sha256);
  const plaintext = await c.decryptFile(ciphertext, file.fileKey, file.iv);
  return {
    blob: new Blob([plaintext], { type: file.mimeType }),
    sample: `${c.toBase64(ciphertext.slice(0, 90))}...`,
  };
}

export async function downloadFile(file) {
  return (await downloadWithSample(file)).blob;
}

const PREVIEWABLE_TYPES = new Set([
  "application/pdf",
  "image/png",
  "image/jpeg",
  "image/gif",
  "image/webp",
  "image/avif",
  "text/plain",
  "audio/mpeg",
  "audio/wav",
  "audio/ogg",
  "video/mp4",
  "video/webm",
]);

export function canPreview(file) {
  return PREVIEWABLE_TYPES.has(file.mimeType);
}

export function showInTab(blob, file, tab) {
  const url = URL.createObjectURL(new Blob([blob], { type: file.mimeType }));
  tab.location.href = url;
  setTimeout(() => URL.revokeObjectURL(url), 60000);
}

export function safeFileName(name) {
  const cleaned = Array.from(name, (char) =>
    char.charCodeAt(0) < 32 || '/\\:*?"<>|'.includes(char) ? "_" : char,
  ).join("");
  return /^\.*$/.test(cleaned) ? "_" : cleaned;
}

function nextName(name, takenByFolder, prefix) {
  if (!takenByFolder.has(prefix)) takenByFolder.set(prefix, new Set());
  const taken = takenByFolder.get(prefix);
  const unique = uniqueName(safeFileName(name), taken);
  taken.add(unique);
  return unique;
}

async function collectFolder(session, folder) {
  const files = [];
  const emptyFolders = [];
  const takenByFolder = new Map();
  let level = [{ id: folder.id, prefix: `${safeFileName(folder.name)}/` }];
  while (level.length > 0) {
    const results = await Promise.all(
      level.map(async (parent) => {
        const [subfolders, inside] = await Promise.all([
          listFolders(session, parent.id),
          listFiles(session, parent.id),
        ]);
        return { parent, subfolders, inside };
      }),
    );
    level = [];
    for (const { parent, subfolders, inside } of results) {
      if (subfolders.length === 0 && inside.length === 0) emptyFolders.push(parent.prefix);
      for (const sub of subfolders) {
        level.push({ id: sub.id, prefix: `${parent.prefix}${nextName(sub.name, takenByFolder, parent.prefix)}/` });
      }
      for (const file of inside) {
        files.push({ file, zipPath: parent.prefix + nextName(file.name, takenByFolder, parent.prefix) });
      }
    }
  }
  return { files, emptyFolders };
}

export async function downloadFolderAsZip(session, folder, onProgress) {
  const { files, emptyFolders } = await collectFolder(session, folder);
  const readable = files.filter(({ file }) => !file.unreadable);
  const skipped = files.filter(({ file }) => file.unreadable).map(({ zipPath }) => zipPath);

  const total = readable.reduce((sum, { file }) => sum + Number(file.size), 0);
  if (total > MAX_ZIP_SIZE) {
    throw new Error(
      `This folder holds ${formatSize(total)}: folders up to ${formatSize(MAX_ZIP_SIZE)} can be downloaded as a .zip`,
    );
  }

  const entries = {};
  for (const prefix of emptyFolders) entries[prefix] = new Uint8Array(0);
  for (const [position, { file, zipPath }] of readable.entries()) {
    onProgress(position + 1, readable.length, file.name);
    try {
      const plaintext = new Uint8Array(await (await downloadFile(file)).arrayBuffer());
      entries[zipPath] = [plaintext, { mtime: new Date(file.createdAt) }];
    } catch {
      skipped.push(zipPath);
    }
  }

  const zipped = zipSync(entries, { level: 0 });
  return { blob: new Blob([zipped], { type: "application/zip" }), skipped };
}

export function saveBlob(blob, name) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function formatSize(bytes, { roundDown = false } = {}) {
  const units = ["B", "KB", "MB", "GB"];
  let value = Number(bytes);
  let unit = 0;
  while (value >= 1024 && unit < units.length - 1) {
    value /= 1024;
    unit++;
  }
  if (unit === 0) return `${value} ${units[unit]}`;
  const shown = roundDown ? Math.floor(value * 100) / 100 : Number(value.toFixed(1));
  return `${shown} ${units[unit]}`;
}

export function formatDate(text) {
  const date = new Date(text);
  const today = new Date();
  const startOfDay = (day) => new Date(day.getFullYear(), day.getMonth(), day.getDate()).getTime();
  const days = Math.round((startOfDay(today) - startOfDay(date)) / 86400000);
  if (days === 0) return "Today";
  if (days === 1) return "Yesterday";
  return date.toLocaleDateString("en-GB", {
    day: "numeric",
    month: "short",
    ...(date.getFullYear() !== today.getFullYear() && { year: "numeric" }),
  });
}

export function formatTime(text) {
  return new Date(text).toLocaleTimeString("en-GB", { timeStyle: "short" });
}

export function formatFullDate(text) {
  return new Date(text).toLocaleString("en-GB", { dateStyle: "long", timeStyle: "short" });
}

const TYPE_RULES = [
  [/^application\/pdf$/, "PDF", "type-pdf"],
  [/^image\//, "IMG", "type-image"],
  [/^video\//, "VID", "type-video"],
  [/^audio\//, "AUD", "type-audio"],
  [/zip|rar|7z|tar|gzip|compressed/, "ZIP", "type-archive"],
  [/spreadsheet|excel|csv/, "XLS", "type-sheet"],
  [/presentation|powerpoint/, "PPT", "type-slides"],
  [/word|document|rtf/, "DOC", "type-doc"],
  [/^text\//, "TXT", "type-text"],
];

export function fileType(file) {
  const rule = TYPE_RULES.find(([pattern]) => pattern.test(file.mimeType || ""));
  return rule ? { label: rule[1], className: rule[2] } : { label: "FILE", className: "type-other" };
}
