/*
 * Tests for src/crypto.js. They run in Node, which has the same Web Crypto API
 * as the browser, so the code tested here is exactly the code the browser runs.
 */
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import * as c from "../src/crypto.js";

const pairPromise = c.generateKeyPair();

async function roundTrip(key, otherKey) {
  const { privateKey } = await pairPromise;
  return c.openPrivateKey(await c.sealPrivateKey(privateKey, key), otherKey);
}

async function canDecrypt(publicKey, privateKey) {
  const secret = new TextEncoder().encode("a group key would go here");
  const sealed = await crypto.subtle.encrypt({ name: "RSA-OAEP" }, publicKey, secret);
  const opened = await crypto.subtle.decrypt({ name: "RSA-OAEP" }, privateKey, sealed);
  return new TextDecoder().decode(opened) === "a group key would go here";
}

async function personalKey(password = "correct horse") {
  return c.derivePersonalKey(await c.deriveMasterKey(password, "nichita@example.com"), "AAAAAAAAAAAAAAAAAAAAAA==");
}

describe("Password → keys", () => {
  it("base64 encoding and decoding give back the same bytes", () => {
    const bytes = c.randomBytes(32);
    assert.deepEqual(c.fromBase64(c.toBase64(bytes)), bytes);
  });

  it("the same password and email always give the same login key", async () => {
    const a = await c.deriveLoginKey(await c.deriveMasterKey("correct horse", "nichita@example.com"));
    const b = await c.deriveLoginKey(await c.deriveMasterKey("correct horse", "nichita@example.com"));
    assert.equal(a, b);
    assert.equal(c.fromBase64(a).length, 32, "the login key should be 256 bits");
  });

  it("ignores capitals and spaces in the email", async () => {
    const a = await c.deriveLoginKey(await c.deriveMasterKey("correct horse", "nichita@example.com"));
    const b = await c.deriveLoginKey(await c.deriveMasterKey("correct horse", "  Nichita@Example.COM "));
    assert.equal(a, b);
  });

  it("a different password or a different email gives a different login key", async () => {
    const base = await c.deriveLoginKey(await c.deriveMasterKey("correct horse", "nichita@example.com"));
    const otherPassword = await c.deriveLoginKey(await c.deriveMasterKey("correct horsf", "nichita@example.com"));
    const otherEmail = await c.deriveLoginKey(await c.deriveMasterKey("correct horse", "gaia@example.com"));
    assert.notEqual(base, otherPassword);
    assert.notEqual(base, otherEmail);
  });

  it("the personal key is the same for the same password and keySalt", async () => {
    const salt = c.newKeySalt();
    const k1 = await c.derivePersonalKey(await c.deriveMasterKey("correct horse", "nichita@example.com"), salt);
    const k2 = await c.derivePersonalKey(await c.deriveMasterKey("correct horse", "nichita@example.com"), salt);
    await assert.doesNotReject(roundTrip(k1, k2));
  });

  it("a different keySalt gives a different personal key", async () => {
    const master = await c.deriveMasterKey("correct horse", "nichita@example.com");
    const k1 = await c.derivePersonalKey(master, c.newKeySalt());
    const k2 = await c.derivePersonalKey(master, c.newKeySalt());
    await assert.rejects(roundTrip(k1, k2));
  });

  it("the personal key can't be exported, so no script can read it out of the browser", async () => {
    const key = await c.derivePersonalKey(await c.deriveMasterKey("x", "y@example.com"), c.newKeySalt());
    assert.equal(key.extractable, false);
    await assert.rejects(crypto.subtle.exportKey("raw", key));
  });
});

describe("Key pair and private key", () => {
  it("exports the public key as text and imports it back", async () => {
    const { publicKey, privateKey } = await pairPromise;
    const text = await c.exportPublicKey(publicKey);
    assert.equal(typeof text, "string");
    assert.ok(await canDecrypt(await c.importPublicKey(text), privateKey));
  });

  it("wraps the private key with the personal key and unwraps a working copy", async () => {
    const { publicKey, privateKey } = await pairPromise;
    const sealed = await c.sealPrivateKey(privateKey, await personalKey());
    const opened = await c.openPrivateKey(sealed, await personalKey());
    assert.ok(await canDecrypt(publicKey, opened));
  });

  it("can't unwrap the private key with a wrong password", async () => {
    const { privateKey } = await pairPromise;
    const sealed = await c.sealPrivateKey(privateKey, await personalKey());
    await assert.rejects(c.openPrivateKey(sealed, await personalKey("wrong password")));
  });

  it("refuses a wrapped private key that was modified by even one byte", async () => {
    const { privateKey } = await pairPromise;
    const bytes = c.fromBase64(await c.sealPrivateKey(privateKey, await personalKey()));
    bytes[40] ^= 1;
    await assert.rejects(c.openPrivateKey(c.toBase64(bytes), await personalKey()));
  });

  it("wraps differently every time, thanks to a random IV", async () => {
    const { privateKey } = await pairPromise;
    const key = await personalKey();
    assert.notEqual(await c.sealPrivateKey(privateKey, key), await c.sealPrivateKey(privateKey, key));
  });

  it("the unwrapped private key can't be exported, unless explicitly asked for", async () => {
    const { privateKey } = await pairPromise;
    const sealed = await c.sealPrivateKey(privateKey, await personalKey());
    const locked = await c.openPrivateKey(sealed, await personalKey());
    assert.equal(locked.extractable, false);
    await assert.rejects(crypto.subtle.exportKey("pkcs8", locked));
    const temporary = await c.openPrivateKey(sealed, await personalKey(), { extractable: true });
    assert.equal(temporary.extractable, true);
  });
});

describe("Recovery key", () => {
  it("looks like 7 groups of easy-to-copy characters", () => {
    const key = c.generateRecoveryKey();
    assert.match(key, /^([0-9A-HJKMNP-TV-Z]{4}-){6}[0-9A-HJKMNP-TV-Z]{2}$/);
  });

  it("is different every time", () => {
    assert.notEqual(c.generateRecoveryKey(), c.generateRecoveryKey());
  });

  it("accepts the key typed in lowercase, without dashes, and with O, I or L instead of 0 and 1", async () => {
    const key = "0123-4567-89AB-CDEF-GH1J-KMNP-QR";
    const sloppy = "o123 4567 89ab cdef gh1j kmnp qr".replace("gh1j", "ghij");
    const a = await c.deriveRecoveryKeys(key);
    const b = await c.deriveRecoveryKeys(sloppy);
    assert.equal(a.recoveryLoginKey, b.recoveryLoginKey);
  });

  it("refuses keys that are too short, too long or contain invalid characters", () => {
    const key = c.generateRecoveryKey();
    assert.throws(() => c.parseRecoveryKey(key.slice(0, -1)));
    assert.throws(() => c.parseRecoveryKey(key + "A"));
    assert.throws(() => c.parseRecoveryKey(key.replace(/.$/, "U")));
  });

  it("always gives the same recovery login key for the same recovery key", async () => {
    const key = c.generateRecoveryKey();
    const a = await c.deriveRecoveryKeys(key);
    const b = await c.deriveRecoveryKeys(key);
    assert.equal(a.recoveryLoginKey, b.recoveryLoginKey);
    assert.equal(c.fromBase64(a.recoveryLoginKey).length, 32);
  });

  it("unlocks the same private key as the password, as an independent second copy", async () => {
    const { publicKey, privateKey } = await pairPromise;
    const recoveryKey = c.generateRecoveryKey();
    const byPassword = await c.sealPrivateKey(privateKey, await personalKey());
    const byRecovery = await c.sealPrivateKey(privateKey, (await c.deriveRecoveryKeys(recoveryKey)).wrappingKey);
    const fromPassword = await c.openPrivateKey(byPassword, await personalKey());
    const fromRecovery = await c.openPrivateKey(byRecovery, (await c.deriveRecoveryKeys(recoveryKey)).wrappingKey);
    assert.ok(await canDecrypt(publicKey, fromPassword));
    assert.ok(await canDecrypt(publicKey, fromRecovery));
  });

  it("a different recovery key can't unlock the backup copy", async () => {
    const { privateKey } = await pairPromise;
    const sealed = await c.sealPrivateKey(privateKey, (await c.deriveRecoveryKeys(c.generateRecoveryKey())).wrappingKey);
    const other = (await c.deriveRecoveryKeys(c.generateRecoveryKey())).wrappingKey;
    await assert.rejects(c.openPrivateKey(sealed, other));
  });
});

describe("Files, names and tags", () => {
  const original = new Uint8Array(1024 * 1024);
  for (let i = 0; i < original.length; i += 65536) original.set(c.randomBytes(65536), i);

  it("encrypts a file and decrypts it back to exactly the same bytes", async () => {
    const encrypted = await c.encryptFile(original);
    assert.equal(encrypted.ciphertext.length, original.length + 16, "AES-GCM adds a 16-byte authentication tag");
    assert.notDeepEqual(encrypted.ciphertext.slice(0, 32), original.slice(0, 32));
    const decrypted = await c.decryptFile(encrypted.ciphertext, encrypted.fileKey, encrypted.iv);
    assert.deepEqual(new Uint8Array(decrypted), original);
  });

  it("uses a new key for every upload, so the same file never looks the same twice", async () => {
    const a = await c.encryptFile(original);
    const b = await c.encryptFile(original);
    assert.notEqual(a.sha256, b.sha256);
  });

  it("produces the metadata in the format the server expects", async () => {
    const { publicKey } = await pairPromise;
    const encrypted = await c.encryptFile(original);
    assert.match(encrypted.sha256, /^[0-9a-f]{64}$/);
    assert.ok(encrypted.iv.length <= 64);
    assert.ok((await c.wrapSymmetricKey(encrypted.fileKey, publicKey)).length <= 4096);
  });

  it("detects a file altered on the server before decrypting it", async () => {
    const encrypted = await c.encryptFile(original);
    const altered = encrypted.ciphertext.slice();
    altered[1000] ^= 1;
    await assert.doesNotReject(c.checkIntegrity(encrypted.ciphertext, encrypted.sha256));
    await assert.rejects(c.checkIntegrity(altered, encrypted.sha256), /altered/);
  });

  it("refuses to decrypt an altered file even if the attacker also updated its hash", async () => {
    const encrypted = await c.encryptFile(original);
    const altered = encrypted.ciphertext.slice();
    altered[1000] ^= 1;
    await assert.doesNotReject(c.checkIntegrity(altered, await c.sha256Hex(altered)));
    await assert.rejects(c.decryptFile(altered, encrypted.fileKey, encrypted.iv));
  });

  it("wraps the file key with the owner's public key, and only their private key unwraps it", async () => {
    const { publicKey, privateKey } = await pairPromise;
    const stranger = await c.generateKeyPair();
    const encrypted = await c.encryptFile(original);
    const wrapped = await c.wrapSymmetricKey(encrypted.fileKey, publicKey);
    const fileKey = await c.unwrapSymmetricKey(wrapped, privateKey);
    assert.deepEqual(new Uint8Array(await c.decryptFile(encrypted.ciphertext, fileKey, encrypted.iv)), original);
    await assert.rejects(c.unwrapSymmetricKey(wrapped, stranger.privateKey));
  });

  it("encrypts the file name and tags with the file key", async () => {
    const { fileKey } = await c.encryptFile(original);
    const name = await c.encryptText("Esame Tecnologie Internet.pdf", fileKey);
    const tags = await c.encryptTags(["study", "exam"], fileKey);
    assert.ok(!name.includes("Esame"));
    assert.equal(await c.decryptText(name, fileKey), "Esame Tecnologie Internet.pdf");
    assert.deepEqual(await c.decryptTags(tags, fileKey), ["study", "exam"]);
    assert.deepEqual(await c.decryptTags(null, fileKey), []);
  });

  it("seals a folder name with the public key, readable only with the private key", async () => {
    const { publicKey, privateKey } = await pairPromise;
    const stranger = await c.generateKeyPair();
    const sealed = await c.sealText("Università", publicKey);
    assert.equal(await c.openText(sealed, privateKey), "Università");
    await assert.rejects(c.openText(sealed, stranger.privateKey));
    await assert.rejects(c.sealText("x".repeat(301), publicKey), /too long/);
  });
});

describe("Group keys", () => {
  async function person() {
    const pair = await c.generateKeyPair();
    return { ...pair, publicKeyText: await c.exportPublicKey(pair.publicKey) };
  }

  async function uploadToGroup(groupKey, text) {
    const encrypted = await c.encryptFile(new TextEncoder().encode(text));
    return { ...encrypted, encryptedKey: await c.wrapSymmetricKey(encrypted.fileKey, groupKey) };
  }

  async function readGroupFile(file, groupKey) {
    const fileKey = await c.unwrapSymmetricKey(file.encryptedKey, groupKey);
    return new TextDecoder().decode(await c.decryptFile(file.ciphertext, fileKey, file.iv));
  }

  it("creates a group: the owner can unlock the group key and read the group name", async () => {
    const owner = await person();
    const created = await c.createGroupKeys("Study group", owner.publicKey);
    const groupKey = await c.openGroupKey(created.encryptedGroupKey, owner.privateKey);
    assert.equal(await c.decryptText(created.encryptedName, groupKey), "Study group");
  });

  it("gives a member their own copy of the group key, which only they can unlock", async () => {
    const owner = await person();
    const gaia = await person();
    const stranger = await person();
    const { groupKey } = await c.createGroupKeys("Study group", owner.publicKey);
    const forGaia = await c.wrapGroupKeyForMember(groupKey, gaia.publicKeyText);
    const gaiaKey = await c.openGroupKey(forGaia, gaia.privateKey);
    const file = await uploadToGroup(groupKey, "notes for the exam");
    assert.equal(await readGroupFile(file, gaiaKey), "notes for the exam");
    await assert.rejects(c.openGroupKey(forGaia, stranger.privateKey));
  });

  it("rotates the key: remaining members get the new key, files and name stay readable", async () => {
    const owner = await person();
    const gaia = await person();
    const created = await c.createGroupKeys("Study group", owner.publicKey);
    const file = await uploadToGroup(created.groupKey, "notes for the exam");

    const { groupKey, body } = await c.rotateGroupKey({
      oldGroupKey: created.groupKey,
      name: "Study group",
      keyVersion: 1,
      members: [
        { userId: "u_owner", publicKey: owner.publicKeyText },
        { userId: "u_gaia", publicKey: gaia.publicKeyText },
      ],
      files: [{ id: "fi_1", encryptedKey: file.encryptedKey }],
    });

    assert.equal(body.keyVersion, 2);
    assert.deepEqual(body.memberKeys.map((m) => m.userId), ["u_owner", "u_gaia"]);
    const gaiaKey = await c.openGroupKey(body.memberKeys[1].encryptedGroupKey, gaia.privateKey);
    const rotatedFile = { ...file, encryptedKey: body.fileKeys[0].encryptedKey };
    assert.equal(await readGroupFile(rotatedFile, gaiaKey), "notes for the exam");
    assert.equal(await c.decryptText(body.encryptedName, groupKey), "Study group");
  });

  it("after a rotation, the old group key can't open the new file keys or the new name", async () => {
    const owner = await person();
    const created = await c.createGroupKeys("Study group", owner.publicKey);
    const file = await uploadToGroup(created.groupKey, "secret");
    const { body } = await c.rotateGroupKey({
      oldGroupKey: created.groupKey,
      name: "Study group",
      keyVersion: 1,
      members: [{ userId: "u_owner", publicKey: owner.publicKeyText }],
      files: [{ id: "fi_1", encryptedKey: file.encryptedKey }],
    });
    await assert.rejects(c.unwrapSymmetricKey(body.fileKeys[0].encryptedKey, created.groupKey));
    await assert.rejects(c.decryptText(body.encryptedName, created.groupKey));
  });

  it("a removed member never receives the new group key", async () => {
    const owner = await person();
    const removed = await person();
    const created = await c.createGroupKeys("Study group", owner.publicKey);
    const { body } = await c.rotateGroupKey({
      oldGroupKey: created.groupKey,
      name: "Study group",
      keyVersion: 1,
      members: [{ userId: "u_owner", publicKey: owner.publicKeyText }],
      files: [],
    });
    for (const memberKey of body.memberKeys) {
      await assert.rejects(c.openGroupKey(memberKey.encryptedGroupKey, removed.privateKey));
    }
  });

  it("saves a group file to the personal vault by re-wrapping only its key", async () => {
    const owner = await person();
    const gaia = await person();
    const { groupKey } = await c.createGroupKeys("Study group", owner.publicKey);
    const file = await uploadToGroup(groupKey, "notes for the exam");
    const personalKey = await c.keyForMyVault(file.encryptedKey, groupKey, gaia.publicKey);
    const fileKey = await c.unwrapSymmetricKey(personalKey, gaia.privateKey);
    const text = new TextDecoder().decode(await c.decryptFile(file.ciphertext, fileKey, file.iv));
    assert.equal(text, "notes for the exam");
  });
});

