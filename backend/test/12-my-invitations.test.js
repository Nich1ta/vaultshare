/*
 * In-app invitations: a user sees the invites sent to their own email,
 * without needing the link, can accept or decline them, and never sees
 * invites meant for someone else.
 */
const { describe, it, before, after } = require("node:test");
const h = require("./helpers");

describe("My invitations", () => {
  let server;
  let api;
  let owner;
  let friend;
  let stranger;
  let group;
  let otherGroup;

  const mine = async (user) => h.expectStatus(await api.get("/invites", { token: user.token }), 200);

  before(async () => {
    await h.resetDatabase();
    server = await h.startServer();
    api = h.createClient(server.url);
    owner = await h.createUser(api, "Owner");
    friend = await h.createUser(api, "Friend");
    stranger = await h.createUser(api, "Stranger");
    group = await h.createGroup(api, owner);
    otherGroup = await h.createGroup(api, owner);
  });

  after(() => server?.stop());

  it("shows the invites sent to my email, with who sent them and the role", async () => {
    await h.invite(api, group.id, owner, friend, "read-only");
    const list = await mine(friend);
    h.expectEqual(list.length, 1, "the number of invitations");
    h.expectEqual(
      [list[0].groupId, list[0].role, list[0].invitedByName],
      [group.id, "read-only", "Owner"],
      "the invitation details",
    );
  });

  it("shows a group only once, even when it was invited twice", async () => {
    await h.invite(api, group.id, owner, friend, "member");
    h.expectEqual((await mine(friend)).length, 1, "the number of invitations");
  });

  it("never shows invites meant for someone else", async () => {
    h.expectEqual(await mine(stranger), [], "the invitations another user sees");
  });

  it("someone else can't decline my invite (404)", async () => {
    const [invite] = await mine(friend);
    h.expectStatus(await api.delete(`/invites/${invite.id}`, { token: stranger.token }), 404);
  });

  it("accepting from the list works without the link, and the invitation disappears", async () => {
    const [invite] = await mine(friend);
    const res = await api.post(`/invites/${invite.id}/accept`, {
      token: friend.token,
      json: { signature: invite.signature },
    });
    h.expectEqual(h.expectStatus(res, 200).status, "pending_key", "the new member's status");
    h.expectEqual(await mine(friend), [], "the invitations left");
  });

  it("declining removes the invite, and its link stops working", async () => {
    const created = await h.invite(api, otherGroup.id, owner, friend);
    h.expectStatus(await api.delete(`/invites/${created.id}`, { token: friend.token }), 204);
    h.expectEqual(await mine(friend), [], "the invitations after declining");
    const accept = await api.post(`/invites/${created.id}/accept`, {
      token: friend.token,
      json: { signature: created.signature },
    });
    h.expectStatus(accept, 400);
  });

  it("needs a valid token (401)", async () => {
    h.expectStatus(await api.get("/invites"), 401);
  });
});
