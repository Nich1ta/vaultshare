/*
 * Files: encrypted upload with the integrity check, quota, listing, download,
 * moving, renaming, tags and deleting, and access by other users.
 */
const { describe, it, before, after } = require("node:test");
const h = require("./helpers");

describe("Files", () => {
  let server;
  let api;
  let owner;
  let stranger;
  let file;
  let folder;

  before(async () => {
    await h.resetDatabase();
    server = await h.startServer();
    api = h.createClient(server.url);
    owner = await h.createUser(api, "Files");
    stranger = await h.createUser(api, "Stranger");
  });

  after(() => server?.stop());

  describe("Upload", () => {
    it("uploads an encrypted file and stores it on disk under its id", async () => {
      file = h.expectStatus(await h.upload(api, owner), 201);
      h.expectEqual(file.size, h.SAMPLE.length, "the size of the stored file");
      h.expectEqual(server.storedFiles(), [file.id], "the files on disk");
    });

    it("charges the file's size to the uploader's quota", async () => {
      h.expectEqual((await h.profile(api, owner)).storageUsed, h.SAMPLE.length, "the storage used");
    });

    it("refuses a file whose SHA-256 doesn't match, and keeps nothing of it (400)", async () => {
      const body = h.expectStatus(await h.upload(api, owner, { sha256: "0".repeat(64) }), 400);
      h.expectEqual(body.error, "Hash mismatch", "the error message");
      h.expectEqual(server.storedFiles(), [file.id], "the files on disk");
    });

    it("refuses an upload without the file (400)", async () => {
      const form = new FormData();
      form.append("metadata", "{}");
      h.expectStatus(await api.post("/files", { token: owner.token, form }), 400);
    });

    it("refuses metadata that is not valid JSON (400)", async () => {
      const form = new FormData();
      form.append("file", new Blob([h.SAMPLE]), "file.bin");
      form.append("metadata", "{bad json");
      h.expectStatus(await api.post("/files", { token: owner.token, form }), 400);
      h.expectEqual(server.storedFiles(), [file.id], "the files on disk");
    });

    it("refuses a file in a folder and in a group at the same time (400)", async () => {
      const res = await h.upload(api, owner, { folderId: "fo_000000000000", groupId: "g_000000000000", keyVersion: 1 });
      h.expectStatus(res, 400);
    });

    it("refuses an upload into another user's folder (404)", async () => {
      const theirs = h.expectStatus(await api.post("/folders", { token: stranger.token, json: { encryptedName: "VGhlaXJz" } }), 201);
      h.expectStatus(await h.upload(api, owner, { folderId: theirs.id }), 404);
      h.expectEqual(server.storedFiles(), [file.id], "the files on disk");
    });

    it("refuses files larger than 100 MB, and keeps nothing of them (413)", async () => {
      const big = Buffer.alloc(101 * 1024 * 1024, 1);
      h.expectStatus(await h.upload(api, owner, { content: big }), 413);
      h.expectEqual(server.storedFiles(), [file.id], "the files on disk");
    });
  });

  describe("Reading", () => {
    it("lists the user's files", async () => {
      const list = h.expectStatus(await api.get("/files", { token: owner.token }), 200);
      h.expectEqual(list.map((f) => f.id), [file.id], "the user's files");
    });

    it("downloads exactly the bytes that were uploaded, as raw data", async () => {
      const res = await api.get(`/files/${file.id}/content`, { token: owner.token });
      h.expectStatus(res, 200);
      h.expectEqual(h.sha256(res.bytes), h.sha256(h.SAMPLE), "the SHA-256 of the downloaded bytes");
      const type = res.headers.get("content-type") || "";
      h.expectTrue(type.startsWith("application/octet-stream"), "the download should be sent as raw bytes", type);
      h.expectEqual(res.headers.get("x-content-type-options"), "nosniff", "the X-Content-Type-Options header");
    });

    it("doesn't let another user read, download, change or delete the file (404)", async () => {
      h.expectStatus(await api.get(`/files/${file.id}`, { token: stranger.token }), 404);
      h.expectStatus(await api.get(`/files/${file.id}/content`, { token: stranger.token }), 404);
      h.expectStatus(await api.patch(`/files/${file.id}`, { token: stranger.token, json: { encryptedName: "aGFja2Vk" } }), 404);
      h.expectStatus(await api.delete(`/files/${file.id}`, { token: stranger.token }), 404);
    });
  });

  describe("Changes", () => {
    it("moves a file into a folder", async () => {
      folder = h.expectStatus(await api.post("/folders", { token: owner.token, json: { encryptedName: "VW5p" } }), 201);
      const res = await api.patch(`/files/${file.id}`, { token: owner.token, json: { folderId: folder.id } });
      h.expectEqual(h.expectStatus(res, 200).folderId, folder.id, "the folder of the file");
      const top = h.expectStatus(await api.get("/files", { token: owner.token }), 200);
      h.expectEqual(top, [], "the files at the top level");
      const inside = h.expectStatus(await api.get(`/files?folderId=${folder.id}`, { token: owner.token }), 200);
      h.expectEqual(inside.map((f) => f.id), [file.id], "the files in the folder");
    });

    it("renames a file and changes its tags in one request", async () => {
      const res = await api.patch(`/files/${file.id}`, {
        token: owner.token,
        json: { encryptedName: "UmVuYW1lZA==", encryptedTags: "WyJleGFtIl0=" },
      });
      const body = h.expectStatus(res, 200);
      h.expectEqual([body.encryptedName, body.encryptedTags], ["UmVuYW1lZA==", "WyJleGFtIl0="], "the new name and tags");
    });

    it("moves the file back to the top level and removes its tags", async () => {
      const res = await api.patch(`/files/${file.id}`, { token: owner.token, json: { folderId: null, encryptedTags: null } });
      const body = h.expectStatus(res, 200);
      h.expectEqual([body.folderId, body.encryptedTags], [null, null], "the folder and tags");
    });

    it("refuses an empty change (400)", async () => {
      h.expectStatus(await api.patch(`/files/${file.id}`, { token: owner.token, json: {} }), 400);
    });

    it("refuses to move a file into another user's folder (404)", async () => {
      const theirs = h.expectStatus(await api.get("/folders", { token: stranger.token }), 200)[0];
      h.expectStatus(await api.patch(`/files/${file.id}`, { token: owner.token, json: { folderId: theirs.id } }), 404);
    });
  });

  describe("Delete", () => {
    it("deletes a file, removes it from disk and frees the space", async () => {
      h.expectStatus(await api.delete(`/files/${file.id}`, { token: owner.token }), 204);
      h.expectEqual(server.storedFiles(), [], "the files on disk");
      h.expectEqual((await h.profile(api, owner)).storageUsed, 0, "the storage used");
      h.expectStatus(await api.get(`/files/${file.id}`, { token: owner.token }), 404);
    });
  });
});
