const express = require("express");
const cors = require("cors");
const pool = require("./db");
const requireAuth = require("./middleware/auth");
const { apiLimiter } = require("./middleware/rate-limit");

for (const name of ["JWT_SECRET", "INVITE_SECRET"]) {
  if (!process.env[name]) {
    console.error(`${name} is missing. Add it to backend/.env`);
    process.exit(1);
  }
}

const app = express();
const PORT = process.env.PORT || 5678;

app.disable("x-powered-by");
app.use(cors({ origin: process.env.FRONTEND_URL || "http://localhost:5173" }));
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

app.listen(PORT, () => {
  console.log(`VaultShare API running on http://localhost:${PORT}`);
});