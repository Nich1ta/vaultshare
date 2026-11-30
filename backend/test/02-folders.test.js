/*
 * Folders: creating, listing, renaming and deleting folders, encrypted names,
 * and making sure other users can never see or touch them.
 */
const { describe, it, before, after } = require("node:test");
const h = require("./helpers");

describe("Folders", () => {
  let server;
  let api;
  let owner;
  let stranger;
  let top;
  let sub;

  before(async () => {
    await h.resetDatabase();
    server = await h.startServer();
    api = h.createClient(server.url);
    owner = await h.createUser(api, "Folders");
    stranger = await h.createUser(api, "Stranger");
  });

  after(() => server?.stop());

  it("creates a folder with an encrypted name", async () => {
    const res = await api.post("/folders", { token: owner.token, json: { encryptedName: "VW5p" } });
    top = h.expectStatus(res, 201);
    h.expectEqual([top.encryptedName, top.parentId], ["VW5p", null], "the name and parent of the new folder");
  });

  it("refuses a plain-text name (400)", async () => {
    const res = await api.post("/folders", { token: owner.token, json: { name: "University" } });
    h.expectStatus(res, 400);
  });

  it("creates a subfolder inside a folder", async () => {
    const res = await api.post("/folders", { token: owner.token, json: { encryptedName: "U3Vi", parentId: top.id } });
    sub = h.expectStatus(res, 201);
    h.expectEqual(sub.parentId, top.id, "the parent of the subfolder");
  });

  it("lists only the top-level folders when no parent is given", async () => {
    const list = h.expectStatus(await api.get("/folders", { token: owner.token }), 200);
    h.expectEqual(list.map((f) => f.id), [top.id], "the top-level folders");
  });

  it("lists the subfolders of a folder", async () => {
    const list = h.expectStatus(await api.get(`/folders?parentId=${top.id}`, { token: owner.token }), 200);
    h.expectEqual(list.map((f) => f.id), [sub.id], "the subfolders");
  });

  it("refuses a parentId that is not a single value (400)", async () => {
    h.expectStatus(await api.get("/folders?parentId=a&parentId=b", { token: owner.token }), 400);
  });

  it("renames a folder", async () => {
    const res = await api.patch(`/folders/${top.id}`, { token: owner.token, json: { encryptedName: "UmVuYW1lZA==" } });
    h.expectEqual(h.expectStatus(res, 200).encryptedName, "UmVuYW1lZA==", "the new encrypted name");
  });

  it("hides the folders from other users", async () => {
    const list = h.expectStatus(await api.get("/folders", { token: stranger.token }), 200);
    h.expectEqual(list, [], "the folders another user can see");
  });

  it("doesn't let other users rename, delete or add subfolders to them (404)", async () => {
    h.expectStatus(await api.patch(`/folders/${top.id}`, { token: stranger.token, json: { encryptedName: "aGFja2Vk" } }), 404);
    h.expectStatus(await api.post("/folders", { token: stranger.token, json: { encryptedName: "aW4=", parentId: top.id } }), 404);
    h.expectStatus(await api.delete(`/folders/${top.id}`, { token: stranger.token }), 404);
  });

  it("deleting a folder also deletes its subfolders and their files, and frees the space", async () => {
    const file = h.expectStatus(await h.upload(api, owner, { folderId: sub.id }), 201);
    h.expectEqual(server.storedFiles(), [file.id], "the files on disk before the delete");
    h.expectEqual((await h.profile(api, owner)).storageUsed, file.size, "the storage used before the delete");

    h.expectStatus(await api.delete(`/folders/${top.id}`, { token: owner.token }), 204);

    h.expectEqual(server.storedFiles(), [], "the files on disk after the delete");
    h.expectEqual((await h.profile(api, owner)).storageUsed, 0, "the storage used after the delete");
    h.expectEqual(h.expectStatus(await api.get("/folders", { token: owner.token }), 200), [], "the folders left");
    h.expectStatus(await api.get(`/files/${file.id}`, { token: owner.token }), 404);
  });
});
