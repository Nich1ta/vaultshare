# Backend

VaultShare REST API in Node.js + Express, with a MySQL database.
The full list of endpoints is in [`docs/api.md`](../docs/api.md).

## Structure
- `server.js`: starts the server, mounts the routers, JSON error handling
- `db.js`: MySQL connection pool
- `db/schema.sql`: database tables
- `routes/auth.js`: register, login, current user, account recovery
- `routes/folders.js`: folders (create, list, rename, recursive delete)
- `routes/files.js`: encrypted file upload, list, download, move/rename/tags, delete
- `routes/groups.js`: groups, members, invites, key rotation, activity
- `routes/invites.js`: accepting an invite
- `middleware/auth.js`: checks the JWT on protected routes
- `middleware/rate-limit.js`: rate limits for login, sign-up and the whole API
- `storage.js`: where the encrypted files are stored on disk
- `invite-signature.js`: HMAC signatures of invite links
- `activity.js`: records events in a group's activity log
- `dev-login.sh`: logs in the two test users from the terminal (`source dev-login.sh`)

## Run
1. Copy `.env.example` to `.env` and fill in the values
2. `npm install`
3. `mysql -u root -p vaultshare < db/schema.sql`
4. `npm run dev`

The server never receives plaintext files, names or keys.
