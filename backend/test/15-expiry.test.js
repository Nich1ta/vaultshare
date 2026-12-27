/*
 * Expiry dates: setting, changing and removing the encrypted date of personal
 * and group files, who is allowed to, and the list of files that have one.
 */
const { describe, it, before, after } = require("node:test");
const h = require("./helpers");

const DATE = "ZW5jcnlwdGVkLWRhdGU=";
const NEW_DATE = "YW5vdGhlci1kYXRl";

describe("Expiry dates", () => {
  let server;
  let api;
  let owner;
  let member;
  let reader;
  let stranger;
  let group;
  let personal;
  let shared;

  const setExpiry = (user, file, encryptedExpiry) =>
    api.patch(`/files/${file.id}`, { token: user.token, json: { encryptedExpiry } });
  const expiring = async (user) =>
    h
      .expectStatus(await api.get("/files/expiring", { token: user.token }), 200)
      .map((file) => [file.id, file.encryptedExpiry]);

  before(async () => {
    await h.resetDatabase();
    server = await h.startServer();
    api = h.createClient(server.url);
    owner = await h.createUser(api, "Owner");
    member = await h.createUser(api, "Member");
    reader = await h.createUser(api, "Reader");
    stranger = await h.createUser(api, "Stranger");
    group = await h.createGroup(api, owner);
    await h.addMember(api, group.id, owner, member);
    await h.addMember(api, group.id, owner, reader, "read-only");
    personal = h.expectStatus(await h.upload(api, owner), 201);
    shared = h.expectStatus(await h.upload(api, owner, { groupId: group.id, keyVersion: 1 }), 201);
  });

  after(() => server?.stop());

  describe("Setting the date", () => {
    it("a new file has no expiry date, and the list starts empty", async () => {
      h.expectEqual(personal.encryptedExpiry, null, "the date of a new file");
      h.expectEqual(await expiring(owner), [], "the files with a date");
    });

    it("sets a date, and changes nothing else in the file", async () => {
      const body = h.expectStatus(await setExpiry(owner, personal, DATE), 200);
      h.expectEqual(
        [body.encryptedExpiry, body.encryptedName, body.encryptedTags],
        [DATE, personal.encryptedName, null],
        "the file after setting the date",
      );
      h.expectEqual(await expiring(owner), [[personal.id, DATE]], "the files with a date");
    });

    it("changes the date", async () => {
      h.expectStatus(await setExpiry(owner, personal, NEW_DATE), 200);
      h.expectEqual(await expiring(owner), [[personal.id, NEW_DATE]], "the files with a date");
    });

    it("renaming a file keeps its date", async () => {
      const res = await api.patch(`/files/${personal.id}`, {
        token: owner.token,
        json: { encryptedName: "bmV3LnBkZg==" },
      });
      h.expectEqual(h.expectStatus(res, 200).encryptedExpiry, NEW_DATE, "the date after renaming");
    });

    it("null removes the date, and the file is still there", async () => {
      h.expectStatus(await setExpiry(owner, personal, null), 200);
      h.expectEqual(await expiring(owner), [], "the files with a date");
      h.expectStatus(await api.get(`/files/${personal.id}`, { token: owner.token }), 200);
    });

    it("a file can be uploaded with its date", async () => {
      const file = h.expectStatus(await h.upload(api, owner, { encryptedExpiry: DATE }), 201);
      h.expectEqual(file.encryptedExpiry, DATE, "the date in the upload's answer");
      h.expectEqual(await expiring(owner), [[file.id, DATE]], "the files with a date");
      h.expectStatus(await api.delete(`/files/${file.id}`, { token: owner.token }), 204);
      h.expectEqual(await expiring(owner), [], "the files with a date after deleting it");
    });

    it("refuses dates that are empty, too long or not text (400)", async () => {
      for (const value of ["", "x".repeat(256), 20270315, { date: DATE }]) {
        h.expectStatus(await setExpiry(owner, personal, value), 400);
      }
      h.expectStatus(await h.upload(api, owner, { encryptedExpiry: "x".repeat(256) }), 400);
    });
  });

  describe("Groups and access", () => {
    it("every active member sees the date of a group file", async () => {
      h.expectStatus(await setExpiry(owner, shared, DATE), 200);
      for (const user of [owner, member, reader]) {
        h.expectEqual(await expiring(user), [[shared.id, DATE]], `the files with a date for ${user.name}`);
      }
    });

    it("only the uploader, an admin or the owner can change it (403)", async () => {
      h.expectStatus(await setExpiry(member, shared, NEW_DATE), 403);
      h.expectStatus(await setExpiry(reader, shared, null), 403);
      const own = h.expectStatus(await h.upload(api, member, { groupId: group.id, keyVersion: 1 }), 201);
      h.expectStatus(await setExpiry(member, own, DATE), 200);
      h.expectStatus(await setExpiry(owner, own, null), 200);
    });

    it("someone without access can't see or set a date (404)", async () => {
      h.expectEqual(await expiring(stranger), [], "the files with a date for a stranger");
      h.expectStatus(await setExpiry(stranger, shared, DATE), 404);
      h.expectStatus(await setExpiry(member, personal, DATE), 404);
    });

    it("a personal file with a date is listed only for its owner", async () => {
      h.expectStatus(await setExpiry(owner, personal, DATE), 200);
      h.expectEqual((await expiring(owner)).map(([id]) => id).sort(), [personal.id, shared.id].sort(), "the owner's list");
      h.expectEqual(await expiring(member), [[shared.id, DATE]], "the member's list");
    });

    it("a member still waiting for the key doesn't see the group's files", async () => {
      const waiting = await h.createUser(api, "Waiting");
      await h.join(api, group.id, owner, waiting);
      h.expectEqual(await expiring(waiting), [], "the files with a date");
    });

    it("a removed member no longer sees them", async () => {
      const res = await api.delete(`/groups/${group.id}/members/${reader.id}`, { token: owner.token });
      h.expectStatus(res, 204);
      h.expectEqual(await expiring(reader), [], "the files with a date");
    });

    it("needs a valid token (401)", async () => {
      h.expectStatus(await api.get("/files/expiring"), 401);
    });
  });
});
