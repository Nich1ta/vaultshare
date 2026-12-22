const express = require("express");
const crypto = require("crypto");
const { promisify } = require("util");
const pool = require("../db");
const jwt = require("jsonwebtoken");
const requireAuth = require("../middleware/auth");
const { loginLimiter, registerLimiter } = require("../middleware/rate-limit");
const { removeBlob } = require("../storage");
const { logActivity } = require("../activity");
const { insertSecurityEvent, logSecurity, logFailedAttempt } = require("../security-log");

const router = express.Router();
const scrypt = promisify(crypto.scrypt);

async function hashLoginKey(loginKey) {
  const salt = crypto.randomBytes(16).toString("hex");
  const hash = (await scrypt(loginKey, salt, 64)).toString("hex");
  return `${salt}:${hash}`;
}

async function verifyLoginKey(loginKey, stored) {
  const [salt, hash] = stored.split(":");
  const candidate = await scrypt(loginKey, salt, 64);
  return crypto.timingSafeEqual(candidate, Buffer.from(hash, "hex"));
}

function isString(...values) {
  return values.every((v) => typeof v === "string" && v.length > 0);
}

const MAX_NAME_LENGTH = 100;

function cleanName(name) {
  if (typeof name !== "string") return null;
  const trimmed = name.trim();
  return trimmed.length > 0 && trimmed.length <= MAX_NAME_LENGTH ? trimmed : null;
}

const DUMMY_HASH =
  crypto.randomBytes(16).toString("hex") +
  ":" +
  crypto.randomBytes(64).toString("hex");

async function checkRecovery(conn, email, recoveryLoginKey, lock = false) {
  const [rows] = await conn.query(
    `SELECT id, recovery_key_hash, recovery_encrypted_private_key
     FROM users WHERE email = ?${lock ? " FOR UPDATE" : ""}`,
    [email],
  );
  const user = rows[0];
  const stored =
    user && user.recovery_key_hash ? user.recovery_key_hash : DUMMY_HASH;
  const valid = await verifyLoginKey(recoveryLoginKey, stored);
  return user && user.recovery_key_hash && valid ? user : null;
}
function signToken(userId, tokenVersion) {
  return jwt.sign({ sub: userId, tv: tokenVersion }, process.env.JWT_SECRET, {
    algorithm: "HS256",
    expiresIn: "2h",
  });
}
router.post("/register", registerLimiter, async (req, res) => {
  const {
    name,
    email,
    loginKey,
    publicKey,
    encryptedPrivateKey,
    keySalt,
    recoveryLoginKey,
    recoveryEncryptedPrivateKey,
  } = req.body;

  if (
    !isString(
      name,
      email,
      loginKey,
      publicKey,
      encryptedPrivateKey,
      keySalt,
      recoveryLoginKey,
      recoveryEncryptedPrivateKey,
    )
  ) {
    return res.status(400).json({ error: "Missing or invalid fields" });
  }
  const cleanedName = cleanName(name);
  if (!cleanedName) {
    return res.status(400).json({ error: `The name must be 1 to ${MAX_NAME_LENGTH} characters` });
  }
  const normalizedEmail = email.trim().toLowerCase();

  const id = "u_" + crypto.randomBytes(6).toString("hex");

  try {
    const loginKeyHash = await hashLoginKey(loginKey);
    const recoveryKeyHash = await hashLoginKey(recoveryLoginKey);

    await pool.query(
      `INSERT INTO users (id, name, email, login_key_hash, public_key, encrypted_private_key, key_salt,
                          recovery_key_hash, recovery_encrypted_private_key)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        id,
        cleanedName,
        normalizedEmail,
        loginKeyHash,
        publicKey,
        encryptedPrivateKey,
        keySalt,
        recoveryKeyHash,
        recoveryEncryptedPrivateKey,
      ],
    );
    await logSecurity(req, id, "account_created");

    res.status(201).json({
      id,
      name: cleanedName,
      email: normalizedEmail,
      createdAt: new Date().toISOString(),
    });
  } catch (err) {
    if (err.code === "ER_DUP_ENTRY") {
      return res.status(409).json({ error: "Email already registered" });
    }
    console.error(err);
    res.status(500).json({ error: "Server error" });
  }
});

router.post("/login", loginLimiter, async (req, res) => {
  const { email, loginKey } = req.body;

  if (!isString(email, loginKey)) {
    return res.status(400).json({ error: "Missing or invalid fields" });
  }
  const normalizedEmail = email.trim().toLowerCase();

  try {
    const [rows] = await pool.query(
      `SELECT id, name, email, login_key_hash, public_key, encrypted_private_key, key_salt, token_version
       FROM users WHERE email = ?`,
      [normalizedEmail],
    );
    const user = rows[0];

    const valid = await verifyLoginKey(
      loginKey,
      user ? user.login_key_hash : DUMMY_HASH,
    );

    if (!user || !valid) {
      res.status(401).json({ error: "Invalid email or password" });
      return logFailedAttempt(req, normalizedEmail, "login_failed");
    }

    const token = signToken(user.id, user.token_version);
    await logSecurity(req, user.id, "login");

    res.json({
      token,
      user: { id: user.id, name: user.name, email: user.email },
      keySalt: user.key_salt,
      publicKey: user.public_key,
      encryptedPrivateKey: user.encrypted_private_key,
    });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: "Server error" });
  }
});

router.post("/recover/start", loginLimiter, async (req, res) => {
  const { email, recoveryLoginKey } = req.body || {};
  if (!isString(email, recoveryLoginKey)) {
    return res.status(400).json({ error: "Missing or invalid fields" });
  }
  const normalizedEmail = email.trim().toLowerCase();

  try {
    const user = await checkRecovery(pool, normalizedEmail, recoveryLoginKey);
    if (!user) {
      res.status(401).json({ error: "Invalid email or recovery key" });
      return logFailedAttempt(req, normalizedEmail, "recovery_failed");
    }
    res.json({
      recoveryEncryptedPrivateKey: user.recovery_encrypted_private_key,
    });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: "Server error" });
  }
});

router.post("/recover/finish", loginLimiter, async (req, res) => {
  const {
    email,
    recoveryLoginKey,
    newLoginKey,
    newKeySalt,
    newEncryptedPrivateKey,
    newRecoveryLoginKey,
    newRecoveryEncryptedPrivateKey,
  } = req.body || {};
  if (
    !isString(
      email,
      recoveryLoginKey,
      newLoginKey,
      newKeySalt,
      newEncryptedPrivateKey,
      newRecoveryLoginKey,
      newRecoveryEncryptedPrivateKey,
    )
  ) {
    return res.status(400).json({ error: "Missing or invalid fields" });
  }

  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();

    const normalizedEmail = email.trim().toLowerCase();
    const user = await checkRecovery(conn, normalizedEmail, recoveryLoginKey, true);
    if (!user) {
      await conn.rollback();
      res.status(401).json({ error: "Invalid email or recovery key" });
      return logFailedAttempt(req, normalizedEmail, "recovery_failed");
    }

    await conn.query(
      `UPDATE users SET login_key_hash = ?, key_salt = ?, encrypted_private_key = ?,
                        recovery_key_hash = ?, recovery_encrypted_private_key = ?,
                        token_version = token_version + 1
       WHERE id = ?`,
      [
        await hashLoginKey(newLoginKey),
        newKeySalt,
        newEncryptedPrivateKey,
        await hashLoginKey(newRecoveryLoginKey),
        newRecoveryEncryptedPrivateKey,
        user.id,
      ],
    );
    await insertSecurityEvent(req, user.id, "password_reset", conn);
    await conn.commit();
    res.status(204).end();
  } catch (err) {
    await conn.rollback().catch(() => {});
    console.error(err);
    res.status(500).json({ error: "Server error" });
  } finally {
    conn.release();
  }
});


router.post("/password", requireAuth, loginLimiter, async (req, res) => {
  const { currentLoginKey, newLoginKey, newKeySalt, newEncryptedPrivateKey } = req.body || {};
  if (!isString(currentLoginKey, newLoginKey, newKeySalt, newEncryptedPrivateKey)) {
    return res.status(400).json({ error: "Missing or invalid fields" });
  }

  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    const [rows] = await conn.query(
      "SELECT login_key_hash, token_version FROM users WHERE id = ? FOR UPDATE",
      [req.userId],
    );
    
    if (!(await verifyLoginKey(currentLoginKey, rows[0].login_key_hash))) {
      await conn.rollback();
      return res.status(401).json({ error: "Wrong current password" });
    }

    await conn.query(
      `UPDATE users SET login_key_hash = ?, key_salt = ?, encrypted_private_key = ?,
                        token_version = token_version + 1
       WHERE id = ?`,
      [await hashLoginKey(newLoginKey), newKeySalt, newEncryptedPrivateKey, req.userId],
    );
    await insertSecurityEvent(req, req.userId, "password_changed", conn);
    await conn.commit();

    
    res.json({ token: signToken(req.userId, rows[0].token_version + 1) });
  } catch (err) {
    await conn.rollback().catch(() => {});
    console.error(err);
    res.status(500).json({ error: "Server error" });
  } finally {
    conn.release();
  }
});


router.post("/logout-all", requireAuth, async (req, res) => {
  try {
    await pool.query(
      "UPDATE users SET token_version = token_version + 1 WHERE id = ?",
      [req.userId],
    );
    await logSecurity(req, req.userId, "logout_all");
    res.status(204).end();
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: "Server error" });
  }
});

router.get("/me", requireAuth, async (req, res) => {
  try {
    const [rows] = await pool.query(
      `SELECT id, name, email,
          storage_used  AS storageUsed,
          storage_limit AS storageLimit,
          created_at    AS createdAt,
          (SELECT COALESCE(SUM(size), 0) FROM files
            WHERE owner_id = users.id AND group_id IS NOT NULL) AS groupStorageUsed
   FROM users WHERE id = ?`,
      [req.userId],
    );
    if (!rows[0]) return res.status(404).json({ error: "User not found" });
    res.json({ ...rows[0], groupStorageUsed: Number(rows[0].groupStorageUsed) });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: "Server error" });
  }
});

router.patch("/me", requireAuth, async (req, res) => {
  const name = cleanName(req.body?.name);
  if (!name) {
    return res.status(400).json({ error: `The name must be 1 to ${MAX_NAME_LENGTH} characters` });
  }
  try {
    await pool.query("UPDATE users SET name = ? WHERE id = ?", [name, req.userId]);
    res.json({ name });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: "Server error" });
  }
});

router.delete("/me", requireAuth, loginLimiter, async (req, res) => {
  const { loginKey } = req.body || {};
  if (!isString(loginKey)) {
    return res.status(400).json({ error: "Missing or invalid fields" });
  }

  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();

    
    const [users] = await conn.query(
      "SELECT login_key_hash FROM users WHERE id = ? FOR UPDATE",
      [req.userId],
    );
    if (!(await verifyLoginKey(loginKey, users[0].login_key_hash))) {
      await conn.rollback();
      return res.status(401).json({ error: "Wrong password" });
    }

    
    const [owned] = await conn.query(
      "SELECT group_id AS groupId FROM group_members WHERE user_id = ? AND role = 'owner'",
      [req.userId],
    );
    if (owned.length > 0) {
      await conn.rollback();
      return res.status(409).json({
        error: "Transfer or delete the groups you own first",
        groupIds: owned.map((g) => g.groupId),
      });
    }

    
    const [memberships] = await conn.query(
      "SELECT group_id AS groupId, status FROM group_members WHERE user_id = ?",
      [req.userId],
    );
    for (const m of memberships) {
      if (m.status === "active") {
        await conn.query("UPDATE `groups` SET needs_rotation = TRUE WHERE id = ?", [m.groupId]);
      }
      await logActivity(m.groupId, req.userId, "member_left", null, conn);
    }

   
    const [files] = await conn.query("SELECT id FROM files WHERE owner_id = ?", [req.userId]);

   
    await conn.query("DELETE FROM users WHERE id = ?", [req.userId]);
    await conn.commit();

    for (const f of files) await removeBlob(f.id);
    res.status(204).end();
  } catch (err) {
    await conn.rollback().catch(() => {});
    console.error(err);
    res.status(500).json({ error: "Server error" });
  } finally {
    conn.release();
  }
});

module.exports = router;
