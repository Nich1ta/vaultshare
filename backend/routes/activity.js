/*
 * The Activity page: the latest events of all the user's groups in one list,
 * and the user's own account security log.
 */
const express = require("express");
const pool = require("../db");
const requireAuth = require("../middleware/auth");

const router = express.Router();
router.use(requireAuth);

router.get("/groups", async (req, res) => {
  try {
    const [rows] = await pool.query(
      `SELECT a.id, a.group_id AS groupId, a.action, a.details,
              a.actor_id AS actorId, u.name AS actorName,
              t.name AS targetName,
              a.created_at AS createdAt
       FROM activity a
       JOIN group_members m ON m.group_id = a.group_id AND m.user_id = ?
       LEFT JOIN users u ON u.id = a.actor_id
       LEFT JOIN users t ON t.id = a.details->>'$.targetUserId'
       ORDER BY a.created_at DESC
       LIMIT 100`,
      [req.userId],
    );
    res.json(rows);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: "Server error" });
  }
});

router.get("/security", async (req, res) => {
  try {
    const [rows] = await pool.query(
      `SELECT id, action, device, created_at AS createdAt
       FROM security_events
       WHERE user_id = ?
       ORDER BY created_at DESC
       LIMIT 100`,
      [req.userId],
    );
    res.json(rows);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: "Server error" });
  }
});

module.exports = router;
