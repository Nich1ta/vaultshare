/*
 * Small client for the VaultShare API. Every request goes to /api/...,
 * which Vite forwards to the Express server during development; in production
 * the same server sends the website, so the address is already the right one.
 * It adds the token, turns error answers into ApiError, and calls the
 * "unauthorized" handler when the server says the session has ended. A late
 * answer to a request sent with an older token is ignored: after a password
 * change the session goes on with a new one.
 */
export class ApiError extends Error {
  constructor(status, message, body) {
    super(message);
    this.status = status;
    this.body = body;
  }
}

let authToken = null;
let onUnauthorized = () => {};

export function setAuthToken(token) {
  authToken = token;
}

export function setUnauthorizedHandler(handler) {
  onUnauthorized = handler;
}

export async function api(path, { method = "GET", json, form, raw = false } = {}) {
  const headers = {};
  const token = authToken;
  if (token) headers.Authorization = `Bearer ${token}`;

  let body;
  if (form) {
    body = form;
  } else if (json !== undefined) {
    headers["Content-Type"] = "application/json";
    body = JSON.stringify(json);
  }

  const res = await fetch(`/api${path}`, { method, headers, body });

  if (res.status === 401 && token && token === authToken) onUnauthorized();
  if (!res.ok) {
    const data = await res.json().catch(() => ({}));
    throw new ApiError(res.status, data.error || res.statusText, data);
  }
  if (raw) return res;
  if (res.status === 204) return null;
  return res.json();
}
