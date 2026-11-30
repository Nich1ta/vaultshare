const jwt = require("jsonwebtoken");
const pool = require("../db");

async function requireAuth(req, res, next) {
  const header = req.headers.authorization || "";
  const [scheme, token] = header.split(" ");
  if (scheme !== "Bearer" || !token) {
    return res.status(401).json({ error: "Missing token" });
  }

  let payload;
  try {
    payload = jwt.verify(token, process.env.JWT_SECRET, { algorithms: ["HS256"] });
  } catch {
    return res.status(401).json({ error: "Invalid or expired token" });
  }

  try {
    const [rows] = await pool.query(
      "SELECT token_version AS tokenVersion FROM users WHERE id = ?",
      [payload.sub],
    );
    if (!rows[0] || rows[0].tokenVersion !== payload.tv) {
      return res.status(401).json({ error: "Invalid or expired token" });
    }
    req.userId = payload.sub;
    next();
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: "Server error" });
  }
}

module.exports = requireAuth;