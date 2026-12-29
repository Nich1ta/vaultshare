/*
 * Expiry dates. A date is a "YYYY-MM-DD" text encrypted with the file's key,
 * like the tags, so sorting, counting and reminders all happen here in the
 * browser. A document is still valid on its expiry day, and an expired one is
 * only marked: nothing is ever deleted.
 */
import { api } from "./api.js";
import * as c from "./crypto.js";
import { openFiles, openLocatedFiles } from "./located-files.js";

export const REMINDER_DAYS = 30;

export async function setFileExpiry(file, expiry) {
  const encryptedExpiry = expiry ? await c.encryptText(expiry, file.fileKey) : null;
  await api(`/files/${file.id}`, { method: "PATCH", json: { encryptedExpiry } });
  return { ...file, encryptedExpiry, expiry };
}

export function daysLeft(expiry, today = new Date()) {
  const [year, month, day] = expiry.split("-").map(Number);
  const start = Date.UTC(today.getFullYear(), today.getMonth(), today.getDate());
  return Math.round((Date.UTC(year, month - 1, day) - start) / 86400000);
}

export function formatExpiry(expiry) {
  const [year, month, day] = expiry.split("-").map(Number);
  return new Date(year, month - 1, day).toLocaleDateString("en-GB", {
    day: "numeric",
    month: "short",
    year: "numeric",
  });
}

export function expiryStatus(expiry, today) {
  const days = daysLeft(expiry, today);
  if (days < -1) return { level: "expired", label: `Expired ${-days} days ago` };
  if (days === -1) return { level: "expired", label: "Expired yesterday" };
  if (days === 0) return { level: "soon", label: "Expires today" };
  if (days === 1) return { level: "soon", label: "Expires tomorrow" };
  if (days <= REMINDER_DAYS) return { level: "soon", label: `Expires in ${days} days` };
  return { level: "later", label: `Expires ${formatExpiry(expiry)}` };
}

export async function listExpiring(session) {
  return openLocatedFiles(session, await api("/files/expiring"));
}

export function countByLevel(files, today) {
  const counts = { expired: 0, soon: 0 };
  for (const file of files) {
    const level = file.expiry && expiryStatus(file.expiry, today).level;
    if (level in counts) counts[level]++;
  }
  return counts;
}

export function reminderText({ expired, soon }) {
  const documents = (count) => `${count} document${count === 1 ? "" : "s"}`;
  const expiring = soon === 1 ? "expires soon" : "expire soon";
  const past = `${documents(expired)} ${expired === 1 ? "has" : "have"} expired`;
  if (expired && soon) return `${past}, and ${soon} more ${expiring}.`;
  if (expired) return `${past}.`;
  return soon ? `${documents(soon)} ${expiring}.` : "";
}

export async function countReminders(session) {
  return countByLevel(await openFiles(session, await api("/files/expiring")));
}
