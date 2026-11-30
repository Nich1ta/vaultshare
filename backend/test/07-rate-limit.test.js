/*
 * Rate limiting: a separate test server with very low limits shows that
 * repeated failed logins and mass sign-ups are blocked with 429.
 */
const { describe, it, before, after } = require("node:test");
const h = require("./helpers");

describe("Rate limiting", () => {
  let server;
  let api;
  let user;

  const login = (loginKey) => api.post("/auth/login", { json: { email: user.email, loginKey } });

  before(async () => {
    await h.resetDatabase();
    server = await h.startServer({ LOGIN_RATE_LIMIT: "3", REGISTER_RATE_LIMIT: "3" });
    api = h.createClient(server.url);
    user = await h.createUser(api, "Limited");
  });

  after(() => server?.stop());

  it("successful logins don't count towards the limit", async () => {
    for (let i = 0; i < 5; i++) h.expectStatus(await login(user.loginKey), 200);
  });

  it("after 3 failed logins, the next attempt is blocked (429)", async () => {
    for (let i = 0; i < 3; i++) h.expectStatus(await login("wrong"), 401);
    const blocked = await login("wrong");
    const body = h.expectStatus(blocked, 429);
    h.expectEqual(body.error, "Too many attempts, try again later", "the error message");
    h.expectTrue(blocked.headers.get("ratelimit") !== null, "the answer should include the RateLimit header");
  });

  it("once blocked, even the right password is refused (429)", async () => {
    h.expectStatus(await login(user.loginKey), 429);
  });

  it("limits how many accounts can be created from the same address (429)", async () => {
    h.expectStatus(await api.post("/auth/register", { json: h.registration("Extra1") }), 201);
    h.expectStatus(await api.post("/auth/register", { json: h.registration("Extra2") }), 201);
    h.expectStatus(await api.post("/auth/register", { json: h.registration("Extra3") }), 429);
  });
});
