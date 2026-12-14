/*
 * Profile: a logged-in user can change their display name. The name is
 * trimmed and must be 1 to 100 characters, and the new name is what the
 * user's profile, their next login and their groups show from then on.
 */
const { describe, it, before, after } = require("node:test");
const h = require("./helpers");

describe("Profile", () => {
  let server;
  let api;
  let user;
  let friend;

  const rename = (name, token = user.token) => api.patch("/auth/me", { token, json: { name } });

  before(async () => {
    await h.resetDatabase();
    server = await h.startServer();
    api = h.createClient(server.url);
    user = await h.createUser(api, "Nichita");
    friend = await h.createUser(api, "Friend");
  });

  after(() => server?.stop());

  it("changes the name, trimming the spaces around it", async () => {
    const body = h.expectStatus(await rename("  Nichita Chipercean  "), 200);
    h.expectEqual(body.name, "Nichita Chipercean", "the name in the answer");
    h.expectEqual((await h.profile(api, user)).name, "Nichita Chipercean", "the name in /auth/me");
  });

  it("the next login returns the new name", async () => {
    const res = await api.post("/auth/login", { json: { email: user.email, loginKey: user.loginKey } });
    h.expectEqual(h.expectStatus(res, 200).user.name, "Nichita Chipercean", "the name after logging in");
  });

  it("group members see the new name", async () => {
    const group = await h.createGroup(api, friend);
    await h.addMember(api, group.id, friend, user);
    const details = await h.groupDetails(api, group.id, friend);
    const member = details.members.find((m) => m.userId === user.id);
    h.expectEqual(member.name, "Nichita Chipercean", "the name in the member list");
  });

  it("refuses empty, blank, too long or non-text names (400)", async () => {
    for (const name of ["", "   ", "x".repeat(101), 42, null]) {
      h.expectStatus(await rename(name), 400);
    }
    h.expectStatus(await api.patch("/auth/me", { token: user.token, json: {} }), 400);
    h.expectEqual((await h.profile(api, user)).name, "Nichita Chipercean", "the name after the refused changes");
  });

  it("accepts a name of exactly 100 characters", async () => {
    h.expectStatus(await rename("y".repeat(100)), 200);
  });

  it("needs a valid token (401)", async () => {
    h.expectStatus(await api.patch("/auth/me", { json: { name: "Nobody" } }), 401);
  });

  it("shows how much of the storage is used by files uploaded to groups", async () => {
    const before = await h.profile(api, friend);
    h.expectEqual([before.storageUsed, before.groupStorageUsed], [0, 0], "the storage before uploading");
    const group = await h.createGroup(api, friend);
    const personal = h.expectStatus(await h.upload(api, friend, { content: "personal file" }), 201);
    const shared = h.expectStatus(
      await h.upload(api, friend, { content: "a bigger file shared in the group", groupId: group.id, keyVersion: 1 }),
      201,
    );
    const after = await h.profile(api, friend);
    h.expectEqual(after.storageUsed, personal.size + shared.size, "the total storage used");
    h.expectEqual(after.groupStorageUsed, shared.size, "the part used by group files");
  });

  it("registration applies the same rules to the name (400)", async () => {
    const data = h.registration("Long");
    h.expectStatus(await api.post("/auth/register", { json: { ...data, name: "z".repeat(101) } }), 400);
    h.expectStatus(await api.post("/auth/register", { json: { ...data, name: "   " } }), 400);
  });
});
