const express = require("express");
const crypto = require("crypto");
const fs = require("fs");
const multer = require("multer");
const pool = require("../db");
const requireAuth = require("../middleware/auth");
const { UPLOAD_DIR, blobPath, removeBlob, hashFile } = require("../storage");
const { getMembership } = require("./groups");
const { logActivity } = require("../activity");


const router = express.Router();
router.use(requireAuth);

const upload = multer({
  dest: UPLOAD_DIR,
  limits: { fileSize: 100 * 1024 * 1024 },
});

function isString(value, max) {
  return typeof value === "string" && value.length > 0 && value.length <= max;
}

const FILE_COLUMNS = `f.id, f.folder_id AS folderId, f.group_id AS groupId,
  f.owner_id AS ownerId, f.encrypted_name AS encryptedName,
  f.encrypted_tags AS encryptedTags, f.encrypted_expiry AS encryptedExpiry,
  f.mime_type AS mimeType,
  f.size, f.iv, f.encrypted_key AS encryptedKey, f.sha256, f.created_at AS createdAt,
  v.file_id IS NOT NULL AS favorite`;

const MY_FAVORITE = "LEFT JOIN favorites v ON v.file_id = f.id AND v.user_id = ?";

function toFile({ myGroupRole, ...row }) {
  return { ...row, favorite: Boolean(row.favorite) };
}

async function findAccessibleFile(fileId, userId, conn = pool) {
  const [rows] = await conn.query(
    `SELECT ${FILE_COLUMNS}, m.role AS myGroupRole
     FROM files f
     ${MY_FAVORITE}
     LEFT JOIN group_members m
       ON m.group_id = f.group_id AND m.user_id = ? AND m.status = 'active'
     WHERE f.id = ?
       AND ((f.group_id IS NULL AND f.owner_id = ?) OR m.user_id IS NOT NULL)`,
    [userId, userId, fileId, userId],
  );
  return rows[0] || null;
}

function canModify(file, userId) {
  return (
    file.groupId === null ||
    file.ownerId === userId ||
    file.myGroupRole === "owner" ||
    file.myGroupRole === "admin"
  );
}

router.post("/", upload.single("file"), async (req, res) => {
  if (!req.file) return res.status(400).json({ error: "Missing file" });
  const tempPath = req.file.path;

  const fail = async (status, error) => {
    await fs.promises.unlink(tempPath).catch(() => {});
    return res.status(status).json({ error });
  };

  let meta;
  try {
    meta = JSON.parse(req.body.metadata);
  } catch {
    return fail(400, "Invalid metadata");
  }
  if (!meta || typeof meta !== "object") return fail(400, "Invalid metadata");

  const {
    encryptedName,
    encryptedTags = null,
    encryptedExpiry = null,
    folderId = null,
    groupId = null,
    keyVersion = null,
    mimeType,
    iv,
    encryptedKey,
    sha256,
  } = meta;
  if (
    !isString(encryptedName, 2048) ||
    !isString(mimeType, 100) ||
    !isString(iv, 64) ||
    !isString(encryptedKey, 4096) ||
    !/^[0-9a-f]{64}$/.test(sha256) ||
    (encryptedTags !== null && !isString(encryptedTags, 4096)) ||
    (encryptedExpiry !== null && !isString(encryptedExpiry, 255)) ||
    (folderId !== null && typeof folderId !== "string") ||
    (groupId !== null && typeof groupId !== "string") ||
    (groupId !== null && !Number.isInteger(keyVersion))
  ) {
    return fail(400, "Invalid metadata");
  }
  if (folderId && groupId) {
    return fail(
      400,
      "A file can't be in a folder and a group at the same time",
    );
  }

  try {
    if (groupId) {
      const me = await getMembership(groupId, req.userId);
      if (!me) return fail(404, "Group not found");
      if (me.status !== "active" || me.role === "read-only") {
        return fail(403, "You can't upload to this group");
      }
    }

        const actual = await hashFile(tempPath);
    if (actual !== sha256) return fail(400, "Hash mismatch");
  } catch (err) {
    console.error(err);
    return fail(500, "Server error");
  }

  const id = "fi_" + crypto.randomBytes(6).toString("hex");
  const size = req.file.size;
  const conn = await pool.getConnection();

  try {
    await conn.beginTransaction();

    if (folderId) {
      const [folder] = await conn.query(
        "SELECT id FROM folders WHERE id = ? AND owner_id = ?",
        [folderId, req.userId],
      );
      if (!folder[0]) {
        await conn.rollback();
        return fail(404, "Folder not found");
      }
    }
    if (groupId) {
      const [groupRows] = await conn.query(
        "SELECT key_version AS keyVersion, needs_rotation AS needsRotation FROM `groups` WHERE id = ? FOR SHARE",
        [groupId],
      );
      if (groupRows[0].needsRotation) {
        await conn.rollback();
        return fail(409, "The group key must be rotated before new uploads");
      }
      if (groupRows[0].keyVersion !== keyVersion) {
        await conn.rollback();
        return fail(409, "Outdated group key, reload the group");
      }
    }

    const [quota] = await conn.query(
      `UPDATE users SET storage_used = storage_used + ?
       WHERE id = ? AND storage_used + ? <= storage_limit`,
      [size, req.userId, size],
    );
    if (quota.affectedRows === 0) {
      await conn.rollback();
      return fail(403, "Storage limit exceeded");
    }

    await conn.query(
      `INSERT INTO files (id, owner_id, folder_id, group_id, encrypted_name, encrypted_tags, encrypted_expiry, mime_type, size, iv, encrypted_key, sha256)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        id,
        req.userId,
        folderId,
        groupId,
        encryptedName,
        encryptedTags,
        encryptedExpiry,
        mimeType,
        size,
        iv,
        encryptedKey,
        sha256,
      ],
    );

    if (groupId) {
      await logActivity(
        groupId,
        req.userId,
        "file_uploaded",
        { fileId: id },
        conn,
      );
    }

    await fs.promises.rename(tempPath, blobPath(id));
    await conn.commit();

    res.status(201).json({
      id,
      folderId,
      groupId,
      ownerId: req.userId,
      encryptedName,
      encryptedTags,
      encryptedExpiry,
      mimeType,
      size,
      iv,
      encryptedKey,
      sha256,
      favorite: false,
      createdAt: new Date().toISOString(),
    });
  } catch (err) {
    await conn.rollback().catch(() => {});
    console.error(err);
    return fail(500, "Server error");
  } finally {
    conn.release();
  }
});

router.get("/", async (req, res) => {
  const folderId = req.query.folderId || null;
  const groupId = req.query.groupId || null;
  if (
    (folderId !== null && typeof folderId !== "string") ||
    (groupId !== null && typeof groupId !== "string") ||
    (folderId && groupId)
  ) {
    return res.status(400).json({ error: "Invalid folderId or groupId" });
  }

  try {
    if (groupId) {
      const me = await getMembership(groupId, req.userId);
      if (!me) return res.status(404).json({ error: "Group not found" });
      if (me.status !== "active") {
        return res
          .status(403)
          .json({ error: "You don't have the group key yet" });
      }
      const [rows] = await pool.query(
        `SELECT ${FILE_COLUMNS} FROM files f ${MY_FAVORITE}
         WHERE f.group_id = ? ORDER BY f.created_at`,
        [req.userId, groupId],
      );
      return res.json(rows.map(toFile));
    }

    if (folderId) {
      const [folder] = await pool.query(
        "SELECT id FROM folders WHERE id = ? AND owner_id = ?",
        [folderId, req.userId],
      );
      if (!folder[0])
        return res.status(404).json({ error: "Folder not found" });
    }
    const [rows] = await pool.query(
      `SELECT ${FILE_COLUMNS} FROM files f ${MY_FAVORITE}
       WHERE f.owner_id = ? AND f.group_id IS NULL AND f.folder_id <=> ?
       ORDER BY f.created_at`,
      [req.userId, req.userId, folderId],
    );
    res.json(rows.map(toFile));
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: "Server error" });
  }
});

router.get("/favorites", async (req, res) => {
  try {
    const [rows] = await pool.query(
      `SELECT ${FILE_COLUMNS}
       FROM favorites v
       JOIN files f ON f.id = v.file_id
       LEFT JOIN group_members m
         ON m.group_id = f.group_id AND m.user_id = v.user_id AND m.status = 'active'
       WHERE v.user_id = ?
         AND ((f.group_id IS NULL AND f.owner_id = v.user_id) OR m.user_id IS NOT NULL)
       ORDER BY v.created_at DESC`,
      [req.userId],
    );
    res.json(rows.map(toFile));
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: "Server error" });
  }
});

router.get("/expiring", async (req, res) => {
  try {
    const [rows] = await pool.query(
      `SELECT ${FILE_COLUMNS}
       FROM files f
       ${MY_FAVORITE}
       LEFT JOIN group_members m
         ON m.group_id = f.group_id AND m.user_id = ? AND m.status = 'active'
       WHERE f.encrypted_expiry IS NOT NULL
         AND ((f.group_id IS NULL AND f.owner_id = ?) OR m.user_id IS NOT NULL)
       ORDER BY f.created_at`,
      [req.userId, req.userId, req.userId],
    );
    res.json(rows.map(toFile));
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: "Server error" });
  }
});

router.get("/:id", async (req, res) => {
  try {
    const found = await findAccessibleFile(req.params.id, req.userId);
    if (!found) return res.status(404).json({ error: "File not found" });
    res.json(toFile(found));
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: "Server error" });
  }
});

router.get("/:id/content", async (req, res) => {
  try {
    const file = await findAccessibleFile(req.params.id, req.userId);
    if (!file) return res.status(404).json({ error: "File not found" });

    res.set("Content-Type", "application/octet-stream");
    res.set("X-Content-Type-Options", "nosniff");
    res.sendFile(blobPath(file.id));
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: "Server error" });
  }
});

router.patch("/:id", async (req, res) => {
  const body = req.body || {};
  const changes = [];
  const values = [];

  if ("encryptedName" in body) {
    if (!isString(body.encryptedName, 2048)) {
      return res.status(400).json({ error: "Invalid encryptedName" });
    }
    changes.push("encrypted_name = ?");
    values.push(body.encryptedName);
  }
  if ("encryptedTags" in body) {
    if (body.encryptedTags !== null && !isString(body.encryptedTags, 4096)) {
      return res.status(400).json({ error: "Invalid encryptedTags" });
    }
    changes.push("encrypted_tags = ?");
    values.push(body.encryptedTags);
  }
  if ("encryptedExpiry" in body) {
    if (body.encryptedExpiry !== null && !isString(body.encryptedExpiry, 255)) {
      return res.status(400).json({ error: "Invalid encryptedExpiry" });
    }
    changes.push("encrypted_expiry = ?");
    values.push(body.encryptedExpiry);
  }
  const moving = "folderId" in body;
  if (moving) {
    if (body.folderId !== null && typeof body.folderId !== "string") {
      return res.status(400).json({ error: "Invalid folderId" });
    }
    changes.push("folder_id = ?");
    values.push(body.folderId);
  }
  if (changes.length === 0) {
    return res.status(400).json({ error: "Nothing to update" });
  }

  try {
    const file = await findAccessibleFile(req.params.id, req.userId);
    if (!file) return res.status(404).json({ error: "File not found" });
    if (!canModify(file, req.userId)) {
      return res.status(403).json({ error: "You can't change this file" });
    }

    if (moving) {
      if (file.groupId !== null) {
        return res
          .status(400)
          .json({ error: "Group files can't be moved into folders" });
      }
      if (body.folderId) {
        const [folder] = await pool.query(
          "SELECT id FROM folders WHERE id = ? AND owner_id = ?",
          [body.folderId, req.userId],
        );
        if (!folder[0])
          return res.status(404).json({ error: "Folder not found" });
      }
    }

    await pool.query(`UPDATE files SET ${changes.join(", ")} WHERE id = ?`, [
      ...values,
      file.id,
    ]);

    res.json(toFile(await findAccessibleFile(file.id, req.userId)));
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: "Server error" });
  }
});

router.put("/:id/favorite", async (req, res) => {
  try {
    const file = await findAccessibleFile(req.params.id, req.userId);
    if (!file) return res.status(404).json({ error: "File not found" });

    await pool.query(
      `INSERT INTO favorites (user_id, file_id) VALUES (?, ?)
       ON DUPLICATE KEY UPDATE file_id = file_id`,
      [req.userId, file.id],
    );
    res.status(204).end();
  } catch (err) {
    if (err.code === "ER_NO_REFERENCED_ROW_2") {
      return res.status(404).json({ error: "File not found" });
    }
    console.error(err);
    res.status(500).json({ error: "Server error" });
  }
});

router.delete("/:id/favorite", async (req, res) => {
  try {
    const file = await findAccessibleFile(req.params.id, req.userId);
    if (!file) return res.status(404).json({ error: "File not found" });

    await pool.query(
      "DELETE FROM favorites WHERE user_id = ? AND file_id = ?",
      [req.userId, file.id],
    );
    res.status(204).end();
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: "Server error" });
  }
});

router.delete("/:id", async (req, res) => {
  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();

    const file = await findAccessibleFile(req.params.id, req.userId, conn);
    if (!file) {
      await conn.rollback();
      return res.status(404).json({ error: "File not found" });
    }

    if (!canModify(file, req.userId)) {
      await conn.rollback();
      return res.status(403).json({ error: "You can't delete this file" });
    }

    const [deleted] = await conn.query("DELETE FROM files WHERE id = ?", [
      file.id,
    ]);
    if (deleted.affectedRows === 0) {
      await conn.rollback();
      return res.status(404).json({ error: "File not found" });
    }

    await conn.query(
      "UPDATE users SET storage_used = storage_used - ? WHERE id = ?",
      [file.size, file.ownerId],
    );
    if (file.groupId) {
      await logActivity(
        file.groupId,
        req.userId,
        "file_deleted",
        { fileId: file.id },
        conn,
      );
    }
    await conn.commit();

    await removeBlob(file.id);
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
