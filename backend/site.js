/*
 * The VaultShare website, served by Express in the production setup.
 * With the --with-frontend option (npm start) the server also sends the built
 * React app, so the website and the API share one address. Without it
 * (npm run dev) the server only answers /api, and Vite serves the website.
 * Pages like /vault or /groups/... exist only inside the React app: a refresh
 * asks the server for them, and the answer is always index.html.
 * SITE_URL is the address users open: invite links and CORS are based on it.
 */
const fs = require("fs");
const path = require("path");
const express = require("express");

const DIST_DIR = process.env.FRONTEND_DIST || path.join(__dirname, "..", "frontend", "app", "dist");
const ASSETS_DIR = path.join(DIST_DIR, "assets");
const SERVES_FRONTEND = process.argv.includes("--with-frontend");
const SITE_URL = SERVES_FRONTEND
  ? process.env.PUBLIC_URL || `http://localhost:${process.env.PORT || 5678}`
  : process.env.FRONTEND_URL || "http://localhost:5173";

function isBuilt() {
  return fs.existsSync(path.join(DIST_DIR, "index.html"));
}

function siteRouter() {
  const router = express.Router();
  router.use("/assets", express.static(ASSETS_DIR, { index: false, immutable: true, maxAge: "1y" }));
  router.use(express.static(DIST_DIR, { index: false }));
  router.get("/{*page}", (req, res, next) => {
    if (/^\/(api|assets)(\/|$)/i.test(req.path) || !req.accepts("html")) return next();
    res.set("Cache-Control", "no-cache");
    res.sendFile("index.html", { root: DIST_DIR });
  });
  return router;
}

module.exports = { SERVES_FRONTEND, SITE_URL, isBuilt, siteRouter };
