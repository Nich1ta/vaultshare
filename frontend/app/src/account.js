/*
 * Account flows built on the crypto module. The password stays inside this
 * file: only keys derived from it are sent to the server.
 */
import { api } from "./api.js";
import * as c from "./crypto.js";

export const MIN_PASSWORD_LENGTH = 10;

export async function createAccount({ name, email, password }) {
  const masterKey = await c.deriveMasterKey(password, email);
  const keySalt = c.newKeySalt();
  const personalKey = await c.derivePersonalKey(masterKey, keySalt);
  const { publicKey, privateKey } = await c.generateKeyPair();
  const recoveryKey = c.generateRecoveryKey();
  const recovery = await c.deriveRecoveryKeys(recoveryKey);

  await api("/auth/register", {
    method: "POST",
    json: {
      name,
      email,
      loginKey: await c.deriveLoginKey(masterKey),
      publicKey: await c.exportPublicKey(publicKey),
      encryptedPrivateKey: await c.sealPrivateKey(privateKey, personalKey),
      keySalt,
      recoveryLoginKey: recovery.recoveryLoginKey,
      recoveryEncryptedPrivateKey: await c.sealPrivateKey(privateKey, recovery.wrappingKey),
    },
  });

  return recoveryKey;
}

export async function logIn({ email, password }) {
  const masterKey = await c.deriveMasterKey(password, email);
  const res = await api("/auth/login", {
    method: "POST",
    json: { email, loginKey: await c.deriveLoginKey(masterKey) },
  });
  const personalKey = await c.derivePersonalKey(masterKey, res.keySalt);
  return {
    token: res.token,
    user: res.user,
    privateKey: await c.openPrivateKey(res.encryptedPrivateKey, personalKey),
    publicKey: await c.importPublicKey(res.publicKey),
    publicKeyText: res.publicKey,
    keySalt: res.keySalt,
    encryptedPrivateKey: res.encryptedPrivateKey,
  };
}

export async function recoverAccount({ email, recoveryKey, newPassword }) {
  const recovery = await c.deriveRecoveryKeys(recoveryKey);
  const { recoveryEncryptedPrivateKey } = await api("/auth/recover/start", {
    method: "POST",
    json: { email, recoveryLoginKey: recovery.recoveryLoginKey },
  });
  const privateKey = await c.openPrivateKey(recoveryEncryptedPrivateKey, recovery.wrappingKey, {
    extractable: true,
  });

  const masterKey = await c.deriveMasterKey(newPassword, email);
  const newKeySalt = c.newKeySalt();
  const personalKey = await c.derivePersonalKey(masterKey, newKeySalt);
  const newRecoveryKey = c.generateRecoveryKey();
  const newRecovery = await c.deriveRecoveryKeys(newRecoveryKey);

  await api("/auth/recover/finish", {
    method: "POST",
    json: {
      email,
      recoveryLoginKey: recovery.recoveryLoginKey,
      newLoginKey: await c.deriveLoginKey(masterKey),
      newKeySalt,
      newEncryptedPrivateKey: await c.sealPrivateKey(privateKey, personalKey),
      newRecoveryLoginKey: newRecovery.recoveryLoginKey,
      newRecoveryEncryptedPrivateKey: await c.sealPrivateKey(privateKey, newRecovery.wrappingKey),
    },
  });

  return newRecoveryKey;
}

export async function changeName(name) {
  const result = await api("/auth/me", { method: "PATCH", json: { name } });
  return result.name;
}

export async function changePassword(session, { currentPassword, newPassword }) {
  const { email } = session.user;
  const currentMasterKey = await c.deriveMasterKey(currentPassword, email);
  const currentPersonalKey = await c.derivePersonalKey(currentMasterKey, session.keySalt);
  let privateKey;
  try {
    privateKey = await c.openPrivateKey(session.encryptedPrivateKey, currentPersonalKey, { extractable: true });
  } catch {
    throw new Error("Wrong current password.");
  }

  const masterKey = await c.deriveMasterKey(newPassword, email);
  const keySalt = c.newKeySalt();
  const encryptedPrivateKey = await c.sealPrivateKey(privateKey, await c.derivePersonalKey(masterKey, keySalt));
  const { token } = await api("/auth/password", {
    method: "POST",
    json: {
      currentLoginKey: await c.deriveLoginKey(currentMasterKey),
      newLoginKey: await c.deriveLoginKey(masterKey),
      newKeySalt: keySalt,
      newEncryptedPrivateKey: encryptedPrivateKey,
    },
  });
  return { token, keySalt, encryptedPrivateKey };
}

export function logOutEverywhere() {
  return api("/auth/logout-all", { method: "POST" });
}

export async function deleteAccount(session, password) {
  const masterKey = await c.deriveMasterKey(password, session.user.email);
  await api("/auth/me", { method: "DELETE", json: { loginKey: await c.deriveLoginKey(masterKey) } });
}

export function accountErrorMessage(err) {
  if (err.status === 403 || err.status === 409) return `${err.message}.`;
  return loginErrorMessage(err, "Your session has ended. Log in again.");
}

export function loginErrorMessage(err, wrongCredentials = "Wrong email or password.") {
  if (err.status === 401) return wrongCredentials;
  if (err.status === 409) return "An account with this email already exists.";
  if (err.status === 429) return "Too many attempts. Try again in a few minutes.";
  if (err.status) return err.message;
  if (err instanceof TypeError) return "Can't reach the server. Is the backend running?";
  return err.message;
}
