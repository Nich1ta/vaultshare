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
  };
}

export function loginErrorMessage(err) {
  if (err.status === 401) return "Wrong email or password.";
  if (err.status === 409) return "An account with this email already exists.";
  if (err.status === 429) return "Too many attempts. Try again in a few minutes.";
  if (err.status) return err.message;
  return "Can't reach the server. Is the backend running?";
}
