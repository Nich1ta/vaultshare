/*
 * Account deletion: the password is required, owners must hand over or delete
 * their groups first, and everything the user uploaded is removed, while the
 * groups they were in are asked to rotate their key.
 */
const { describe, it, before, after } = require("node:test");
const h = require("./helpers");

describe("Account deletion", () => {
  let server;
  let api;
  let leaving;
  let keeper;
  let sharedGroup;

  const deleteAccount = (loginKey) => api.delete("/auth/me", { token: leaving.token, json: { loginKey } });

  before(async () => {
    await h.resetDatabase();
    server = await h.startServer();
    api = h.createClient(server.url);
    leaving = await h.createUser(api, "Leaving");
    keeper = await h.createUser(api, "Keeper");
  });

  after(() => server?.stop());

  it("refuses a wrong password (403), without ending the session", async () => {
    h.expectStatus(await deleteAccount("wrong"), 403);
    h.expectStatus(await api.get("/auth/me", { token: leaving.token }), 200);
  });

  it("refuses while the user still owns a group, and says which ones (409)", async () => {
    const ownGroup = await h.createGroup(api, leaving);
    const body = h.expectStatus(await deleteAccount(leaving.loginKey), 409);
    h.expectEqual(body.groupIds, [ownGroup.id], "the groups to transfer or delete first");
    h.expectStatus(await api.delete(`/groups/${ownGroup.id}`, { token: leaving.token }), 204);
  });

  it("deletes the account and every file the user uploaded, personal or shared", async () => {
    sharedGroup = await h.createGroup(api, keeper);
    await h.addMember(api, sharedGroup.id, keeper, leaving);
    const personal = h.expectStatus(await h.upload(api, leaving), 201);
    const shared = h.expectStatus(await h.upload(api, leaving, { groupId: sharedGroup.id, keyVersion: 1 }), 201);
    h.expectEqual(server.storedFiles(), [personal.id, shared.id].sort(), "the files on disk before the deletion");

    h.expectStatus(await deleteAccount(leaving.loginKey), 204);
    h.expectEqual(server.storedFiles(), [], "the files on disk after the deletion");
  });

  it("the old token stops working and the account can't log in anymore (401)", async () => {
    h.expectStatus(await api.get("/auth/me", { token: leaving.token }), 401);
    h.expectStatus(await api.post("/auth/login", { json: { email: leaving.email, loginKey: leaving.loginKey } }), 401);
  });

  it("the groups the user was in need a new key, and the user's files are gone from them", async () => {
    const details = await h.groupDetails(api, sharedGroup.id, keeper);
    h.expectEqual(details.members.map((m) => m.userId), [keeper.id], "the members left in the group");
    h.expectTrue(Boolean(details.needsRotation), "the group should need a key rotation", details.needsRotation);
    const files = h.expectStatus(await api.get(`/files?groupId=${sharedGroup.id}`, { token: keeper.token }), 200);
    h.expectEqual(files, [], "the files left in the group");
  });

  it("past actions stay in the group's log, without a name", async () => {
    const log = h.expectStatus(await api.get(`/groups/${sharedGroup.id}/activity`, { token: keeper.token }), 200);
    const left = log.find((a) => a.action === "member_left");
    h.expectTrue(left, "the log should contain the user leaving", log.map((a) => a.action));
    h.expectEqual([left.actorId, left.actorName], [null, null], "the author of the event after the account was deleted");
  });
});
