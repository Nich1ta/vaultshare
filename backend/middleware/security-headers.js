/*
 * Security headers on every answer, set with helmet. The Content Security
 * Policy starts from "nothing is allowed" and opens only what the app uses:
 * its own scripts and styles, requests to its own API, and blob: addresses,
 * which are the files decrypted in the browser. Injected scripts don't run,
 * and the page can't send data to another site.
 * Preview tabs follow the same policy, because a blob: page inherits it.
 * HTTPS is enforced only when the site address uses it: on localhost it would
 * make the site unreachable, above all in Safari.
 */
const helmet = require("helmet");
const { SITE_URL } = require("../site");

const USES_HTTPS = SITE_URL.startsWith("https://");

const directives = {
  defaultSrc: ["'none'"],
  scriptSrc: ["'self'"],
  styleSrc: ["'self'"],
  connectSrc: ["'self'"],
  imgSrc: ["'self'", "blob:"],
  mediaSrc: ["blob:"],
  baseUri: ["'none'"],
  formAction: ["'none'"],
  frameAncestors: ["'none'"],
};
if (USES_HTTPS) directives.upgradeInsecureRequests = [];

module.exports = helmet({
  contentSecurityPolicy: { useDefaults: false, directives },
  strictTransportSecurity: USES_HTTPS,
  xFrameOptions: { action: "deny" },
});
