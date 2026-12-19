const express = require("express");
const pool = require("../db");
const requireAuth = require("../middleware/auth");
const { signInvite, verifyInvite } = require("../invite-signature");
const { logActivity } = require("../activity");

const router = express.Router();
router.use(requireAuth);

async function myEmail(userId, conn = pool) {
  const [users] = await conn.query("SELECT email FROM users WHERE id = ?", [userId]);
  return users[0] ? users[0].email : null;
}

router.get("/", async (req, res) => {
  try {
    const email = await myEmail(req.userId);
    const [rows] = await pool.query(
      `SELECT i.id, i.group_id AS groupId, i.email, i.role,
              u.name AS invitedByName, i.expires_at AS expiresAt, i.created_at AS createdAt
       FROM invites i
       LEFT JOIN users u ON u.id = i.invited_by
       WHERE i.email = ? AND i.used_at IS NULL AND i.expires_at > NOW()
         AND NOT EXISTS (
           SELECT 1 FROM group_members m WHERE m.group_id = i.group_id AND m.user_id = ?
         )
       ORDER BY i.created_at DESC`,
      [email, req.userId],
    );

    const seenGroups = new Set();
    const invites = [];
    for (const invite of rows) {
      if (seenGroups.has(invite.groupId)) continue;
      seenGroups.add(invite.groupId);
      invites.push({
        id: invite.id,
        groupId: invite.groupId,
        role: invite.role,
        invitedByName: invite.invitedByName,
        expiresAt: invite.expiresAt,
        createdAt: invite.createdAt,
        signature: signInvite(invite),
      });
    }
    res.json(invites);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: "Server error" });
  }
});

router.delete("/:id", async (req, res) => {
  try {
    const email = await myEmail(req.userId);
    const [result] = await pool.query(
      "DELETE FROM invites WHERE id = ? AND email = ? AND used_at IS NULL",
      [req.params.id, email],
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

router.post("/:id/accept", async (req, res) => {
  const { signature } = req.body;
  if (typeof signature !== "string" || signature.length === 0) {
    return res.status(400).json({ error: "Invalid invite" });
  }

  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();

    const [rows] = await conn.query(
      `SELECT id, group_id AS groupId, email, role, used_at AS usedAt,
              expires_at < NOW() AS expired
       FROM invites WHERE id = ? FOR UPDATE`,
      [req.params.id],
    );
    const invite = rows[0];

    if (!invite || !verifyInvite(invite, signature)) {
      await conn.rollback();
      return res.status(400).json({ error: "Invalid invite" });
    }
    if (invite.usedAt || invite.expired) {
      await conn.rollback();
      return res.status(410).json({ error: "Invite expired or already used" });
    }

    const [users] = await conn.query("SELECT email FROM users WHERE id = ?", [
      req.userId,
    ]);
    if (!users[0] || users[0].email !== invite.email) {
      await conn.rollback();
      return res
        .status(403)
        .json({ error: "This invite is for another account" });
    }

    const [existing] = await conn.query(
      "SELECT 1 FROM group_members WHERE group_id = ? AND user_id = ?",
      [invite.groupId, req.userId],
    );
    if (existing[0]) {
      await conn.rollback();
      return res.status(409).json({ error: "Already a member" });
    }

    await conn.query(
      `INSERT INTO group_members (group_id, user_id, role, status)
       VALUES (?, ?, ?, 'pending_key')`,
      [invite.groupId, req.userId, invite.role],
    );
    await conn.query("UPDATE invites SET used_at = NOW() WHERE id = ?", [
      invite.id,
    ]);
    await logActivity(
      invite.groupId,
      req.userId,
      "member_joined",
      { role: invite.role },
      conn,
    );
    await conn.commit();

    res.json({
      groupId: invite.groupId,
      role: invite.role,
      status: "pending_key",
    });
  } catch (err) {
    await conn.rollback().catch(() => {});
    console.error(err);
    res.status(500).json({ error: "Server error" });
  } finally {
    conn.release();
  }
});

module.exports = router;
