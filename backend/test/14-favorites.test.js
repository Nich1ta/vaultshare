/*
 * Favorites: starring personal and group files, the list of all my favorites,
 * and the rule that a star is private: other members never see it, and it
 * never gives access to a file.
 */
const { describe, it, before, after } = require("node:test");
const h = require("./helpers");

describe("Favorites", () => {
  let server;
  let api;
  let owner;
  let friend;
  let stranger;
  let group;
  let personal;
  let shared;

  const star = (user, file) => api.put(`/files/${file.id}/favorite`, { token: user.token });
  const unstar = (user, file) => api.delete(`/files/${file.id}/favorite`, { token: user.token });
  const details = async (user, file) =>
    h.expectStatus(await api.get(`/files/${file.id}`, { token: user.token }), 200);
  const favoriteIds = async (user) =>
    h.expectStatus(await api.get("/files/favorites", { token: user.token }), 200).map((file) => file.id);
  const storedStars = async (file) =>
    (await h.query("SELECT user_id FROM favorites WHERE file_id = ?", [file.id])).length;

  before(async () => {
    await h.resetDatabase();
    server = await h.startServer();
    api = h.createClient(server.url);
    owner = await h.createUser(api, "Owner");
    friend = await h.createUser(api, "Friend");
    stranger = await h.createUser(api, "Stranger");
    group = await h.createGroup(api, owner);
    await h.addMember(api, group.id, owner, friend, "read-only");
    personal = h.expectStatus(await h.upload(api, owner), 201);
    shared = h.expectStatus(await h.upload(api, owner, { groupId: group.id, keyVersion: 1 }), 201);
  });

  after(() => server?.stop());

  describe("Star and unstar", () => {
    it("a new file is not a favorite, and the list starts empty", async () => {
      h.expectEqual(personal.favorite, false, "the star in the upload's answer");
      h.expectEqual((await details(owner, personal)).favorite, false, "the star of a new file");
      h.expectEqual(await favoriteIds(owner), [], "the favorites");
    });

    it("stars a personal file, and the vault list shows it", async () => {
      h.expectStatus(await star(owner, personal), 204);
      const files = h.expectStatus(await api.get("/files", { token: owner.token }), 200);
      h.expectEqual(files.map((file) => file.favorite), [true], "the stars in the vault");
    });

    it("starring twice changes nothing", async () => {
      h.expectStatus(await star(owner, personal), 204);
      h.expectEqual(await favoriteIds(owner), [personal.id], "the favorites");
    });

    it("lists personal and group favorites together, the latest star first", async () => {
      h.expectStatus(await star(owner, shared), 204);
      h.expectEqual(await favoriteIds(owner), [shared.id, personal.id], "the favorites");
    });

    it("returns what the browser needs to decrypt a favorite", async () => {
      const [file] = h.expectStatus(await api.get("/files/favorites", { token: owner.token }), 200);
      h.expectEqual(file, await details(owner, shared), "the file in the favorites list");
    });

    it("renaming a file keeps its star", async () => {
      const res = await api.patch(`/files/${personal.id}`, {
        token: owner.token,
        json: { encryptedName: "bmV3LnBkZg==" },
      });
      h.expectEqual(h.expectStatus(res, 200).favorite, true, "the star after renaming");
    });

    it("removes a star, and removing it twice changes nothing", async () => {
      h.expectStatus(await unstar(owner, personal), 204);
      h.expectStatus(await unstar(owner, personal), 204);
      h.expectEqual(await favoriteIds(owner), [shared.id], "the favorites");
    });
  });

  describe("Privacy and access", () => {
    it("another member doesn't see my star", async () => {
      const res = await api.get(`/files?groupId=${group.id}`, { token: friend.token });
      h.expectEqual(h.expectStatus(res, 200).map((file) => file.favorite), [false], "the stars another member sees");
      h.expectEqual(await favoriteIds(friend), [], "another member's favorites");
    });

    it("a star leaves no trace in the group's activity", async () => {
      const res = await api.get(`/groups/${group.id}/activity`, { token: friend.token });
      const uploads = h.expectStatus(res, 200).filter((event) => event.details?.fileId === shared.id);
      h.expectEqual(uploads.map((event) => event.action), ["file_uploaded"], "the events about the file");
    });

    it("a read-only member can star a group file, without touching other stars", async () => {
      h.expectStatus(await star(friend, shared), 204);
      h.expectStatus(await unstar(friend, shared), 204);
      h.expectEqual(await favoriteIds(owner), [shared.id], "the owner's favorites");
    });

    it("someone without access can't star or unstar a file (404)", async () => {
      h.expectStatus(await star(stranger, personal), 404);
      h.expectStatus(await star(stranger, shared), 404);
      h.expectStatus(await unstar(stranger, shared), 404);
      h.expectStatus(await star(friend, personal), 404);
    });

    it("a member still waiting for the key can't star a file (404)", async () => {
      const waiting = await h.createUser(api, "Waiting");
      await h.join(api, group.id, owner, waiting);
      h.expectStatus(await star(waiting, shared), 404);
    });

    it("a file that doesn't exist can't be starred (404)", async () => {
      h.expectStatus(await star(owner, { id: "fi_000000000000" }), 404);
    });

    it("needs a valid token (401)", async () => {
      h.expectStatus(await api.get("/files/favorites"), 401);
      h.expectStatus(await api.put(`/files/${personal.id}/favorite`), 401);
      h.expectStatus(await api.delete(`/files/${personal.id}/favorite`), 401);
    });
  });

  describe("When files or members go away", () => {
    it("a removed member loses their stars in the group, but keeps the personal ones", async () => {
      const own = h.expectStatus(await h.upload(api, friend), 201);
      h.expectStatus(await star(friend, own), 204);
      h.expectStatus(await star(friend, shared), 204);
      const res = await api.delete(`/groups/${group.id}/members/${friend.id}`, { token: owner.token });
      h.expectStatus(res, 204);
      h.expectEqual(await favoriteIds(friend), [own.id], "the favorites after leaving the group");
      h.expectEqual(await storedStars(shared), 1, "the stars left on the group file");
    });

    it("coming back to the group doesn't bring old stars back", async () => {
      await h.addMember(api, group.id, owner, friend);
      h.expectEqual((await details(friend, shared)).favorite, false, "the star after coming back");
    });

    it("deleting a file deletes its stars", async () => {
      h.expectStatus(await star(owner, personal), 204);
      h.expectStatus(await api.delete(`/files/${personal.id}`, { token: owner.token }), 204);
      h.expectEqual(await favoriteIds(owner), [shared.id], "the favorites");
      h.expectEqual(await storedStars(personal), 0, "the stars left in the database");
    });

    it("deleting a folder deletes the stars of the files inside", async () => {
      const folder = h.expectStatus(
        await api.post("/folders", { token: owner.token, json: { encryptedName: "Zm9sZGVy" } }),
        201,
      );
      const inside = h.expectStatus(await h.upload(api, owner, { folderId: folder.id }), 201);
      h.expectStatus(await star(owner, inside), 204);
      h.expectStatus(await api.delete(`/folders/${folder.id}`, { token: owner.token }), 204);
      h.expectEqual(await favoriteIds(owner), [shared.id], "the favorites");
    });

    it("deleting the group deletes the stars on its files", async () => {
      h.expectStatus(await api.delete(`/groups/${group.id}`, { token: owner.token }), 204);
      h.expectEqual(await favoriteIds(owner), [], "the favorites");
      h.expectEqual(await storedStars(shared), 0, "the stars left in the database");
    });
  });
});
