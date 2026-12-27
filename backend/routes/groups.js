const express = require("express");
const crypto = require("crypto");
const pool = require("../db");
const requireAuth = require("../middleware/auth");
const { signInvite } = require("../invite-signature");
const { removeBlob } = require("../storage");
const { logActivity } = require("../activity");

const INVITE_ROLES = ["admin", "member", "read-only"];

const router = express.Router();
router.use(requireAuth);

function isString(value, max) {
  return typeof value === "string" && value.length > 0 && value.length <= max;
}

async function getMembership(groupId, userId) {
  const [rows] = await pool.query(
    "SELECT role, status FROM group_members WHERE group_id = ? AND user_id = ?",
    [groupId, userId],
  );
  return rows[0] || null;
}

function canManage(actor, target) {
  if (actor.status !== "active") return false; 
  if (target.role === "owner") return false; 
  if (actor.role === "owner") return true;
  if (actor.role === "admin")
    return target.role === "member" || target.role === "read-only";
  return false;
}

function sameSet(a, b) {
  if (a.length !== b.length) return false;
  const setA = new Set(a);
  return new Set(b).size === b.length && b.every((x) => setA.has(x));
}

router.post("/", async (req, res) => {
  const { encryptedName, encryptedGroupKey } = req.body;
  if (!isString(encryptedName, 2048) || !isString(encryptedGroupKey, 4096)) {
    return res
      .status(400)
      .json({ error: "Invalid encryptedName or encryptedGroupKey" });
  }

  const id = "g_" + crypto.randomBytes(6).toString("hex");
  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    await conn.query(
      "INSERT INTO `groups` (id, owner_id, encrypted_name) VALUES (?, ?, ?)",
      [id, req.userId, encryptedName],
    );

    await conn.query(
      `INSERT INTO group_members (group_id, user_id, role, status, encrypted_group_key)
       VALUES (?, ?, 'owner', 'active', ?)`,
      [id, req.userId, encryptedGroupKey],
    );
    await logActivity(id, req.userId, "group_created", null, conn);
    await conn.commit();

    res.status(201).json({
      id,
      encryptedName,
      keyVersion: 1,
      role: "owner",
      status: "active",
      encryptedGroupKey,
      createdAt: new Date().toISOString(),
    });
  } catch (err) {
    await conn.rollback().catch(() => {});
    console.error(err);
    res.status(500).json({ error: "Server error" });
  } finally {
    conn.release();
  }
});

router.get("/", async (req, res) => {
  try {
    const [rows] = await pool.query(
      `SELECT g.id, g.encrypted_name AS encryptedName, g.key_version AS keyVersion, g.needs_rotation AS needsRotation,
              m.role, m.status, m.encrypted_group_key AS encryptedGroupKey,
              g.created_at AS createdAt
       FROM \`groups\` g
       JOIN group_members m ON m.group_id = g.id
       WHERE m.user_id = ?
       ORDER BY g.created_at`,
      [req.userId],
    );
    res.json(rows);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: "Server error" });
  }
});

router.get("/:id", async (req, res) => {
  try {
    const me = await getMembership(req.params.id, req.userId);
    if (!me) return res.status(404).json({ error: "Group not found" });

    const [groupRows] = await pool.query(
      `SELECT id, owner_id AS ownerId, encrypted_name AS encryptedName,
              key_version AS keyVersion, needs_rotation AS needsRotation, created_at AS createdAt
       FROM \`groups\` WHERE id = ?`,
      [req.params.id],
    );
    const [members] = await pool.query(
      `SELECT u.id AS userId, u.name, u.public_key AS publicKey,
              m.role, m.status, m.joined_at AS joinedAt
       FROM group_members m
       JOIN users u ON u.id = m.user_id
       WHERE m.group_id = ?
       ORDER BY m.joined_at`,
      [req.params.id],
    );
    const [mine] = await pool.query(
      "SELECT encrypted_group_key AS encryptedGroupKey FROM group_members WHERE group_id = ? AND user_id = ?",
      [req.params.id, req.userId],
    );

    res.json({
      ...groupRows[0],
      myRole: me.role,
      myStatus: me.status,
      encryptedGroupKey: mine[0].encryptedGroupKey,
      members,
    });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: "Server error" });
  }
});

router.patch("/:id", async (req, res) => {
  const { encryptedName, keyVersion } = req.body || {};
  if (!isString(encryptedName, 2048) || !Number.isInteger(keyVersion)) {
    return res.status(400).json({ error: "Invalid encryptedName or keyVersion" });
  }

  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    const [members] = await conn.query(
      "SELECT role, status FROM group_members WHERE group_id = ? AND user_id = ?",
      [req.params.id, req.userId],
    );
    const me = members[0];
    if (!me) {
      await conn.rollback();
      return res.status(404).json({ error: "Group not found" });
    }
    if (me.status !== "active" || (me.role !== "owner" && me.role !== "admin")) {
      await conn.rollback();
      return res.status(403).json({ error: "Only the owner or an admin can rename the group" });
    }

    const [groups] = await conn.query(
      "SELECT key_version AS keyVersion, needs_rotation AS needsRotation FROM `groups` WHERE id = ? FOR UPDATE",
      [req.params.id],
    );
    if (groups[0].needsRotation) {
      await conn.rollback();
      return res.status(409).json({ error: "The group key must be rotated first" });
    }
    if (groups[0].keyVersion !== keyVersion) {
      await conn.rollback();
      return res.status(409).json({ error: "Outdated group key, reload the group" });
    }

    await conn.query("UPDATE `groups` SET encrypted_name = ? WHERE id = ?", [
      encryptedName,
      req.params.id,
    ]);
    await conn.commit();
    res.json({ id: req.params.id, encryptedName, keyVersion });
  } catch (err) {
    await conn.rollback().catch(() => {});
    console.error(err);
    res.status(500).json({ error: "Server error" });
  } finally {
    conn.release();
  }
});

router.delete("/:id", async (req, res) => {
  try {
    const me = await getMembership(req.params.id, req.userId);
    if (!me) return res.status(404).json({ error: "Group not found" });
    if (me.role !== "owner") {
      return res
        .status(403)
        .json({ error: "Only the owner can delete the group" });
    }
  } catch (err) {
    console.error(err);
    return res.status(500).json({ error: "Server error" });
  }

  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();

    const [files] = await conn.query(
      "SELECT id, owner_id AS ownerId, size FROM files WHERE group_id = ? FOR UPDATE",
      [req.params.id],
    );

    await conn.query("DELETE FROM `groups` WHERE id = ?", [req.params.id]);

    const freed = {};
    for (const f of files) {
      freed[f.ownerId] = (freed[f.ownerId] || 0) + Number(f.size);
    }
    for (const [ownerId, bytes] of Object.entries(freed)) {
      await conn.query(
        "UPDATE users SET storage_used = storage_used - ? WHERE id = ?",
        [bytes, ownerId],
      );
    }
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

router.post("/:id/invites", async (req, res) => {
  const { email, role } = req.body;
  if (!isString(email, 255) || !INVITE_ROLES.includes(role)) {
    return res.status(400).json({ error: "Invalid email or role" });
  }

  try {
    const me = await getMembership(req.params.id, req.userId);
    if (!me) return res.status(404).json({ error: "Group not found" });
    if (me.role !== "owner" && me.role !== "admin") {
      return res
        .status(403)
        .json({ error: "Only owners and admins can invite" });
    }
    if (me.status !== "active") {
      return res.status(403).json({ error: "You need the group key before inviting others" });
    }
    if (role === "admin" && me.role !== "owner") {
      return res.status(403).json({ error: "Only the owner can invite admins" });
    }

    const id = "inv_" + crypto.randomBytes(8).toString("hex");
    const normalizedEmail = email.trim().toLowerCase();

    await pool.query(
      `INSERT INTO invites (id, group_id, invited_by, email, role, expires_at)
       VALUES (?, ?, ?, ?, ?, NOW() + INTERVAL 7 DAY)`,
      [id, req.params.id, req.userId, normalizedEmail, role],
    );

    const signature = signInvite({
      id,
      groupId: req.params.id,
      email: normalizedEmail,
      role,
    });
    const frontend = process.env.FRONTEND_URL || "http://localhost:5173";

    res.status(201).json({
      id,
      link: `${frontend}/invite/${id}?sig=${signature}`,
      signature,
      expiresAt: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString(),
    });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: "Server error" });
  }
});

router.patch("/:id/members/:userId", async (req, res) => {
  const { role, encryptedGroupKey } = req.body;
  if (role === undefined && encryptedGroupKey === undefined) {
    return res.status(400).json({ error: "Nothing to update" });
  }
  if (role !== undefined && !INVITE_ROLES.includes(role)) {
    return res.status(400).json({ error: "Invalid role" });
  }
  if (encryptedGroupKey !== undefined && !isString(encryptedGroupKey, 4096)) {
    return res.status(400).json({ error: "Invalid encryptedGroupKey" });
  }

  const groupId = req.params.id;
  const userId = req.params.userId;

  try {
    const me = await getMembership(groupId, req.userId);
    if (!me) return res.status(404).json({ error: "Group not found" });
    if (
      (me.role !== "owner" && me.role !== "admin") ||
      me.status !== "active"
    ) {
      return res
        .status(403)
        .json({ error: "Only active owners and admins can manage members" });
    }

    const target = await getMembership(groupId, userId);
    if (!target) return res.status(404).json({ error: "Member not found" });

    if (role !== undefined) {
      if (!canManage(me, target)) {
        return res
          .status(403)
          .json({ error: "You can't change this member's role" });
      }
      if (role === "admin" && me.role !== "owner") {
        return res
          .status(403)
          .json({ error: "Only the owner can make admins" });
      }
    }
    if (encryptedGroupKey !== undefined && target.status !== "pending_key") {
      return res
        .status(409)
        .json({ error: "Member already has the group key" });
    }

    if (encryptedGroupKey !== undefined) {
      const [sent] = await pool.query(
        `UPDATE group_members SET encrypted_group_key = ?, status = 'active'
         WHERE group_id = ? AND user_id = ? AND status = 'pending_key'`,
        [encryptedGroupKey, groupId, userId],
      );
      if (sent.affectedRows === 0) {
        return res
          .status(409)
          .json({ error: "Member already has the group key" });
      }
      await logActivity(groupId, req.userId, "key_sent", {
        targetUserId: userId,
      });
    }
    if (role !== undefined) {
      await pool.query(
        "UPDATE group_members SET role = ? WHERE group_id = ? AND user_id = ?",
        [role, groupId, userId],
      );
      await logActivity(groupId, req.userId, "role_changed", {
        targetUserId: userId,
        role,
      });
    }

    const updated = await getMembership(groupId, userId);
    res.json({ userId, role: updated.role, status: updated.status });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: "Server error" });
  }
});

router.delete("/:id/members/:userId", async (req, res) => {
  const groupId = req.params.id;
  const userId = req.params.userId;

  try {
    const me = await getMembership(groupId, req.userId);
    if (!me) return res.status(404).json({ error: "Group not found" });

    const leaving = userId === req.userId;
    const target = leaving ? me : await getMembership(groupId, userId);
    if (!target) return res.status(404).json({ error: "Member not found" });

    if (leaving) {
      if (me.role === "owner") {
        return res
          .status(403)
          .json({ error: "The owner can't leave. Delete the group instead" });
      }
    } else if (!canManage(me, target)) {
      return res.status(403).json({ error: "You can't remove this member" });
    }

    await pool.query(
      "DELETE FROM group_members WHERE group_id = ? AND user_id = ?",
      [groupId, userId],
    );
    await pool.query(
      `DELETE v FROM favorites v JOIN files f ON f.id = v.file_id
       WHERE v.user_id = ? AND f.group_id = ?`,
      [userId, groupId],
    );

    if (target.status === "active") {
      await pool.query(
        "UPDATE `groups` SET needs_rotation = TRUE WHERE id = ?",
        [groupId],
      );
    }
    await logActivity(
      groupId,
      req.userId,
      leaving ? "member_left" : "member_removed",
      leaving ? null : { targetUserId: userId },
    );
    res.status(204).end();
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: "Server error" });
  }
});

router.put("/:id/keys", async (req, res) => {
  const { keyVersion, encryptedName, memberKeys, fileKeys } = req.body || {};
  if (
    !Number.isInteger(keyVersion) ||
    !isString(encryptedName, 2048) ||
    !Array.isArray(memberKeys) ||
    memberKeys.length > 1000 ||
    !Array.isArray(fileKeys) ||
    fileKeys.length > 10000 ||
    !memberKeys.every(
      (k) => k && isString(k.userId, 20) && isString(k.encryptedGroupKey, 4096),
    ) ||
    !fileKeys.every(
      (k) => k && isString(k.fileId, 20) && isString(k.encryptedKey, 4096),
    )
  ) {
    return res.status(400).json({ error: "Invalid rotation data" });
  }

  const groupId = req.params.id;
  try {
    const me = await getMembership(groupId, req.userId);
    if (!me) return res.status(404).json({ error: "Group not found" });
    if (
      (me.role !== "owner" && me.role !== "admin") ||
      me.status !== "active"
    ) {
      return res
        .status(403)
        .json({ error: "Only active owners and admins can rotate the key" });
    }
  } catch (err) {
    console.error(err);
    return res.status(500).json({ error: "Server error" });
  }

  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();

    const [groups] = await conn.query(
      "SELECT key_version AS keyVersion FROM `groups` WHERE id = ? FOR UPDATE",
      [groupId],
    );
    if (keyVersion !== groups[0].keyVersion + 1) {
      await conn.rollback();
      return res
        .status(409)
        .json({ error: "Key version mismatch, reload the group" });
    }

    const [members] = await conn.query(
      "SELECT user_id AS userId FROM group_members WHERE group_id = ? AND status = 'active' FOR UPDATE",
      [groupId],
    );
    const [files] = await conn.query(
      "SELECT id FROM files WHERE group_id = ? FOR UPDATE",
      [groupId],
    );

    if (
      !sameSet(
        members.map((m) => m.userId),
        memberKeys.map((k) => k.userId),
      ) ||
      !sameSet(
        files.map((f) => f.id),
        fileKeys.map((k) => k.fileId),
      )
    ) {
      await conn.rollback();
      return res.status(400).json({
        error: "Rotation must include every active member and every group file",
      });
    }

    for (const k of memberKeys) {
      await conn.query(
        "UPDATE group_members SET encrypted_group_key = ? WHERE group_id = ? AND user_id = ?",
        [k.encryptedGroupKey, groupId, k.userId],
      );
    }
    for (const k of fileKeys) {
      await conn.query(
        "UPDATE files SET encrypted_key = ? WHERE id = ? AND group_id = ?",
        [k.encryptedKey, k.fileId, groupId],
      );
    }
    await conn.query(
      "UPDATE `groups` SET key_version = ?, encrypted_name = ?, needs_rotation = FALSE WHERE id = ?",
      [keyVersion, encryptedName, groupId],
    );
    await logActivity(groupId, req.userId, "key_rotated", { keyVersion }, conn);
    await conn.commit();

    res.json({ keyVersion, needsRotation: false });
  } catch (err) {
    await conn.rollback().catch(() => {});
    console.error(err);
    res.status(500).json({ error: "Server error" });
  } finally {
    conn.release();
  }
});

router.get("/:id/activity", async (req, res) => {
  try {
    const me = await getMembership(req.params.id, req.userId);
    if (!me) return res.status(404).json({ error: "Group not found" });

    const [rows] = await pool.query(
      `SELECT a.id, a.action, a.details,
              a.actor_id AS actorId, u.name AS actorName,
              t.name AS targetName,
              a.created_at AS createdAt
       FROM activity a
       LEFT JOIN users u ON u.id = a.actor_id
       LEFT JOIN users t ON t.id = a.details->>'$.targetUserId'
       WHERE a.group_id = ?
       ORDER BY a.created_at DESC
       LIMIT 50`,
      [req.params.id],
    );
    res.json(rows);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: "Server error" });
  }
});

router.get("/:id/invites", async (req, res) => {
  try {
    const me = await getMembership(req.params.id, req.userId);
    if (!me) return res.status(404).json({ error: "Group not found" });
    if (me.role !== "owner" && me.role !== "admin") {
      return res
        .status(403)
        .json({ error: "Only owners and admins can see invites" });
    }

    const [rows] = await pool.query(
      `SELECT i.id, i.email, i.role, i.group_id AS groupId,
              u.name AS invitedByName, i.expires_at AS expiresAt, i.created_at AS createdAt
       FROM invites i
       LEFT JOIN users u ON u.id = i.invited_by
       WHERE i.group_id = ? AND i.used_at IS NULL AND i.expires_at > NOW()
       ORDER BY i.created_at DESC`,
      [req.params.id],
    );

    const frontend = process.env.FRONTEND_URL || "http://localhost:5173";
    res.json(
      rows.map(({ groupId, ...inv }) => ({
        ...inv,
        link: `${frontend}/invite/${inv.id}?sig=${signInvite({ ...inv, groupId })}`,
      })),
    );
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: "Server error" });
  }
});

router.delete("/:id/invites/:inviteId", async (req, res) => {
  try {
    const me = await getMembership(req.params.id, req.userId);
    if (!me) return res.status(404).json({ error: "Group not found" });
    if (me.role !== "owner" && me.role !== "admin") {
      return res
        .status(403)
        .json({ error: "Only owners and admins can cancel invites" });
    }

    const [result] = await pool.query(
      "DELETE FROM invites WHERE id = ? AND group_id = ? AND used_at IS NULL",
      [req.params.inviteId, req.params.id],
    );
    if (result.affectedRows === 0) {
      return res.status(404).json({ error: "Invite not found" });
    }
    res.status(204).end();
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: "Server error" });
  }
});

router.post("/:id/transfer", async (req, res) => {
  const { userId } = req.body || {};
  if (!isString(userId, 20)) {
    return res.status(400).json({ error: "Invalid userId" });
  }
  if (userId === req.userId) {
    return res
      .status(400)
      .json({ error: "You can't transfer the group to yourself" });
  }

  const groupId = req.params.id;
  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();

    const [rows] = await conn.query(
      `SELECT user_id AS userId, role, status FROM group_members
       WHERE group_id = ? AND user_id IN (?, ?) FOR UPDATE`,
      [groupId, req.userId, userId],
    );
    const me = rows.find((r) => r.userId === req.userId);
    const target = rows.find((r) => r.userId === userId);

    if (!me) {
      await conn.rollback();
      return res.status(404).json({ error: "Group not found" });
    }
    if (me.role !== "owner") {
      await conn.rollback();
      return res
        .status(403)
        .json({ error: "Only the owner can transfer the group" });
    }
    if (!target) {
      await conn.rollback();
      return res.status(404).json({ error: "Member not found" });
    }
    if (target.status !== "active") {
      await conn.rollback();
      return res
        .status(409)
        .json({ error: "The new owner must have the group key first" });
    }

    await conn.query(
      "UPDATE group_members SET role = 'owner' WHERE group_id = ? AND user_id = ?",
      [groupId, userId],
    );
    await conn.query(
      "UPDATE group_members SET role = 'admin' WHERE group_id = ? AND user_id = ?",
      [groupId, req.userId],
    );
    await conn.query("UPDATE `groups` SET owner_id = ? WHERE id = ?", [
      userId,
      groupId,
    ]);
    await logActivity(
      groupId,
      req.userId,
      "ownership_transferred",
      { targetUserId: userId },
      conn,
    );
    await conn.commit();

    res.json({ ownerId: userId, myRole: "admin" });
  } catch (err) {
    await conn.rollback().catch(() => {});
    console.error(err);
    res.status(500).json({ error: "Server error" });
  } finally {
    conn.release();
  }
});

module.exports = { router, getMembership };
