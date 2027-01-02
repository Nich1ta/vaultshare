const express = require("express");
const cors = require("cors");
const pool = require("./db");
const requireAuth = require("./middleware/auth");
const { apiLimiter } = require("./middleware/rate-limit");
const securityHeaders = require("./middleware/security-headers");
const { SERVES_FRONTEND, SITE_URL, isBuilt, siteRouter } = require("./site");

for (const name of ["JWT_SECRET", "INVITE_SECRET"]) {
  if (!process.env[name]) {
    console.error(`${name} is missing. Add it to backend/.env`);
    process.exit(1);
  }
}

if (SERVES_FRONTEND && !isBuilt()) {
  console.error('The website is not built yet. Run "npm start" from the main project folder.');
  process.exit(1);
}

const app = express();
const PORT = process.env.PORT || 5678;

app.disable("x-powered-by");
app.use(securityHeaders);
app.use(cors({ origin: SITE_URL }));
app.use("/api", apiLimiter);
app.put("/api/groups/:id/keys", requireAuth, express.json({ limit: "3mb" }));
app.use(express.json());
app.use("/api/auth", require("./routes/auth"));
app.use("/api/folders", require("./routes/folders"));
app.use("/api/files", require("./routes/files"));
app.use("/api/groups", require("./routes/groups").router);
app.use("/api/invites", require("./routes/invites"));
app.use("/api/activity", require("./routes/activity"));

app.get("/api/health", async (req, res) => {
  try {
    await pool.query("SELECT 1");
    res.json({ status: "ok", database: "connected" });
  } catch (err) {
    console.error(err);
    res.status(500).json({ status: "error", database: "unreachable" });
  }
});

if (SERVES_FRONTEND) app.use(siteRouter());

app.use((req, res) => {
  res.status(404).json({ error: "Not found" });
});

app.use((err, req, res, next) => {
  if (err.type === "entity.parse.failed") {
    return res.status(400).json({ error: "Invalid JSON" });
  }
  if (err.type === "entity.too.large") {
    return res.status(413).json({ error: "Request too large" });
  }
  if (err.code === "LIMIT_FILE_SIZE") {
    return res.status(413).json({ error: "File too large" });
  }
  console.error(err);
  res.status(500).json({ error: "Server error" });
});

app.listen(PORT, (err) => {
  if (err) {
    console.error(
      err.code === "EADDRINUSE"
        ? `Port ${PORT} is already in use: is another VaultShare server still open?`
        : err,
    );
    process.exit(1);
  }
  console.log(
    SERVES_FRONTEND
      ? `VaultShare running on ${SITE_URL}`
      : `VaultShare API running on http://localhost:${PORT}`,
  );
});
