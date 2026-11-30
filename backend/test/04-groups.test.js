/*
 * Groups: creating groups, signed invites, members and their copies of the
 * group key, roles, group files, the activity log, leaving, transferring
 * ownership and deleting a group.
 */
const { describe, it, before, after } = require("node:test");
const h = require("./helpers");

describe("Groups", () => {
  let server;
  let api;
  let owner;
  let alice;
  let bob;
  let carol;
  let eve;
  let group;
  let aliceFile;
  let bobFile;

  const inGroup = () => ({ groupId: group.id, keyVersion: 1 });
  const setRole = (by, user, role) =>
    api.patch(`/groups/${group.id}/members/${user.id}`, { token: by.token, json: { role } });

  before(async () => {
    await h.resetDatabase();
    server = await h.startServer();
    api = h.createClient(server.url);
    owner = await h.createUser(api, "Owner");
    alice = await h.createUser(api, "Alice");
    bob = await h.createUser(api, "Bob");
    carol = await h.createUser(api, "Carol");
    eve = await h.createUser(api, "Eve");
  });

  after(() => server?.stop());

  describe("Creating groups", () => {
    it("creates a group with the creator as its active owner", async () => {
      const res = await api.post("/groups", { token: owner.token, json: { encryptedName: "U3R1ZHk=", encryptedGroupKey: "key-Owner" } });
      group = h.expectStatus(res, 201);
      h.expectEqual([group.role, group.status, group.keyVersion], ["owner", "active", 1], "the creator's role, status and key version");
    });

    it("lists the group with the user's role and own copy of the key", async () => {
      const list = h.expectStatus(await api.get("/groups", { token: owner.token }), 200);
      h.expectEqual(list.map((g) => [g.id, g.role, g.encryptedGroupKey]), [[group.id, "owner", "key-Owner"]], "the user's groups");
    });

    it("shows the group only to its members (404 for anyone else)", async () => {
      h.expectStatus(await api.get(`/groups/${group.id}`, { token: eve.token }), 404);
      h.expectEqual(h.expectStatus(await api.get("/groups", { token: eve.token }), 200), [], "the groups an outsider can see");
    });
  });

  describe("Invites", () => {
    let aliceInvite;

    it("refuses to invite someone as owner (400)", async () => {
      const res = await api.post(`/groups/${group.id}/invites`, { token: owner.token, json: { email: alice.email, role: "owner" } });
      h.expectStatus(res, 400);
    });

    it("creates an invite link that contains the server's signature", async () => {
      aliceInvite = await h.invite(api, group.id, owner, alice);
      h.expectEqual(new URL(aliceInvite.link).searchParams.get("sig"), aliceInvite.signature, "the signature inside the link");
    });

    it("lists pending invites, with a link identical to the original", async () => {
      const list = h.expectStatus(await api.get(`/groups/${group.id}/invites`, { token: owner.token }), 200);
      const listed = list.find((i) => i.id === aliceInvite.id);
      h.expectTrue(listed, "Alice's invite should be in the list", list);
      h.expectEqual(listed.link, aliceInvite.link, "the link rebuilt by the server");
    });

    it("hides the pending invites from outsiders (404)", async () => {
      h.expectStatus(await api.get(`/groups/${group.id}/invites`, { token: eve.token }), 404);
    });

    it("refuses a forged signature (400)", async () => {
      const res = await api.post(`/invites/${aliceInvite.id}/accept`, { token: alice.token, json: { signature: "00".repeat(32) } });
      h.expectStatus(res, 400);
    });

    it("refuses an invite used by a different account (403)", async () => {
      const res = await api.post(`/invites/${aliceInvite.id}/accept`, { token: bob.token, json: { signature: aliceInvite.signature } });
      h.expectStatus(res, 403);
    });

    it("lets the invited person join, without the group key yet (pending_key)", async () => {
      const res = await api.post(`/invites/${aliceInvite.id}/accept`, { token: alice.token, json: { signature: aliceInvite.signature } });
      h.expectEqual(h.expectStatus(res, 200).status, "pending_key", "the new member's status");
    });

    it("refuses to use the same invite twice (410)", async () => {
      const res = await api.post(`/invites/${aliceInvite.id}/accept`, { token: alice.token, json: { signature: aliceInvite.signature } });
      h.expectStatus(res, 410);
    });

    it("refuses an expired invite (410)", async () => {
      const inv = await h.invite(api, group.id, owner, bob);
      await h.query("UPDATE invites SET expires_at = NOW() - INTERVAL 1 DAY WHERE id = ?", [inv.id]);
      const res = await api.post(`/invites/${inv.id}/accept`, { token: bob.token, json: { signature: inv.signature } });
      h.expectStatus(res, 410);
    });

    it("cancels a pending invite, which then stops working", async () => {
      const inv = await h.invite(api, group.id, owner, carol);
      h.expectStatus(await api.delete(`/groups/${group.id}/invites/${inv.id}`, { token: owner.token }), 204);
      h.expectStatus(await api.delete(`/groups/${group.id}/invites/${inv.id}`, { token: owner.token }), 404);
      const res = await api.post(`/invites/${inv.id}/accept`, { token: carol.token, json: { signature: inv.signature } });
      h.expectStatus(res, 400);
    });
  });

  describe("Members and keys", () => {
    it("a member still waiting for the key can't see the group's files (403)", async () => {
      h.expectStatus(await api.get(`/files?groupId=${group.id}`, { token: alice.token }), 403);
    });

    it("a member without the key can't send keys or invite people (403)", async () => {
      const res = await api.patch(`/groups/${group.id}/members/${alice.id}`, { token: alice.token, json: { encryptedGroupKey: "self" } });
      h.expectStatus(res, 403);
      const inv = await api.post(`/groups/${group.id}/invites`, { token: alice.token, json: { email: eve.email, role: "member" } });
      h.expectStatus(inv, 403);
    });

    it("the owner sends the group key and the member becomes active", async () => {
      const res = await api.patch(`/groups/${group.id}/members/${alice.id}`, { token: owner.token, json: { encryptedGroupKey: "key-Alice" } });
      h.expectEqual(h.expectStatus(res, 200).status, "active", "Alice's status");
    });

    it("the key can't be sent twice (409)", async () => {
      const res = await api.patch(`/groups/${group.id}/members/${alice.id}`, { token: owner.token, json: { encryptedGroupKey: "again" } });
      h.expectStatus(res, 409);
    });

    it("members see each other's public keys, but only their own copy of the group key", async () => {
      const details = await h.groupDetails(api, group.id, alice);
      const ownerEntry = details.members.find((m) => m.userId === owner.id);
      h.expectEqual(ownerEntry.publicKey, owner.publicKey, "the owner's public key, as seen by Alice");
      h.expectEqual(details.encryptedGroupKey, "key-Alice", "the copy of the group key that Alice receives");
      h.expectTrue(
        details.members.every((m) => !("encryptedGroupKey" in m)),
        "the member list shouldn't contain other people's copies of the key",
        details.members,
      );
    });
  });

  describe("Group files", () => {
    it("a read-only member can't upload (403)", async () => {
      h.expectStatus(await setRole(owner, alice, "read-only"), 200);
      h.expectStatus(await h.upload(api, alice, inGroup()), 403);
    });

    it("a member can upload with the current key version", async () => {
      h.expectStatus(await setRole(owner, alice, "member"), 200);
      aliceFile = h.expectStatus(await h.upload(api, alice, inGroup()), 201);
      h.expectEqual(aliceFile.groupId, group.id, "the group of the uploaded file");
    });

    it("refuses a group upload without the key version (400)", async () => {
      h.expectStatus(await h.upload(api, alice, { groupId: group.id }), 400);
    });

    it("refuses a group upload with an outdated key version (409)", async () => {
      h.expectStatus(await h.upload(api, alice, { groupId: group.id, keyVersion: 2 }), 409);
    });

    it("group files don't appear in the uploader's personal vault", async () => {
      h.expectEqual(h.expectStatus(await api.get("/files", { token: alice.token }), 200), [], "Alice's personal files");
    });

    it("every active member can list and download the group's files", async () => {
      await h.addMember(api, group.id, owner, bob);
      const list = h.expectStatus(await api.get(`/files?groupId=${group.id}`, { token: bob.token }), 200);
      h.expectEqual(list.map((f) => f.id), [aliceFile.id], "the group files Bob can see");
      const res = await api.get(`/files/${aliceFile.id}/content`, { token: bob.token });
      h.expectStatus(res, 200);
      h.expectEqual(h.sha256(res.bytes), aliceFile.sha256, "the SHA-256 of the file Bob downloaded");
    });

    it("a member can't delete someone else's file (403)", async () => {
      h.expectStatus(await api.delete(`/files/${aliceFile.id}`, { token: bob.token }), 403);
    });

    it("the owner can delete any group file, and the space goes back to the uploader", async () => {
      h.expectStatus(await api.delete(`/files/${aliceFile.id}`, { token: owner.token }), 204);
      h.expectEqual((await h.profile(api, alice)).storageUsed, 0, "Alice's storage after the owner deleted her file");
    });
  });

  describe("Admins", () => {
    it("only the owner can make admins", async () => {
      h.expectStatus(await setRole(owner, bob, "admin"), 200);
      h.expectStatus(await setRole(bob, alice, "admin"), 403);
    });

    it("an admin can change members' roles, but can't touch the owner", async () => {
      h.expectStatus(await setRole(bob, alice, "read-only"), 200);
      h.expectStatus(await setRole(bob, owner, "member"), 403);
      h.expectStatus(await api.delete(`/groups/${group.id}/members/${owner.id}`, { token: bob.token }), 403);
    });

    it("the owner can't leave the group (403)", async () => {
      h.expectStatus(await api.delete(`/groups/${group.id}/members/${owner.id}`, { token: owner.token }), 403);
    });
  });

  describe("Activity log", () => {
    it("records every kind of action, newest first", async () => {
      const log = h.expectStatus(await api.get(`/groups/${group.id}/activity`, { token: owner.token }), 200);
      const actions = new Set(log.map((a) => a.action));
      for (const action of ["group_created", "member_joined", "key_sent", "role_changed", "file_uploaded", "file_deleted"]) {
        h.expectTrue(actions.has(action), `the log should contain "${action}"`, [...actions]);
      }
      h.expectEqual(log.at(-1).action, "group_created", "the oldest event (at the end of the list)");
    });

    it("shows who was involved, using ids and names but never file names", async () => {
      const log = h.expectStatus(await api.get(`/groups/${group.id}/activity`, { token: owner.token }), 200);
      h.expectTrue(
        log.some((a) => a.action === "key_sent" && a.actorName === "Owner" && a.targetName === "Alice"),
        "the log should say that Owner sent the key to Alice",
        log.map((a) => [a.actorName, a.action, a.targetName]),
      );
      const uploaded = log.find((a) => a.action === "file_uploaded");
      h.expectEqual(uploaded.details, { fileId: aliceFile.id }, "the details of the upload event");
    });

    it("hides the activity log from outsiders (404)", async () => {
      h.expectStatus(await api.get(`/groups/${group.id}/activity`, { token: eve.token }), 404);
    });
  });

  describe("Leaving and transferring ownership", () => {
    it("a member who leaves loses access to the group and its files", async () => {
      bobFile = h.expectStatus(await h.upload(api, bob, inGroup()), 201);
      h.expectStatus(await api.delete(`/groups/${group.id}/members/${alice.id}`, { token: alice.token }), 204);
      h.expectStatus(await api.get(`/files/${bobFile.id}/content`, { token: alice.token }), 404);
      h.expectStatus(await api.get(`/groups/${group.id}`, { token: alice.token }), 404);
    });

    it("after a member with the key leaves, the group needs a new key", async () => {
      const details = await h.groupDetails(api, group.id, owner);
      h.expectTrue(Boolean(details.needsRotation), "the group should need a key rotation", details.needsRotation);
    });

    it("can't transfer the group to yourself (400)", async () => {
      h.expectStatus(await api.post(`/groups/${group.id}/transfer`, { token: owner.token, json: { userId: owner.id } }), 400);
    });

    it("can't transfer the group to a member who doesn't have the key yet (409)", async () => {
      await h.join(api, group.id, owner, eve);
      h.expectStatus(await api.post(`/groups/${group.id}/transfer`, { token: owner.token, json: { userId: eve.id } }), 409);
    });

    it("only the owner can transfer the group (403)", async () => {
      h.expectStatus(await api.post(`/groups/${group.id}/transfer`, { token: bob.token, json: { userId: eve.id } }), 403);
    });

    it("transfers the group: the new owner becomes owner and the old one admin", async () => {
      h.expectStatus(await api.post(`/groups/${group.id}/transfer`, { token: owner.token, json: { userId: bob.id } }), 200);
      const details = await h.groupDetails(api, group.id, bob);
      const roles = Object.fromEntries(details.members.map((m) => [m.name, m.role]));
      h.expectEqual([roles.Bob, roles.Owner, details.ownerId], ["owner", "admin", bob.id], "the roles and owner after the transfer");
    });

    it("the old owner can leave after the transfer", async () => {
      h.expectStatus(await api.delete(`/groups/${group.id}/members/${owner.id}`, { token: owner.token }), 204);
    });
  });

  describe("Deleting groups", () => {
    it("only the owner can delete the group (403)", async () => {
      h.expectStatus(await api.delete(`/groups/${group.id}`, { token: eve.token }), 403);
    });

    it("deleting a group removes its files from disk and frees each uploader's space", async () => {
      h.expectEqual(server.storedFiles(), [bobFile.id], "the files on disk before the delete");
      h.expectEqual((await h.profile(api, bob)).storageUsed, bobFile.size, "Bob's storage before the delete");
      h.expectStatus(await api.delete(`/groups/${group.id}`, { token: bob.token }), 204);
      h.expectEqual(server.storedFiles(), [], "the files on disk after the delete");
      h.expectEqual((await h.profile(api, bob)).storageUsed, 0, "Bob's storage after the delete");
      h.expectStatus(await api.get(`/groups/${group.id}`, { token: bob.token }), 404);
    });
  });
});
