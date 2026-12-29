/*
 * The website served by Express (npm start): pages, refreshes inside the
 * React app, static files, and the address used in invite links. A small fake
 * build is enough, so these tests don't need the real frontend. The last part
 * checks that the development server still answers only /api.
 */
const { describe, it, before, after } = require("node:test");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const h = require("./helpers");

const PAGE = "<!doctype html><title>VaultShare</title><p>Fake build";
const SCRIPT = "console.log('fake build');";
const BROWSER = { Accept: "text/html,application/xhtml+xml,*/*;q=0.8" };

describe("Website", () => {
  let dist;

  before(async () => {
    await h.resetDatabase();
    dist = fs.mkdtempSync(path.join(os.tmpdir(), "vaultshare-dist-"));
    fs.mkdirSync(path.join(dist, "assets"));
    fs.writeFileSync(path.join(dist, "index.html"), PAGE);
    fs.writeFileSync(path.join(dist, "assets", "index-abc123.js"), SCRIPT);
    fs.writeFileSync(path.join(dist, "favicon.svg"), "<svg xmlns='http://www.w3.org/2000/svg'/>");
  });

  after(() => fs.rmSync(dist, { recursive: true, force: true }));

  describe("One address for everything (npm start)", () => {
    let server;
    let site;
    let api;

    const expectPage = async (route) => {
      const res = await site.get(route, { headers: BROWSER });
      h.expectStatus(res, 200);
      h.expectEqual(res.bytes.toString(), PAGE, `the page sent for ${route}`);
      return res;
    };

    before(async () => {
      server = await h.startServer({ FRONTEND_DIST: dist, PUBLIC_URL: "" }, ["--with-frontend"]);
      site = h.createClient(server.siteUrl);
      api = h.createClient(server.url);
    });

    after(() => server?.stop());

    it("sends the website at the main address", () => expectPage("/"));

    it("refreshing a page inside the app works", async () => {
      for (const route of ["/vault", "/groups/grp_123", "/invite/inv_123?sig=abc", "/activity?group=grp_123"]) {
        await expectPage(route);
      }
    });

    it("the page is always checked again, so a new build is seen at once", async () => {
      const res = await expectPage("/vault");
      h.expectEqual(res.headers.get("cache-control"), "no-cache", "the Cache-Control header");
    });

    it("sends scripts with the right type, and lets the browser keep them", async () => {
      const res = await site.get("/assets/index-abc123.js");
      h.expectStatus(res, 200);
      h.expectEqual(res.bytes.toString(), SCRIPT, "the script");
      h.expectTrue(/javascript/.test(res.headers.get("content-type")), "the type should be JavaScript", res.headers.get("content-type"));
      h.expectTrue(/immutable/.test(res.headers.get("cache-control")), "the script should be cached", res.headers.get("cache-control"));
    });

    it("a missing script is a 404, not the page", async () => {
      h.expectStatus(await site.get("/assets/old.js", { headers: BROWSER }), 404);
    });

    it("the API still answers on the same address", async () => {
      h.expectEqual(h.expectStatus(await api.get("/health"), 200).database, "connected", "the database status");
    });

    it("an unknown API route is still a JSON 404", async () => {
      const body = h.expectStatus(await api.get("/nothing-here", { headers: BROWSER }), 404);
      h.expectEqual(body, { error: "Not found" }, "the answer");
    });

    it("files outside the build can't be reached", async () => {
      for (const route of ["/..%2f..%2fbackend%2fserver.js", "/assets/..%2f..%2f.env"]) {
        const res = await site.get(route);
        h.expectTrue(
          res.status === 404 || res.bytes.toString() === PAGE,
          `${route} should give a 404 or the page`,
          res.bytes.toString().slice(0, 80),
        );
      }
    });

    it("invite links point to the same address", async () => {
      const owner = await h.createUser(api, "SiteOwner");
      const group = await h.createGroup(api, owner);
      const { link } = await h.invite(api, group.id, owner, { email: "guest@example.com" });
      h.expectEqual(new URL(link).origin, `http://localhost:${server.port}`, "the address in the link");
    });
  });

  describe("Settings of the production server", () => {
    it("PUBLIC_URL changes the address of the invite links", async () => {
      const server = await h.startServer(
        { FRONTEND_DIST: dist, PUBLIC_URL: "https://vault.example" },
        ["--with-frontend"],
      );
      try {
        const api = h.createClient(server.url);
        const owner = await h.createUser(api, "PublicOwner");
        const group = await h.createGroup(api, owner);
        const { link } = await h.invite(api, group.id, owner, { email: "guest@example.com" });
        h.expectEqual(new URL(link).origin, "https://vault.example", "the address in the link");
      } finally {
        await server.stop();
      }
    });

    it("without a build the server stops and says what to do", async () => {
      let message = "";
      try {
        const server = await h.startServer({ FRONTEND_DIST: path.join(dist, "missing") }, ["--with-frontend"]);
        await server.stop();
      } catch (err) {
        message = err.message;
      }
      h.expectTrue(message.includes("not built yet"), "the server should explain that the build is missing", message);
    });
  });

  describe("Development (npm run dev)", () => {
    let server;

    before(async () => {
      server = await h.startServer({ FRONTEND_DIST: dist });
    });

    after(() => server?.stop());

    it("the API server doesn't send the website: Vite does", async () => {
      const site = h.createClient(server.siteUrl);
      h.expectStatus(await site.get("/vault", { headers: BROWSER }), 404);
    });

    it("invite links point to the Vite address", async () => {
      const api = h.createClient(server.url);
      const owner = await h.createUser(api, "DevOwner");
      const group = await h.createGroup(api, owner);
      const { link } = await h.invite(api, group.id, owner, { email: "guest@example.com" });
      const expected = new URL(process.env.FRONTEND_URL || "http://localhost:5173").origin;
      h.expectEqual(new URL(link).origin, expected, "the address in the link");
    });
  });
});
