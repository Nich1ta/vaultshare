/*
 * Key rotation: when a member who had the group key leaves, uploads are
 * blocked until an owner or admin replaces the key for everyone who stays.
 * The server only accepts complete rotations, so nobody is locked out and the
 * removed member never gets the new key.
 */
const { describe, it, before, after } = require("node:test");
const h = require("./helpers");

describe("Key rotation", () => {
  let server;
  let api;
  let owner;
  let removed;
  let staying;
  let waiting;
  let group;
  let stayingFile;
  let ownerFile;

  const rotate = (user, body) => api.put(`/groups/${group.id}/keys`, { token: user.token, json: body });
  const complete = () => ({
    keyVersion: 2,
    encryptedName: "v2-name",
    memberKeys: [
      { userId: owner.id, encryptedGroupKey: "v2-key-Rotator" },
      { userId: staying.id, encryptedGroupKey: "v2-key-Staying" },
    ],
    fileKeys: [
      { fileId: stayingFile.id, encryptedKey: "v2-file-key-1" },
      { fileId: ownerFile.id, encryptedKey: "v2-file-key-2" },
    ],
  });

  before(async () => {
    await h.resetDatabase();
    server = await h.startServer();
    api = h.createClient(server.url);
    owner = await h.createUser(api, "Rotator");
    removed = await h.createUser(api, "Removed");
    staying = await h.createUser(api, "Staying");
    waiting = await h.createUser(api, "Waiting");
    group = await h.createGroup(api, owner);
    await h.addMember(api, group.id, owner, removed);
    await h.addMember(api, group.id, owner, staying);
    stayingFile = h.expectStatus(await h.upload(api, staying, { groupId: group.id, keyVersion: 1 }), 201);
    ownerFile = h.expectStatus(await h.upload(api, owner, { groupId: group.id, keyVersion: 1 }), 201);
  });

  after(() => server?.stop());

  it("removing a member who never had the key doesn't require a rotation", async () => {
    await h.join(api, group.id, owner, waiting);
    h.expectStatus(await api.delete(`/groups/${group.id}/members/${waiting.id}`, { token: owner.token }), 204);
    const details = await h.groupDetails(api, group.id, owner);
    h.expectEqual(Boolean(details.needsRotation), false, "whether the group needs a rotation");
  });

  it("removing a member who had the key marks the group for rotation", async () => {
    h.expectStatus(await api.delete(`/groups/${group.id}/members/${removed.id}`, { token: owner.token }), 204);
    const details = await h.groupDetails(api, group.id, owner);
    h.expectEqual(Boolean(details.needsRotation), true, "whether the group needs a rotation");
  });

  it("blocks new uploads until the key is rotated (409)", async () => {
    const body = h.expectStatus(await h.upload(api, owner, { groupId: group.id, keyVersion: 1 }), 409);
    h.expectEqual(body.error, "The group key must be rotated before new uploads", "the error message");
  });

  it("the removed member can't rotate the key (404)", async () => {
    h.expectStatus(await rotate(removed, complete()), 404);
  });

  it("a simple member can't rotate the key (403)", async () => {
    h.expectStatus(await rotate(staying, complete()), 403);
  });

  it("refuses a rotation without the group name re-encrypted with the new key (400)", async () => {
    const { encryptedName, ...withoutName } = complete();
    h.expectStatus(await rotate(owner, withoutName), 400);
  });

  it("refuses a rotation that skips a version (409)", async () => {
    h.expectStatus(await rotate(owner, { ...complete(), keyVersion: 3 }), 409);
  });

  it("refuses a rotation that forgets a file (400)", async () => {
    const body = complete();
    h.expectStatus(await rotate(owner, { ...body, fileKeys: body.fileKeys.slice(0, 1) }), 400);
  });

  it("refuses a rotation that forgets a member (400)", async () => {
    const body = complete();
    h.expectStatus(await rotate(owner, { ...body, memberKeys: body.memberKeys.slice(0, 1) }), 400);
  });

  it("refuses a rotation that gives the new key to the removed member (400)", async () => {
    const body = complete();
    const memberKeys = [...body.memberKeys, { userId: removed.id, encryptedGroupKey: "v2-key-Removed" }];
    h.expectStatus(await rotate(owner, { ...body, memberKeys }), 400);
  });

  it("rotates everything in one step: new version, new member keys and re-wrapped file keys", async () => {
    const body = h.expectStatus(await rotate(owner, complete()), 200);
    h.expectEqual(body, { keyVersion: 2, needsRotation: false }, "the result of the rotation");

    const ownerView = await h.groupDetails(api, group.id, owner);
    h.expectEqual(
      [ownerView.keyVersion, Boolean(ownerView.needsRotation), ownerView.encryptedGroupKey, ownerView.encryptedName],
      [2, false, "v2-key-Rotator", "v2-name"],
      "the owner's view of the group after the rotation",
    );
    const stayingView = await h.groupDetails(api, group.id, staying);
    h.expectEqual(stayingView.encryptedGroupKey, "v2-key-Staying", "the remaining member's new copy of the key");

    const file = h.expectStatus(await api.get(`/files/${stayingFile.id}`, { token: staying.token }), 200);
    h.expectEqual(file.encryptedKey, "v2-file-key-1", "the file key, re-encrypted with the new group key");
  });

  it("refuses uploads with the old key version and accepts the new one", async () => {
    h.expectStatus(await h.upload(api, owner, { groupId: group.id, keyVersion: 1 }), 409);
    h.expectStatus(await h.upload(api, owner, { groupId: group.id, keyVersion: 2 }), 201);
  });

  it("records the rotation in the activity log", async () => {
    const log = h.expectStatus(await api.get(`/groups/${group.id}/activity`, { token: owner.token }), 200);
    h.expectTrue(
      log.some((a) => a.action === "key_rotated" && a.details?.keyVersion === 2),
      "the log should contain the rotation to version 2",
      log.map((a) => [a.action, a.details]),
    );
  });

  it("rotates the key of a group with 2000 files", async () => {
    const rows = Array.from({ length: 2000 }, (_, i) => [
      `fi_bulk${i}`, owner.id, group.id, "name", "text/plain", 1, "iv", "old-key", "0".repeat(64),
    ]);
    await h.query(
      "INSERT INTO files (id, owner_id, group_id, encrypted_name, mime_type, size, iv, encrypted_key, sha256) VALUES ?",
      [rows],
    );
    const files = h.expectStatus(await api.get(`/files?groupId=${group.id}`, { token: owner.token }), 200);
    const body = {
      ...complete(),
      keyVersion: 3,
      fileKeys: files.map((file) => ({ fileId: file.id, encryptedKey: "k".repeat(80) })),
    };
    h.expectEqual(
      h.expectStatus(await rotate(owner, body), 200),
      { keyVersion: 3, needsRotation: false },
      "the result of the rotation",
    );
  });

  it("refuses large requests everywhere else (413)", async () => {
    const json = { encryptedName: "n".repeat(200 * 1024), keyVersion: 3 };
    h.expectStatus(await api.patch(`/groups/${group.id}`, { token: owner.token, json }), 413);
  });

  it("refuses a large rotation without a token (401)", async () => {
    const json = { encryptedName: "n".repeat(200 * 1024) };
    h.expectStatus(await api.put(`/groups/${group.id}/keys`, { json }), 401);
  });
});
