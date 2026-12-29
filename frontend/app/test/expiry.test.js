/*
 * Tests for the expiry dates: counting the days that are left, and the label
 * and level shown for each date. Encrypting a date is covered too.
 */
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import * as c from "../src/crypto.js";
import { countByLevel, daysLeft, expiryStatus, reminderText } from "../src/expiry.js";
import { openFileWithKey } from "../src/vault.js";

const today = new Date(2026, 11, 27, 23, 30);

describe("Expiry dates", () => {
  it("counts whole days, whatever the time of day", () => {
    assert.equal(daysLeft("2026-12-27", today), 0);
    assert.equal(daysLeft("2026-12-28", today), 1);
    assert.equal(daysLeft("2026-12-26", new Date(2026, 11, 27, 0, 5)), -1);
  });

  it("counts correctly across the clock changes and leap years", () => {
    assert.equal(daysLeft("2027-03-29", new Date(2027, 2, 27, 12)), 2);
    assert.equal(daysLeft("2026-10-26", new Date(2026, 9, 24, 12)), 2);
    assert.equal(daysLeft("2028-03-01", new Date(2028, 1, 28)), 2);
  });

  it("a document is still valid on its expiry day, and expired the day after", () => {
    assert.deepEqual(expiryStatus("2026-12-27", today), { level: "soon", label: "Expires today" });
    assert.deepEqual(expiryStatus("2026-12-26", today), { level: "expired", label: "Expired yesterday" });
    assert.deepEqual(expiryStatus("2026-12-17", today), { level: "expired", label: "Expired 10 days ago" });
  });

  it("reminds from 30 days before", () => {
    assert.deepEqual(expiryStatus("2026-12-28", today), { level: "soon", label: "Expires tomorrow" });
    assert.deepEqual(expiryStatus("2027-01-26", today), { level: "soon", label: "Expires in 30 days" });
    assert.deepEqual(expiryStatus("2027-01-27", today), { level: "later", label: "Expires 27 Jan 2027" });
  });

  it("counts the expired and the close ones, not the later ones or the files without a readable date", () => {
    const files = ["2026-12-26", "2026-12-27", "2027-01-26", "2027-01-27", null].map((expiry) => ({ expiry }));
    assert.deepEqual(countByLevel(files, today), { expired: 1, soon: 2 });
    assert.deepEqual(countByLevel([], today), { expired: 0, soon: 0 });
  });

  it("writes the reminder shown after login", () => {
    assert.equal(reminderText({ expired: 0, soon: 0 }), "");
    assert.equal(reminderText({ expired: 0, soon: 1 }), "1 document expires soon.");
    assert.equal(reminderText({ expired: 0, soon: 2 }), "2 documents expire soon.");
    assert.equal(reminderText({ expired: 1, soon: 0 }), "1 document has expired.");
    assert.equal(reminderText({ expired: 2, soon: 1 }), "2 documents have expired, and 1 more expires soon.");
  });

  it("opens the encrypted date with the file, and ignores a value that isn't a date", async () => {
    const { publicKey, privateKey } = await c.generateKeyPair();
    const fileKey = await c.generateFileKey();
    const stored = async (text) => ({
      encryptedKey: await c.wrapSymmetricKey(fileKey, publicKey),
      encryptedName: await c.encryptText("passport.pdf", fileKey),
      encryptedTags: null,
      encryptedExpiry: text && (await c.encryptText(text, fileKey)),
    });
    assert.equal((await openFileWithKey(privateKey, await stored("2027-01-26"))).expiry, "2027-01-26");
    assert.equal((await openFileWithKey(privateKey, await stored("not a date"))).expiry, null);
    assert.equal((await openFileWithKey(privateKey, await stored("2027-02-31"))).expiry, null);
    assert.equal((await openFileWithKey(privateKey, await stored(null))).expiry, null);
  });
});
