/*
 * Invite permissions: inviting someone as admin follows the same rule as
 * promoting a member, so only the owner can create new admins, and a member
 * still waiting for the group key can't invite anyone.
 */
const { describe, it, before, after } = require("node:test");
const h = require("./helpers");

describe("Invite roles", () => {
  let server;
  let api;
  let owner;
  let admin;
  let waitingAdmin;
  let group;

  const invite = (by, email, role) =>
    api.post(`/groups/${group.id}/invites`, { token: by.token, json: { email, role } });

  before(async () => {
    await h.resetDatabase();
    server = await h.startServer();
    api = h.createClient(server.url);
    owner = await h.createUser(api, "Owner");
    admin = await h.createUser(api, "Admin");
    waitingAdmin = await h.createUser(api, "Waiting");
    group = await h.createGroup(api, owner);
    await h.addMember(api, group.id, owner, admin, "admin");
    await h.join(api, group.id, owner, waitingAdmin, "admin");
  });

  after(() => server?.stop());

  it("the owner can invite admins", async () => {
    h.expectStatus(await invite(owner, "new-admin@example.com", "admin"), 201);
  });

  it("an admin can invite members and read-only members", async () => {
    h.expectStatus(await invite(admin, "member@example.com", "member"), 201);
    h.expectStatus(await invite(admin, "viewer@example.com", "read-only"), 201);
  });

  it("an admin can't invite another admin (403)", async () => {
    h.expectStatus(await invite(admin, "sneaky@example.com", "admin"), 403);
  });

  it("an admin still waiting for the group key can't invite anyone (403)", async () => {
    h.expectStatus(await invite(waitingAdmin, "someone@example.com", "member"), 403);
  });
});
