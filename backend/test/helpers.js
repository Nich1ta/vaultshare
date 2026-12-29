/*
 * Shared tools for the VaultShare API tests: a clean test database, a test
 * server started on a free port, an HTTP client, and checks that explain in
 * plain words what was expected and what was received when something fails.
 */
const { spawn } = require("node:child_process");
const crypto = require("node:crypto");
const fs = require("node:fs");
const net = require("node:net");
const os = require("node:os");
const path = require("node:path");
const util = require("node:util");
const mysql = require("mysql2/promise");

const BACKEND = path.join(__dirname, "..");
const TEST_DB = process.env.TEST_DB_NAME || "vaultshare_test";
const SAMPLE = Buffer.from("pretend this is encrypted");

function failure(lines) {
  const error = new Error(lines.join("\n"));
  error.name = "Check failed";
  const where = (new Error().stack || "").split("\n").find((line) => line.includes(".test.js"));
  error.stack = `${error.name}: ${error.message}${where ? `\n${where}` : ""}`;
  return error;
}

function fail(lines) {
  throw failure(lines);
}

function show(value) {
  return util.inspect(value, { depth: 4, breakLength: Infinity });
}

function expectStatus(res, expected) {
  if (res.status === expected) return res.body;
  let answer = "(empty)";
  if (res.body !== null) answer = JSON.stringify(res.body);
  else if (res.bytes.length) answer = res.bytes.toString("utf8").slice(0, 200);
  fail([
    `${res.method} ${res.path}`,
    `  expected status: ${expected}`,
    `  received status: ${res.status}`,
    `  server answered: ${answer}`,
  ]);
}

function expectEqual(actual, expected, what) {
  if (util.isDeepStrictEqual(actual, expected)) return;
  fail([what, `  expected: ${show(expected)}`, `  received: ${show(actual)}`]);
}

function expectTrue(condition, what, received) {
  if (condition) return;
  fail(received === undefined ? [what] : [what, `  received: ${show(received)}`]);
}

async function connect() {
  try {
    return await mysql.createConnection({
      host: process.env.DB_HOST,
      user: process.env.DB_USER,
      password: process.env.DB_PASSWORD,
      database: TEST_DB,
      allowPublicKeyRetrieval: ["localhost", "127.0.0.1"].includes(process.env.DB_HOST),
      multipleStatements: true,
    });
  } catch (err) {
    fail([
      `Can't connect to the test database "${TEST_DB}": ${err.message}`,
      "  Create it once with:",
      `  mysql -u root -p -e "CREATE DATABASE IF NOT EXISTS ${TEST_DB}; GRANT ALL PRIVILEGES ON ${TEST_DB}.* TO '${process.env.DB_USER}'@'localhost';"`,
    ]);
  }
}

async function resetDatabase() {
  if (!TEST_DB.endsWith("_test")) {
    fail([`Refusing to reset "${TEST_DB}": the test database name must end with _test`]);
  }
  const conn = await connect();
  try {
    await conn.query(
      "SET FOREIGN_KEY_CHECKS = 0; DROP TABLE IF EXISTS security_events, activity, favorites, files, invites, group_members, `groups`, folders, users; SET FOREIGN_KEY_CHECKS = 1;",
    );
    await conn.query(fs.readFileSync(path.join(BACKEND, "db", "schema.sql"), "utf8"));
  } finally {
    await conn.end();
  }
}

async function query(sql, params = []) {
  const conn = await connect();
  try {
    const [rows] = await conn.query(sql, params);
    return rows;
  } finally {
    await conn.end();
  }
}

function freePort() {
  return new Promise((resolve, reject) => {
    const probe = net.createServer();
    probe.unref();
    probe.on("error", reject);
    probe.listen(0, () => {
      const { port } = probe.address();
      probe.close(() => resolve(port));
    });
  });
}

async function startServer(extraEnv = {}, args = []) {
  const port = await freePort();
  const uploadDir = fs.mkdtempSync(path.join(os.tmpdir(), "vaultshare-test-"));
  const child = spawn(process.execPath, ["server.js", ...args], {
    cwd: BACKEND,
    env: {
      ...process.env,
      DB_NAME: TEST_DB,
      PORT: String(port),
      UPLOAD_DIR: uploadDir,
      LOGIN_RATE_LIMIT: "1000",
      REGISTER_RATE_LIMIT: "1000",
      API_RATE_LIMIT: "100000",
      ...extraEnv,
    },
    stdio: ["ignore", "pipe", "pipe"],
  });

  let output = "";
  await new Promise((resolve, reject) => {
    const timer = setTimeout(
      () => reject(failure(["The test server didn't start within 10 seconds.", output])),
      10000,
    );
    const collect = (chunk) => {
      output += chunk;
      if (output.includes("running on")) {
        clearTimeout(timer);
        resolve();
      }
    };
    child.stdout.on("data", collect);
    child.stderr.on("data", collect);
    child.once("exit", (code) => {
      clearTimeout(timer);
      reject(failure([`The test server stopped while starting (exit code ${code}):`, output.trim()]));
    });
  });

  return {
    port,
    siteUrl: `http://127.0.0.1:${port}`,
    url: `http://127.0.0.1:${port}/api`,
    storedFiles: () => fs.readdirSync(uploadDir).sort(),
    stop: () =>
      new Promise((resolve) => {
        const cleanup = () => {
          fs.rmSync(uploadDir, { recursive: true, force: true });
          resolve();
        };
        if (child.exitCode !== null) return cleanup();
        child.once("exit", cleanup);
        child.kill();
      }),
  };
}

function createClient(baseUrl) {
  async function call(method, route, { token, json, raw, form, headers = {} } = {}) {
    const path = (baseUrl + route).replace(/^https?:\/\/[^/]+/, "");
    const allHeaders = { ...headers };
    if (token) allHeaders.Authorization = `Bearer ${token}`;
    let body;
    if (form) {
      body = form;
    } else if (raw !== undefined) {
      allHeaders["Content-Type"] = "application/json";
      body = raw;
    } else if (json !== undefined) {
      allHeaders["Content-Type"] = "application/json";
      body = JSON.stringify(json);
    }

    let res;
    let bytes;
    try {
      res = await fetch(baseUrl + route, { method, headers: allHeaders, body });
      bytes = Buffer.from(await res.arrayBuffer());
    } catch (err) {
      fail([
        `${method} ${path}`,
        `  the request failed before the server answered: ${err.cause?.message || err.message}`,
      ]);
    }
    const isJson = (res.headers.get("content-type") || "").includes("application/json");
    return {
      method,
      path,
      status: res.status,
      headers: res.headers,
      bytes,
      body: isJson && bytes.length ? JSON.parse(bytes.toString("utf8")) : null,
    };
  }

  return {
    get: (route, options) => call("GET", route, options),
    post: (route, options) => call("POST", route, options),
    put: (route, options) => call("PUT", route, options),
    patch: (route, options) => call("PATCH", route, options),
    delete: (route, options) => call("DELETE", route, options),
  };
}

function registration(name) {
  return {
    name,
    email: `${name.toLowerCase()}@example.com`,
    loginKey: `login-${name}`,
    publicKey: `public-key-${name}`,
    encryptedPrivateKey: `private-key-${name}`,
    keySalt: `salt-${name}`,
    recoveryLoginKey: `recovery-${name}`,
    recoveryEncryptedPrivateKey: `recovery-private-key-${name}`,
  };
}

async function login(api, email, loginKey) {
  const res = await api.post("/auth/login", { json: { email, loginKey } });
  return expectStatus(res, 200).token;
}

async function createUser(api, name) {
  const data = registration(name);
  const created = expectStatus(await api.post("/auth/register", { json: data }), 201);
  return { ...data, id: created.id, token: await login(api, data.email, data.loginKey) };
}

async function profile(api, user) {
  return expectStatus(await api.get("/auth/me", { token: user.token }), 200);
}

function sha256(bytes) {
  return crypto.createHash("sha256").update(bytes).digest("hex");
}

function upload(api, user, { content = SAMPLE, ...metadata } = {}) {
  const bytes = Buffer.isBuffer(content) ? content : Buffer.from(content);
  const form = new FormData();
  form.append("file", new Blob([bytes]), "file.bin");
  form.append(
    "metadata",
    JSON.stringify({
      encryptedName: "ZmlsZS5wZGY=",
      mimeType: "application/pdf",
      iv: "aXY=",
      encryptedKey: "a2V5",
      sha256: sha256(bytes),
      ...metadata,
    }),
  );
  return api.post("/files", { token: user.token, form });
}

async function createGroup(api, owner) {
  const res = await api.post("/groups", {
    token: owner.token,
    json: { encryptedName: "R3JvdXA=", encryptedGroupKey: `key-${owner.name}` },
  });
  return expectStatus(res, 201);
}

async function invite(api, groupId, by, user, role = "member") {
  const res = await api.post(`/groups/${groupId}/invites`, {
    token: by.token,
    json: { email: user.email, role },
  });
  return expectStatus(res, 201);
}

async function join(api, groupId, owner, user, role = "member") {
  const inv = await invite(api, groupId, owner, user, role);
  const res = await api.post(`/invites/${inv.id}/accept`, {
    token: user.token,
    json: { signature: inv.signature },
  });
  expectStatus(res, 200);
}

async function addMember(api, groupId, owner, user, role = "member") {
  await join(api, groupId, owner, user, role);
  const res = await api.patch(`/groups/${groupId}/members/${user.id}`, {
    token: owner.token,
    json: { encryptedGroupKey: `key-${user.name}` },
  });
  expectStatus(res, 200);
}

async function groupDetails(api, groupId, user) {
  return expectStatus(await api.get(`/groups/${groupId}`, { token: user.token }), 200);
}

module.exports = {
  SAMPLE,
  expectStatus,
  expectEqual,
  expectTrue,
  resetDatabase,
  query,
  startServer,
  createClient,
  registration,
  login,
  createUser,
  profile,
  sha256,
  upload,
  createGroup,
  invite,
  join,
  addMember,
  groupDetails,
};
