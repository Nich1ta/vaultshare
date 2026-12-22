/*
 * Activity page: the events of all my groups merged in one list, and the
 * security log of my account (logins, failed attempts, password changes),
 * which nobody else can read.
 */
const { describe, it, before, after } = require("node:test");
const h = require("./helpers");

const CHROME_MAC =
  "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Safari/537.36";
const SAFARI_IPHONE =
  "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1";

describe("Activity page", () => {
  let server;
  let api;

  before(async () => {
    await h.resetDatabase();
    server = await h.startServer();
    api = h.createClient(server.url);
  });

  after(() => server?.stop());

  describe("Groups tab", () => {
    let owner;
    let friend;
    let stranger;
    let first;
    let second;

    const events = async (user) =>
      h.expectStatus(await api.get("/activity/groups", { token: user.token }), 200);
    const groupsIn = (list) => new Set(list.map((event) => event.groupId));

    before(async () => {
      owner = await h.createUser(api, "Owner");
      friend = await h.createUser(api, "Friend");
      stranger = await h.createUser(api, "Stranger");
      first = await h.createGroup(api, owner);
      second = await h.createGroup(api, owner);
      await h.addMember(api, first.id, owner, friend);
    });

    it("merges the events of all my groups, newest first", async () => {
      const list = await events(owner);
      h.expectEqual(groupsIn(list), new Set([first.id, second.id]), "the groups in the list");
      const times = list.map((event) => event.createdAt);
      h.expectEqual(times, [...times].sort().reverse(), "the order of the events");
    });

    it("says who did what, and to whom", async () => {
      const sent = (await events(owner)).find((event) => event.action === "key_sent");
      h.expectEqual([sent.actorName, sent.targetName], ["Owner", "Friend"], "the people in the event");
    });

    it("never shows events of groups I'm not in", async () => {
      h.expectEqual(groupsIn(await events(friend)), new Set([first.id]), "the groups a member of one group sees");
      h.expectEqual(await events(stranger), [], "the events someone without groups sees");
    });

    it("hides a group's events after I leave it", async () => {
      h.expectStatus(await api.delete(`/groups/${first.id}/members/${friend.id}`, { token: friend.token }), 204);
      h.expectEqual(await events(friend), [], "the events after leaving");
    });

    it("records the key handover once, even when two requests arrive together", async () => {
      await h.join(api, second.id, owner, stranger);
      const send = () =>
        api.patch(`/groups/${second.id}/members/${stranger.id}`, {
          token: owner.token,
          json: { encryptedGroupKey: "key-Stranger" },
        });
      const statuses = (await Promise.all([send(), send(), send(), send()])).map((res) => res.status).sort();
      h.expectEqual(statuses, [200, 409, 409, 409], "the status codes");
      const sent = (await events(owner)).filter(
        (event) => event.action === "key_sent" && event.groupId === second.id,
      );
      h.expectEqual(sent.length, 1, "the number of recorded handovers");
    });

    it("needs a valid token (401)", async () => {
      h.expectStatus(await api.get("/activity/groups"), 401);
    });
  });

  describe("Security tab", () => {
    let user;
    let other;

    const events = async (token) => h.expectStatus(await api.get("/activity/security", { token }), 200);
    const actions = async (token) => (await events(token)).map((event) => event.action);

    async function waitForEvent(token, action) {
      for (let attempt = 0; attempt < 40; attempt++) {
        const found = (await events(token)).find((event) => event.action === action);
        if (found) return found;
        await new Promise((resolve) => setTimeout(resolve, 50));
      }
      return h.expectTrue(false, `the log should contain "${action}"`, await actions(token));
    }

    before(async () => {
      user = await h.createUser(api, "Nichita");
      other = await h.createUser(api, "Other");
    });

    it("records the sign-up and the login, newest first", async () => {
      h.expectEqual(await actions(user.token), ["login", "account_created"], "the events of a new account");
    });

    it("shows a short device label, never the full browser string", async () => {
      const json = { email: user.email, loginKey: user.loginKey };
      for (const [agent, label] of [
        [CHROME_MAC, "Chrome on macOS"],
        [SAFARI_IPHONE, "Safari on iOS"],
        ["something unusual", null],
      ]) {
        h.expectStatus(await api.post("/auth/login", { json, headers: { "User-Agent": agent } }), 200);
        const [latest] = await events(user.token);
        h.expectEqual([latest.action, latest.device], ["login", label], "the latest event");
        h.expectEqual(Object.keys(latest).sort(), ["action", "createdAt", "device", "id"], "the fields of an event");
      }
    });

    it("records a login with the wrong password", async () => {
      const json = { email: user.email, loginKey: "wrong" };
      h.expectStatus(await api.post("/auth/login", { json, headers: { "User-Agent": CHROME_MAC } }), 401);
      const failed = await waitForEvent(user.token, "login_failed");
      h.expectEqual(failed.device, "Chrome on macOS", "the device of the failed attempt");
    });

    it("answers the same for an unknown email, and records nothing", async () => {
      const count = async () => (await h.query("SELECT COUNT(*) AS n FROM security_events"))[0].n;
      const before = await count();
      const json = { email: "nobody@example.com", loginKey: "wrong" };
      const body = h.expectStatus(await api.post("/auth/login", { json }), 401);
      h.expectEqual(body.error, "Invalid email or password", "the error message");
      await new Promise((resolve) => setTimeout(resolve, 200));
      h.expectEqual(await count(), before, "the number of recorded events");
    });

    it("records a wrong recovery key", async () => {
      const json = { email: user.email, recoveryLoginKey: "wrong" };
      h.expectStatus(await api.post("/auth/recover/start", { json }), 401);
      await waitForEvent(user.token, "recovery_failed");
    });

    it("records a password change", async () => {
      const res = await api.post("/auth/password", {
        token: user.token,
        json: {
          currentLoginKey: user.loginKey,
          newLoginKey: "login-new",
          newKeySalt: "salt-new",
          newEncryptedPrivateKey: "private-key-new",
        },
      });
      user.token = h.expectStatus(res, 200).token;
      h.expectEqual((await actions(user.token))[0], "password_changed", "the latest event");
    });

    it("records a password reset with the recovery key", async () => {
      const res = await api.post("/auth/recover/finish", {
        json: {
          email: user.email,
          recoveryLoginKey: user.recoveryLoginKey,
          newLoginKey: "login-reset",
          newKeySalt: "salt-reset",
          newEncryptedPrivateKey: "private-key-reset",
          newRecoveryLoginKey: "recovery-reset",
          newRecoveryEncryptedPrivateKey: "recovery-private-key-reset",
        },
      });
      h.expectStatus(res, 204);
      user.token = await h.login(api, user.email, "login-reset");
      h.expectEqual((await actions(user.token)).slice(0, 2), ["login", "password_reset"], "the latest events");
    });

    it("records logging out from every device", async () => {
      h.expectStatus(await api.post("/auth/logout-all", { token: user.token }), 204);
      user.token = await h.login(api, user.email, "login-reset");
      h.expectEqual((await actions(user.token)).slice(0, 2), ["login", "logout_all"], "the latest events");
    });

    it("shows only my own events", async () => {
      h.expectEqual(await actions(other.token), ["login", "account_created"], "the events another user sees");
    });

    it("deletes events older than 90 days", async () => {
      await h.query(
        "INSERT INTO security_events (id, user_id, action, created_at) VALUES ('sec_old', ?, 'login', NOW() - INTERVAL 91 DAY), ('sec_recent', ?, 'login', NOW() - INTERVAL 89 DAY)",
        [other.id, other.id],
      );
      other.token = await h.login(api, other.email, other.loginKey);
      const ids = (await events(other.token)).map((event) => event.id);
      h.expectEqual([ids.includes("sec_old"), ids.includes("sec_recent")], [false, true], "which old events are left");
    });

    it("deleting the account deletes its log", async () => {
      h.expectStatus(await api.delete("/auth/me", { token: other.token, json: { loginKey: other.loginKey } }), 204);
      const rows = await h.query("SELECT id FROM security_events WHERE user_id = ?", [other.id]);
      h.expectEqual(rows.length, 0, "the events left in the database");
    });

    it("needs a valid token (401)", async () => {
      h.expectStatus(await api.get("/activity/security"), 401);
    });
  });
});
