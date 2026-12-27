# Backend

VaultShare REST API in Node.js + Express, with a MySQL database.
The full list of endpoints is in [`docs/api.md`](../docs/api.md).

## Structure
- `server.js`: starts the server, mounts the routers, JSON error handling
- `db.js`: MySQL connection pool
- `db/schema.sql`: database tables
- `routes/auth.js`: register, login, current user, account recovery
- `routes/folders.js`: folders (create, list, rename, recursive delete)
- `routes/files.js`: encrypted file upload, list, download, move/rename/tags/expiry date, delete, favorites
- `routes/groups.js`: groups, members, invites, key rotation, activity
- `routes/invites.js`: accepting an invite
- `routes/activity.js`: events of all my groups, account security log
- `middleware/auth.js`: checks the JWT on protected routes
- `middleware/rate-limit.js`: rate limits for login, sign-up and the whole API
- `storage.js`: where the encrypted files are stored on disk
- `invite-signature.js`: HMAC signatures of invite links
- `activity.js`: records events in a group's activity log
- `security-log.js`: records logins, failed attempts and password changes of an account
- `test/`: automated API tests (see below)

## Run
1. Copy `.env.example` to `.env` and fill in the values
2. `npm install`
3. `mysql -u root -p vaultshare < db/schema.sql`
4. `npm run dev`

The server never receives plaintext files, names or keys.

## Tests

The tests start their own server on a free port, with a separate database
(`vaultshare_test`) and a temporary uploads folder, so they never touch your data.

Create the test database once (as the MySQL root user):

```bash
mysql -u root -p -e "CREATE DATABASE IF NOT EXISTS vaultshare_test; GRANT ALL PRIVILEGES ON vaultshare_test.* TO 'vaultshare'@'localhost';"
```

Then run:

```bash
npm test
```

The terminal shows every test with ✔ or ✖. For each failure it shows the request,
the expected status, the received status and the server's answer.
The same results are saved as a readable report in [`test/results.md`](test/results.md).

