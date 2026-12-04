/*
 * VaultShare's cryptography. It runs only in the browser and uses only the
 * standard Web Crypto API: no algorithm is implemented here (NFR12).
 *
 * password + email --PBKDF2--> master key --HKDF--> login key (sent to the server)
 *                                                 --HKDF + keySalt--> personal key
 * personal key --AES-GCM wrap--> RSA private key (stored on the server only wrapped)
 * recovery key (128 random bits) --HKDF--> recovery login key + recovery wrapping key
 * file --AES-GCM with a new file key--> ciphertext; file key --wrapped with the public key
 * (personal files) or the group key (group files); names and tags --AES-GCM with the file key
 * group key (AES) --wrapped with each member's public key; rotation replaces it for everyone
 */
const subtle = globalThis.crypto.subtle;
const encoder = new TextEncoder();
const decoder = new TextDecoder();

export const PBKDF2_ITERATIONS = 600000;

const RSA = { name: "RSA-OAEP", hash: "SHA-256" };
const BASE32 = "0123456789ABCDEFGHJKMNPQRSTVWXYZ";
const GROUP_KEY_USAGES = ["encrypt", "decrypt", "wrapKey", "unwrapKey"];

export function randomBytes(length) {
  return globalThis.crypto.getRandomValues(new Uint8Array(length));
}

export function toBase64(data) {
  const bytes = data instanceof Uint8Array ? data : new Uint8Array(data);
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary);
}

export function fromBase64(text) {
  const binary = atob(text);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return bytes;
}

export function normalizeEmail(email) {
  return email.trim().toLowerCase();
}

export function newKeySalt() {
  return toBase64(randomBytes(16));
}

export async function deriveMasterKey(password, email) {
  const salt = await subtle.digest("SHA-256", encoder.encode(`vaultshare:${normalizeEmail(email)}`));
  const passwordKey = await subtle.importKey("raw", encoder.encode(password), "PBKDF2", false, ["deriveBits"]);
  const bits = await subtle.deriveBits(
    { name: "PBKDF2", hash: "SHA-256", salt, iterations: PBKDF2_ITERATIONS },
    passwordKey,
    256,
  );
  return subtle.importKey("raw", bits, "HKDF", false, ["deriveBits", "deriveKey"]);
}

export async function deriveLoginKey(masterKey) {
  const bits = await subtle.deriveBits(
    { name: "HKDF", hash: "SHA-256", salt: new Uint8Array(0), info: encoder.encode("vaultshare-login") },
    masterKey,
    256,
  );
  return toBase64(bits);
}

export function derivePersonalKey(masterKey, keySalt) {
  return subtle.deriveKey(
    { name: "HKDF", hash: "SHA-256", salt: fromBase64(keySalt), info: encoder.encode("vaultshare-personal") },
    masterKey,
    { name: "AES-GCM", length: 256 },
    false,
    ["wrapKey", "unwrapKey"],
  );
}

function pack(iv, data) {
  const out = new Uint8Array(iv.length + data.byteLength);
  out.set(iv);
  out.set(new Uint8Array(data), iv.length);
  return toBase64(out);
}

function unpack(text) {
  const bytes = fromBase64(text);
  return { iv: bytes.slice(0, 12), data: bytes.slice(12) };
}

export function generateKeyPair() {
  return subtle.generateKey(
    { ...RSA, modulusLength: 3072, publicExponent: new Uint8Array([1, 0, 1]) },
    true,
    ["encrypt", "decrypt", "wrapKey", "unwrapKey"],
  );
}

export async function exportPublicKey(publicKey) {
  return toBase64(await subtle.exportKey("spki", publicKey));
}

export function importPublicKey(text) {
  return subtle.importKey("spki", fromBase64(text), RSA, true, ["encrypt", "wrapKey"]);
}

export async function sealPrivateKey(privateKey, wrappingKey) {
  const iv = randomBytes(12);
  const wrapped = await subtle.wrapKey("pkcs8", privateKey, wrappingKey, { name: "AES-GCM", iv });
  return pack(iv, wrapped);
}

export function openPrivateKey(sealed, wrappingKey, { extractable = false } = {}) {
  const { iv, data } = unpack(sealed);
  return subtle.unwrapKey("pkcs8", data, wrappingKey, { name: "AES-GCM", iv }, RSA, extractable, [
    "decrypt",
    "unwrapKey",
  ]);
}

function toBase32(bytes) {
  let bits = 0;
  let value = 0;
  let out = "";
  for (const byte of bytes) {
    value = (value << 8) | byte;
    bits += 8;
    while (bits >= 5) {
      out += BASE32[(value >>> (bits - 5)) & 31];
      bits -= 5;
    }
  }
  if (bits > 0) out += BASE32[(value << (5 - bits)) & 31];
  return out;
}

function fromBase32(text) {
  let bits = 0;
  let value = 0;
  const out = [];
  for (const char of text) {
    const index = BASE32.indexOf(char);
    if (index === -1) throw new Error("The recovery key contains an invalid character");
    value = (value << 5) | index;
    bits += 5;
    if (bits >= 8) {
      out.push((value >>> (bits - 8)) & 255);
      bits -= 8;
    }
  }
  return new Uint8Array(out);
}

export function generateRecoveryKey() {
  return toBase32(randomBytes(16)).match(/.{1,4}/g).join("-");
}

export function parseRecoveryKey(text) {
  const clean = text.toUpperCase().replace(/[\s-]/g, "").replace(/O/g, "0").replace(/[IL]/g, "1");
  const bytes = fromBase32(clean);
  if (clean.length !== 26 || bytes.length !== 16 || toBase32(bytes) !== clean) {
    throw new Error("This is not a valid recovery key");
  }
  return bytes;
}

export async function deriveRecoveryKeys(recoveryKey) {
  const base = await subtle.importKey("raw", parseRecoveryKey(recoveryKey), "HKDF", false, [
    "deriveBits",
    "deriveKey",
  ]);
  const params = (label) => ({
    name: "HKDF",
    hash: "SHA-256",
    salt: new Uint8Array(0),
    info: encoder.encode(label),
  });
  const loginBits = await subtle.deriveBits(params("vaultshare-recovery-login"), base, 256);
  const wrappingKey = await subtle.deriveKey(
    params("vaultshare-recovery-wrap"),
    base,
    { name: "AES-GCM", length: 256 },
    false,
    ["wrapKey", "unwrapKey"],
  );
  return { recoveryLoginKey: toBase64(loginBits), wrappingKey };
}

function wrapParams(key) {
  if (key.algorithm.name === "RSA-OAEP") return { params: { name: "RSA-OAEP" }, iv: null };
  const iv = randomBytes(12);
  return { params: { name: "AES-GCM", iv }, iv };
}

export function generateFileKey() {
  return subtle.generateKey({ name: "AES-GCM", length: 256 }, true, ["encrypt", "decrypt"]);
}

export async function sha256Hex(data) {
  const hash = new Uint8Array(await subtle.digest("SHA-256", data));
  return Array.from(hash, (byte) => byte.toString(16).padStart(2, "0")).join("");
}

export async function encryptFile(data) {
  const fileKey = await generateFileKey();
  const iv = randomBytes(12);
  const ciphertext = new Uint8Array(await subtle.encrypt({ name: "AES-GCM", iv }, fileKey, data));
  return { fileKey, iv: toBase64(iv), ciphertext, sha256: await sha256Hex(ciphertext) };
}

export async function checkIntegrity(ciphertext, expectedSha256) {
  if ((await sha256Hex(ciphertext)) !== expectedSha256) {
    throw new Error("This file was altered: its SHA-256 doesn't match");
  }
}

export function decryptFile(ciphertext, fileKey, iv) {
  return subtle.decrypt({ name: "AES-GCM", iv: fromBase64(iv) }, fileKey, ciphertext);
}

export async function wrapSymmetricKey(key, wrappingKey) {
  const { params, iv } = wrapParams(wrappingKey);
  const wrapped = await subtle.wrapKey("raw", key, wrappingKey, params);
  return iv ? pack(iv, wrapped) : toBase64(wrapped);
}

export function unwrapSymmetricKey(text, unwrappingKey, usages = ["encrypt", "decrypt"]) {
  const isRsa = unwrappingKey.algorithm.name === "RSA-OAEP";
  const { iv, data } = isRsa ? { iv: null, data: fromBase64(text) } : unpack(text);
  const params = isRsa ? { name: "RSA-OAEP" } : { name: "AES-GCM", iv };
  return subtle.unwrapKey("raw", data, unwrappingKey, params, { name: "AES-GCM", length: 256 }, true, usages);
}

export async function encryptText(text, key) {
  const iv = randomBytes(12);
  return pack(iv, await subtle.encrypt({ name: "AES-GCM", iv }, key, encoder.encode(text)));
}

export async function decryptText(packed, key) {
  const { iv, data } = unpack(packed);
  return decoder.decode(await subtle.decrypt({ name: "AES-GCM", iv }, key, data));
}

export function encryptTags(tags, key) {
  return encryptText(JSON.stringify(tags), key);
}

export async function decryptTags(packed, key) {
  return packed ? JSON.parse(await decryptText(packed, key)) : [];
}

export async function sealText(text, publicKey) {
  const bytes = encoder.encode(text);
  if (bytes.length > 300) throw new Error("This name is too long");
  return toBase64(await subtle.encrypt({ name: "RSA-OAEP" }, publicKey, bytes));
}

export async function openText(sealed, privateKey) {
  return decoder.decode(await subtle.decrypt({ name: "RSA-OAEP" }, privateKey, fromBase64(sealed)));
}

export function generateGroupKey() {
  return subtle.generateKey({ name: "AES-GCM", length: 256 }, true, GROUP_KEY_USAGES);
}

export async function wrapGroupKeyForMember(groupKey, publicKeyText) {
  return wrapSymmetricKey(groupKey, await importPublicKey(publicKeyText));
}

export function openGroupKey(encryptedGroupKey, privateKey) {
  return unwrapSymmetricKey(encryptedGroupKey, privateKey, GROUP_KEY_USAGES);
}

export async function createGroupKeys(name, ownPublicKey) {
  const groupKey = await generateGroupKey();
  return {
    groupKey,
    encryptedName: await encryptText(name, groupKey),
    encryptedGroupKey: await wrapSymmetricKey(groupKey, ownPublicKey),
  };
}

export async function rewrapKey(encryptedKey, fromKey, toKey) {
  return wrapSymmetricKey(await unwrapSymmetricKey(encryptedKey, fromKey), toKey);
}

export async function rotateGroupKey({ oldGroupKey, name, keyVersion, members, files }) {
  const groupKey = await generateGroupKey();
  const memberKeys = await Promise.all(
    members.map(async (member) => ({
      userId: member.userId,
      encryptedGroupKey: await wrapGroupKeyForMember(groupKey, member.publicKey),
    })),
  );
  const fileKeys = await Promise.all(
    files.map(async (file) => ({
      fileId: file.id,
      encryptedKey: await rewrapKey(file.encryptedKey, oldGroupKey, groupKey),
    })),
  );
  return {
    groupKey,
    body: {
      keyVersion: keyVersion + 1,
      encryptedName: await encryptText(name, groupKey),
      memberKeys,
      fileKeys,
    },
  };
}

export function keyForMyVault(encryptedKey, groupKey, ownPublicKey) {
  return rewrapKey(encryptedKey, groupKey, ownPublicKey);
}

