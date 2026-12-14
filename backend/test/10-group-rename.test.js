/*
 * Renaming a group: only active owners and admins can do it, and the new name
 * must be encrypted with the current group key, so a rename can't slip in
 * with an outdated key or before a pending key rotation.
 */
const { describe, it, before, after } = require("node:test");
const h = require("./helpers");

describe("Group rename", () => {
  let server;
  let api;
  let owner;
  let admin;
  let member;
  let viewer;
  let waiting;
  let stranger;
  let group;

  const rename = (user, encryptedName, keyVersion = 1) =>
    api.patch(`/groups/${group.id}`, { token: user.token, json: { encryptedName, keyVersion } });

  before(async () => {
    await h.resetDatabase();
    server = await h.startServer();
    api = h.createClient(server.url);
    owner = await h.createUser(api, "Owner");
    admin = await h.createUser(api, "Admin");
    member = await h.createUser(api, "Member");
    viewer = await h.createUser(api, "Viewer");
    waiting = await h.createUser(api, "Waiting");
    stranger = await h.createUser(api, "Stranger");
    group = await h.createGroup(api, owner);
    await h.addMember(api, group.id, owner, admin, "admin");
    await h.addMember(api, group.id, owner, member, "member");
    await h.addMember(api, group.id, owner, viewer, "read-only");
    await h.join(api, group.id, owner, waiting, "admin");
  });

  after(() => server?.stop());

  it("the owner renames the group, and every member sees the new encrypted name", async () => {
    h.expectStatus(await rename(owner, "TmV3"), 200);
    h.expectEqual((await h.groupDetails(api, group.id, member)).encryptedName, "TmV3", "the name members see");
  });

  it("an admin can rename the group too", async () => {
    h.expectStatus(await rename(admin, "QWRtaW4="), 200);
  });

  it("members, read-only members and members still waiting for the key can't (403)", async () => {
    h.expectStatus(await rename(member, "eA=="), 403);
    h.expectStatus(await rename(viewer, "eA=="), 403);
    h.expectStatus(await rename(waiting, "eA=="), 403);
  });

  it("someone outside the group gets 404", async () => {
    h.expectStatus(await rename(stranger, "eA=="), 404);
  });

  it("refuses a missing name or key version (400)", async () => {
    h.expectStatus(await api.patch(`/groups/${group.id}`, { token: owner.token, json: { keyVersion: 1 } }), 400);
    h.expectStatus(await api.patch(`/groups/${group.id}`, { token: owner.token, json: { encryptedName: "eA==" } }), 400);
  });

  it("refuses a name encrypted with an outdated key version (409)", async () => {
    h.expectStatus(await rename(owner, "T2xk", 0), 409);
  });

  it("refuses a rename while the key must be rotated (409)", async () => {
    h.expectStatus(await api.delete(`/groups/${group.id}/members/${member.id}`, { token: owner.token }), 204);
    h.expectStatus(await rename(owner, "TGF0ZQ=="), 409);
  });
});
