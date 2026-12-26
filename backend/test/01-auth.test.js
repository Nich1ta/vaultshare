/*
 * Auth: registration, login, tokens, password change, logging out everywhere,
 * account recovery, and the general behaviour of the server.
 */
const { describe, it, before, after } = require("node:test");
const h = require("./helpers");

function base64url(value) {
  return Buffer.from(JSON.stringify(value)).toString("base64url");
}

describe("Auth", () => {
  let server;
  let api;

  before(async () => {
    await h.resetDatabase();
    server = await h.startServer();
    api = h.createClient(server.url);
  });

  after(() => server?.stop());

  describe("Registration and login", () => {
    let nichita;

    it("registers an account and stores the email in lowercase", async () => {
      const data = { ...h.registration("Nichita"), email: "Nichita@Example.com" };
      const body = h.expectStatus(await api.post("/auth/register", { json: data }), 201);
      h.expectEqual(body.email, "nichita@example.com", "the email saved for the new account");
      nichita = { ...data, email: body.email, id: body.id };
    });

    it("refuses a second account with the same email, even with different capitals (409)", async () => {
      const data = { ...h.registration("Nichita"), email: "NICHITA@example.com" };
      h.expectStatus(await api.post("/auth/register", { json: data }), 409);
    });

    it("refuses a registration with a missing field (400)", async () => {
      const { recoveryLoginKey, ...data } = h.registration("Incomplete");
      h.expectStatus(await api.post("/auth/register", { json: data }), 400);
    });

    it("refuses fields that are not text (400)", async () => {
      const data = { ...h.registration("Weird"), email: { email: 1 } };
      h.expectStatus(await api.post("/auth/register", { json: data }), 400);
    });

    it("refuses a body that is not valid JSON (400)", async () => {
      const body = h.expectStatus(await api.post("/auth/login", { raw: "{bad json" }), 400);
      h.expectEqual(body.error, "Invalid JSON", "the error message");
    });

    it("logs in with the right key and returns a token, the user and their encrypted keys", async () => {
      const res = await api.post("/auth/login", { json: { email: nichita.email, loginKey: nichita.loginKey } });
      const body = h.expectStatus(res, 200);
      h.expectTrue(
        typeof body.token === "string" && body.token.split(".").length === 3,
        "the answer should contain a JWT token",
        body.token,
      );
      h.expectEqual(body.user.id, nichita.id, "the id of the logged-in user");
      h.expectEqual(body.keySalt, nichita.keySalt, "the key salt");
      h.expectEqual(body.encryptedPrivateKey, nichita.encryptedPrivateKey, "the encrypted private key");
    });

    it("accepts the email with different capitals at login", async () => {
      const res = await api.post("/auth/login", { json: { email: "NICHITA@EXAMPLE.COM", loginKey: nichita.loginKey } });
      h.expectStatus(res, 200);
    });

    it("refuses a wrong key (401)", async () => {
      const res = await api.post("/auth/login", { json: { email: nichita.email, loginKey: "wrong" } });
      h.expectStatus(res, 401);
    });

    it("answers an unknown email exactly like a wrong key, so emails can't be discovered", async () => {
      const wrongKey = await api.post("/auth/login", { json: { email: nichita.email, loginKey: "wrong" } });
      const unknownEmail = await api.post("/auth/login", { json: { email: "nobody@example.com", loginKey: "wrong" } });
      h.expectStatus(wrongKey, 401);
      h.expectStatus(unknownEmail, 401);
      h.expectEqual(unknownEmail.body, wrongKey.body, "the answer for an unknown email, compared with a wrong key");
    });
  });

  describe("Tokens", () => {
    let user;
    let other;

    before(async () => {
      user = await h.createUser(api, "Tokens");
      other = await h.createUser(api, "Victim");
    });

    it("blocks protected routes without a token (401)", async () => {
      h.expectStatus(await api.get("/auth/me"), 401);
    });

    it("refuses a token whose content was changed to another user (401)", async () => {
      const [header, payload, signature] = user.token.split(".");
      const claims = JSON.parse(Buffer.from(payload, "base64url").toString());
      const forged = `${header}.${base64url({ ...claims, sub: other.id })}.${signature}`;
      h.expectStatus(await api.get("/auth/me", { token: forged }), 401);
    });

    it("refuses an unsigned token (alg: none) (401)", async () => {
      const unsigned = `${base64url({ alg: "none", typ: "JWT" })}.${base64url({ sub: user.id, tv: 0 })}.`;
      h.expectStatus(await api.get("/auth/me", { token: unsigned }), 401);
    });

    it("returns the profile with the storage usage, and no secrets", async () => {
      const body = await h.profile(api, user);
      h.expectEqual(
        Object.keys(body).sort(),
        ["createdAt", "email", "groupStorageUsed", "id", "name", "storageLimit", "storageUsed"],
        "the fields of the profile",
      );
      h.expectEqual([body.storageUsed, body.storageLimit], [0, 10737418240], "the storage used and the limit");
    });
  });

  describe("Password change", () => {
    let user;
    let laptop;
    let phone;
    let newToken;

    before(async () => {
      user = await h.createUser(api, "Password");
      laptop = user.token;
      phone = await h.login(api, user.email, user.loginKey);
    });

    it("refuses the change if the current password is wrong (403), without ending the session", async () => {
      const res = await api.post("/auth/password", {
        token: laptop,
        json: { currentLoginKey: "wrong", newLoginKey: "new", newKeySalt: "s2", newEncryptedPrivateKey: "e2" },
      });
      h.expectStatus(res, 403);
      h.expectStatus(await api.get("/auth/me", { token: laptop }), 200);
    });

    it("changes the password and returns a new token", async () => {
      const res = await api.post("/auth/password", {
        token: laptop,
        json: { currentLoginKey: user.loginKey, newLoginKey: "new-login", newKeySalt: "s2", newEncryptedPrivateKey: "e2" },
      });
      newToken = h.expectStatus(res, 200).token;
    });

    it("logs out every other session, but the new token works", async () => {
      h.expectStatus(await api.get("/auth/me", { token: laptop }), 401);
      h.expectStatus(await api.get("/auth/me", { token: phone }), 401);
      h.expectStatus(await api.get("/auth/me", { token: newToken }), 200);
    });

    it("the old password stops working and the new one works", async () => {
      h.expectStatus(await api.post("/auth/login", { json: { email: user.email, loginKey: user.loginKey } }), 401);
      const body = h.expectStatus(await api.post("/auth/login", { json: { email: user.email, loginKey: "new-login" } }), 200);
      h.expectEqual(body.keySalt, "s2", "the key salt after the change");
    });
  });

  describe("Log out everywhere", () => {
    it("invalidates every token of the user", async () => {
      const user = await h.createUser(api, "Everywhere");
      const second = await h.login(api, user.email, user.loginKey);
      h.expectStatus(await api.post("/auth/logout-all", { token: user.token }), 204);
      h.expectStatus(await api.get("/auth/me", { token: user.token }), 401);
      h.expectStatus(await api.get("/auth/me", { token: second }), 401);
    });
  });

  describe("Account recovery", () => {
    let user;
    const fresh = {
      newLoginKey: "new-login",
      newKeySalt: "new-salt",
      newEncryptedPrivateKey: "new-private-key",
      newRecoveryLoginKey: "new-recovery",
      newRecoveryEncryptedPrivateKey: "new-recovery-private-key",
    };

    before(async () => {
      user = await h.createUser(api, "Recovery");
    });

    it("refuses a wrong recovery key (401)", async () => {
      const res = await api.post("/auth/recover/start", { json: { email: user.email, recoveryLoginKey: "wrong" } });
      h.expectStatus(res, 401);
    });

    it("answers an unknown email exactly like a wrong recovery key", async () => {
      const wrongKey = await api.post("/auth/recover/start", { json: { email: user.email, recoveryLoginKey: "wrong" } });
      const unknown = await api.post("/auth/recover/start", { json: { email: "nobody@example.com", recoveryLoginKey: "wrong" } });
      h.expectStatus(unknown, 401);
      h.expectEqual(unknown.body, wrongKey.body, "the answer for an unknown email, compared with a wrong key");
    });

    it("returns the backup copy of the private key for the right recovery key", async () => {
      const res = await api.post("/auth/recover/start", { json: { email: user.email, recoveryLoginKey: user.recoveryLoginKey } });
      const body = h.expectStatus(res, 200);
      h.expectEqual(body.recoveryEncryptedPrivateKey, user.recoveryEncryptedPrivateKey, "the backup copy of the private key");
    });

    it("refuses to finish with a wrong recovery key (401)", async () => {
      const res = await api.post("/auth/recover/finish", {
        json: { email: user.email, recoveryLoginKey: "wrong", ...fresh },
      });
      h.expectStatus(res, 401);
    });

    it("sets a new password and a new recovery key, and logs out old sessions", async () => {
      const res = await api.post("/auth/recover/finish", {
        json: { email: user.email, recoveryLoginKey: user.recoveryLoginKey, ...fresh },
      });
      h.expectStatus(res, 204);
      h.expectStatus(await api.get("/auth/me", { token: user.token }), 401);
    });

    it("the old password stops working, the new one works with the new keys", async () => {
      h.expectStatus(await api.post("/auth/login", { json: { email: user.email, loginKey: user.loginKey } }), 401);
      const res = await api.post("/auth/login", { json: { email: user.email, loginKey: fresh.newLoginKey } });
      const body = h.expectStatus(res, 200);
      h.expectEqual(
        [body.keySalt, body.encryptedPrivateKey],
        [fresh.newKeySalt, fresh.newEncryptedPrivateKey],
        "the key salt and private key after the recovery",
      );
    });

    it("the old recovery key can't be used again, the new one works", async () => {
      const old = await api.post("/auth/recover/start", { json: { email: user.email, recoveryLoginKey: user.recoveryLoginKey } });
      h.expectStatus(old, 401);
      const res = await api.post("/auth/recover/start", { json: { email: user.email, recoveryLoginKey: fresh.newRecoveryLoginKey } });
      const body = h.expectStatus(res, 200);
      h.expectEqual(body.recoveryEncryptedPrivateKey, fresh.newRecoveryEncryptedPrivateKey, "the new backup copy");
    });
  });

  describe("Server", () => {
    it("reports that the database is connected", async () => {
      const body = h.expectStatus(await api.get("/health"), 200);
      h.expectEqual(body.database, "connected", "the database status");
    });

    it("answers unknown routes with a JSON 404", async () => {
      const body = h.expectStatus(await api.get("/nothing-here"), 404);
      h.expectEqual(body, { error: "Not found" }, "the answer");
    });

    it("doesn't reveal which framework it uses (no X-Powered-By header)", async () => {
      const res = await api.get("/health");
      h.expectEqual(res.headers.get("x-powered-by"), null, "the X-Powered-By header");
    });

    it("only lets the VaultShare frontend read its answers (CORS)", async () => {
      const res = await api.get("/health", { headers: { Origin: "http://evil.example" } });
      const allowed = res.headers.get("access-control-allow-origin");
      h.expectEqual(allowed, process.env.FRONTEND_URL || "http://localhost:5173", "the only origin allowed by CORS");
    });
  });
});
