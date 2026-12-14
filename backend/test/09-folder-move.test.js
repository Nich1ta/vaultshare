/*
 * Moving folders: a folder moves with everything inside it, can go back to the
 * top level, and can never end up inside itself or one of its own subfolders.
 * Destinations must belong to the same user.
 */
const { describe, it, before, after } = require("node:test");
const h = require("./helpers");

describe("Folder moves", () => {
  let server;
  let api;
  let owner;
  let stranger;
  let a;
  let b;
  let c;
  let d;
  let foreign;
  let file;

  const folder = (user, encryptedName, parentId = null) =>
    api.post("/folders", { token: user.token, json: { encryptedName, parentId } }).then((res) => h.expectStatus(res, 201));
  const move = (id, json, user = owner) => api.patch(`/folders/${id}`, { token: user.token, json });
  const children = async (parentId) => {
    const query = parentId ? `?parentId=${parentId}` : "";
    const list = h.expectStatus(await api.get(`/folders${query}`, { token: owner.token }), 200);
    return list.map((f) => f.id).sort();
  };

  before(async () => {
    await h.resetDatabase();
    server = await h.startServer();
    api = h.createClient(server.url);
    owner = await h.createUser(api, "Mover");
    stranger = await h.createUser(api, "Stranger");
    a = await folder(owner, "QQ==");
    b = await folder(owner, "Qg==", a.id);
    c = await folder(owner, "Qw==", b.id);
    d = await folder(owner, "RA==");
    foreign = await folder(stranger, "Rg==");
    file = h.expectStatus(await h.upload(api, owner, { folderId: c.id }), 201);
  });

  after(() => server?.stop());

  it("moves a folder together with its subfolders and files", async () => {
    const moved = h.expectStatus(await move(b.id, { parentId: d.id }), 200);
    h.expectEqual(moved.parentId, d.id, "the new parent of the moved folder");
    h.expectEqual(await children(d.id), [b.id], "the folders inside the destination");
    h.expectEqual(await children(a.id), [], "the folders left in the old parent");
    h.expectEqual(await children(b.id), [c.id], "the subfolders that came along");
    const files = h.expectStatus(await api.get(`/files?folderId=${c.id}`, { token: owner.token }), 200);
    h.expectEqual(files.map((f) => f.id), [file.id], "the files that came along");
  });

  it("moves a folder back to the top level (parentId null)", async () => {
    h.expectEqual(h.expectStatus(await move(b.id, { parentId: null }), 200).parentId, null, "the new parent");
    h.expectEqual(await children(null), [a.id, b.id, d.id].sort(), "the top-level folders");
  });

  it("refuses to move a folder into itself (400)", async () => {
    h.expectStatus(await move(b.id, { parentId: b.id }), 400);
  });

  it("refuses to move a folder into its own subfolder, at any depth (400)", async () => {
    h.expectStatus(await move(b.id, { parentId: a.id }), 200);
    h.expectStatus(await move(b.id, { parentId: c.id }), 400);
    h.expectStatus(await move(a.id, { parentId: c.id }), 400);
    h.expectEqual(await children(a.id), [b.id], "the tree after the refused moves");
  });

  it("refuses a destination that belongs to someone else or doesn't exist (404)", async () => {
    h.expectStatus(await move(b.id, { parentId: foreign.id }), 404);
    h.expectStatus(await move(b.id, { parentId: "fo_000000000000" }), 404);
  });

  it("doesn't let other users move the folder (404)", async () => {
    h.expectStatus(await move(b.id, { parentId: null }, stranger), 404);
    h.expectStatus(await move(b.id, { parentId: foreign.id }, stranger), 404);
  });

  it("renames and moves in the same request", async () => {
    const res = h.expectStatus(await move(b.id, { encryptedName: "Qmlz", parentId: d.id }), 200);
    h.expectEqual([res.encryptedName, res.parentId], ["Qmlz", d.id], "the new name and parent");
  });

  it("refuses an invalid parentId or a request with nothing to change (400)", async () => {
    h.expectStatus(await move(b.id, { parentId: 42 }), 400);
    h.expectStatus(await move(b.id, {}), 400);
  });
});
