/*
 * The email used for the last login, kept in localStorage only to fill in the
 * login form. It's removed when the account is deleted.
 */
const EMAIL_KEY = "vaultshare.email";

export function readRememberedEmail() {
  try {
    return localStorage.getItem(EMAIL_KEY) || "";
  } catch {
    return "";
  }
}

export function rememberEmail(email) {
  try {
    localStorage.setItem(EMAIL_KEY, email.trim().toLowerCase());
  } catch {
    return;
  }
}

export function forgetEmail() {
  try {
    localStorage.removeItem(EMAIL_KEY);
  } catch {
    return;
  }
}
