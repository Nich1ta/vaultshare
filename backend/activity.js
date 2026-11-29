const crypto = require("crypto");
const pool = require("./db");

async function logActivity(
  groupId,
  actorId,
  action,
  details = null,
  conn = pool,
) {
  const id = "act_" + crypto.randomBytes(6).toString("hex");
  await conn.query(
    "INSERT INTO activity (id, group_id, actor_id, action, details) VALUES (?, ?, ?, ?, ?)",
    [id, groupId, actorId, action, details ? JSON.stringify(details) : null],
  );
}

module.exports = { logActivity };
