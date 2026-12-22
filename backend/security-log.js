/*
 * Account security log: logins, failed attempts, password changes and so on.
 * Only the user can read their own log. Each event keeps the time and a short
 * device label ("Chrome on macOS"), never the IP address or the full browser
 * string, and events older than 90 days are deleted.
 *
 * Writing to the log never blocks a login: outside a transaction, errors are
 * only printed. Failed attempts are recorded after the answer was sent, so
 * the response time doesn't reveal whether an email has an account.
 */
const crypto = require("crypto");
const pool = require("./db");

const RETENTION_DAYS = 90;

const BROWSERS = [
  [/Edg(e|A|iOS)?\//, "Edge"],
  [/OPR\//, "Opera"],
  [/Firefox\/|FxiOS\//, "Firefox"],
  [/Chrome\/|CriOS\//, "Chrome"],
  [/Safari\//, "Safari"],
];

const SYSTEMS = [
  [/iPhone|iPad/, "iOS"],
  [/Android/, "Android"],
  [/Windows/, "Windows"],
  [/Mac OS X|Macintosh/, "macOS"],
  [/Linux/, "Linux"],
];

function deviceLabel(req) {
  const userAgent = req.headers["user-agent"] || "";
  const find = (rules) => rules.find(([pattern]) => pattern.test(userAgent))?.[1];
  const browser = find(BROWSERS);
  const system = find(SYSTEMS);
  if (browser && system) return `${browser} on ${system}`;
  return browser || system || null;
}

function newId() {
  return "sec_" + crypto.randomBytes(6).toString("hex");
}

async function insertSecurityEvent(req, userId, action, conn) {
  await conn.query(
    "INSERT INTO security_events (id, user_id, action, device) VALUES (?, ?, ?, ?)",
    [newId(), userId, action, deviceLabel(req)],
  );
}

async function logSecurity(req, userId, action) {
  try {
    await insertSecurityEvent(req, userId, action, pool);
    await pool.query(
      "DELETE FROM security_events WHERE user_id = ? AND created_at < NOW() - INTERVAL ? DAY",
      [userId, RETENTION_DAYS],
    );
  } catch (err) {
    console.error(err);
  }
}

async function logFailedAttempt(req, email, action) {
  try {
    await pool.query(
      `INSERT INTO security_events (id, user_id, action, device)
       SELECT ?, id, ?, ? FROM users WHERE email = ?`,
      [newId(), action, deviceLabel(req), email],
    );
  } catch (err) {
    console.error(err);
  }
}

module.exports = { insertSecurityEvent, logSecurity, logFailedAttempt };
