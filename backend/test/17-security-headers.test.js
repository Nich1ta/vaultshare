/*
 * Security headers: the Content Security Policy and the other headers set by
 * helmet, on the website, on the API and on errors. The policy is compared as
 * a whole, so a change that makes it weaker can't go unnoticed.
 */
const { describe, it, before, after } = require("node:test");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const h = require("./helpers");

const POLICY = {
  "default-src": "'none'",
  "script-src": "'self'",
  "style-src": "'self'",
  "connect-src": "'self'",
  "img-src": "'self' blob:",
  "media-src": "blob:",
  "base-uri": "'none'",
  "form-action": "'none'",
  "frame-ancestors": "'none'",
};
const BROWSER = { Accept: "text/html" };

function policyOf(res) {
  const header = res.headers.get("content-security-policy") || "";
  return Object.fromEntries(
    header
      .split(";")
      .filter(Boolean)
      .map((part) => part.trim().split(/ (.*)/))
      .map(([name, value = ""]) => [name, value]),
  );
}

describe("Security headers", () => {
  let dist;
  let server;
  let site;

  before(async () => {
    await h.resetDatabase();
    dist = fs.mkdtempSync(path.join(os.tmpdir(), "vaultshare-dist-"));
    fs.writeFileSync(path.join(dist, "index.html"), "<!doctype html><title>VaultShare</title>");
    server = await h.startServer({ FRONTEND_DIST: dist, PUBLIC_URL: "" }, ["--with-frontend"]);
    site = h.createClient(server.siteUrl);
  });

  after(async () => {
    await server?.stop();
    fs.rmSync(dist, { recursive: true, force: true });
  });

  it("the page has the strict Content Security Policy", async () => {
    const res = await site.get("/vault", { headers: BROWSER });
    h.expectStatus(res, 200);
    h.expectEqual(policyOf(res), POLICY, "the policy");
  });

  it("the policy never allows inline or generated code", async () => {
    const header = (await site.get("/", { headers: BROWSER })).headers.get("content-security-policy");
    h.expectTrue(!/unsafe-|\*|data:/.test(header), "the policy should have no unsafe exceptions", header);
  });

  it("API answers and errors have it too", async () => {
    h.expectEqual(policyOf(await site.get("/api/health")), POLICY, "the policy of an API answer");
    h.expectEqual(policyOf(await site.get("/api/nothing-here")), POLICY, "the policy of a 404");
    const invalid = await site.post("/api/auth/login", { raw: "{not json" });
    h.expectStatus(invalid, 400);
    h.expectEqual(policyOf(invalid), POLICY, "the policy of a 400");
  });

  it("other sites can't show VaultShare in a frame, guess file types or see invite links", async () => {
    const { headers } = await site.get("/", { headers: BROWSER });
    h.expectEqual(headers.get("x-frame-options"), "DENY", "X-Frame-Options");
    h.expectEqual(headers.get("x-content-type-options"), "nosniff", "X-Content-Type-Options");
    h.expectEqual(headers.get("referrer-policy"), "no-referrer", "Referrer-Policy");
    h.expectEqual(headers.get("cross-origin-opener-policy"), "same-origin", "Cross-Origin-Opener-Policy");
  });

  it("on localhost HTTPS is not enforced, or the site couldn't be opened", async () => {
    const res = await site.get("/", { headers: BROWSER });
    h.expectEqual(res.headers.get("strict-transport-security"), null, "Strict-Transport-Security");
    h.expectTrue(!("upgrade-insecure-requests" in policyOf(res)), "requests shouldn't be upgraded to HTTPS");
  });

  it("with an https:// address HTTPS is enforced", async () => {
    const secure = await h.startServer(
      { FRONTEND_DIST: dist, PUBLIC_URL: "https://vault.example" },
      ["--with-frontend"],
    );
    try {
      const res = await h.createClient(secure.siteUrl).get("/", { headers: BROWSER });
      h.expectTrue(
        /max-age=\d{7,}/.test(res.headers.get("strict-transport-security")),
        "Strict-Transport-Security should be on",
        res.headers.get("strict-transport-security"),
      );
      h.expectTrue("upgrade-insecure-requests" in policyOf(res), "requests should be upgraded to HTTPS");
    } finally {
      await secure.stop();
    }
  });
});
