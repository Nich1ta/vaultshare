# VaultShare

**End-to-end encrypted file storage with group sharing.**

VaultShare is a web application for storing personal files and sharing them within groups of users (study groups, roommates, work teams, families). Files are encrypted in the browser before upload: the server only stores encrypted data, unreadable even to whoever runs the system.

> 🚧 **Work in progress.** Developed for the _Internet Technologies_ course, University of Parma, academic year 2026/2027.

---

## Features

### Personal vault

- Encrypted upload (button or drag & drop), with an integrity check (SHA-256) on every download
- Folders and subfolders: create, rename, move (with protection against moving a folder into itself) and delete
- Files: rename, move, encrypted tags, delete, and duplicate names handled automatically
- Preview in a new tab for PDFs, images, text, audio and video, decrypted in memory; other types are downloaded
- Download a whole folder as a `.zip`, built and decrypted in the browser
- Search by name, `#tag` and date added across the whole vault (in the browser, since names and tags are encrypted)
- Sorting by name, date or size, in the vault, in groups and in search results
- Favorites: a star on any file, in the vault or in a group, visible only to the user, and a page that lists them all
- Expiry dates on documents, encrypted like the tags: a page that groups them into expired, next 30 days and later, a reminder count in the sidebar and a line in the vault after login that can be closed; expired files are only marked, never deleted
- Grid and list views
- Storage quota (10 GB per user), with personal and group usage shown separately
- Account recovery with a recovery key, and changing the display name
- "What the server sees": a side-by-side view of a file as stored on the server and as decrypted in the browser

### Groups

- Group creation, renaming and deletion, with names encrypted with the group key
- In-app invitations by email, with accept and decline; an optional signed link (personal, single-use, valid for 7 days) to share by hand
- Automatic key handover: when an owner or admin opens the group, their browser encrypts the group key for each new member
- Roles: owner, admin, member, read-only; changing roles, removing members, leaving, and transferring ownership
- Shared files, encrypted with the group key: upload from the computer or copy from the vault, tags with a tag filter
- Automatic key rotation when a member leaves or is removed: the remaining members get a new key, and every file key is wrapped again
- Activity preview with the group's latest events, linked to its full log
- "Save to my vault": a personal copy of a group file, re-encrypted in the browser with a new key
- Files added to a group count toward the storage of whoever added them

### Activity page

- "Groups": the events of all the user's groups in one list, or of one chosen group
- "Security": the account's own log (logins, failed attempts, password changes and resets), with the browser and system used but never the IP address, kept for 90 days

### Settings

- Display name and a detailed view of the storage
- Password change: the private key is encrypted again in the browser with the new password, no file is touched, and every other device is logged out
- "Log out everywhere": ends every session, on every device
- Account deletion, confirmed with the password, after transferring or deleting the groups the user owns

### Future work

- Time-limited links to a single file, for people without an account
- Folders inside groups (groups are organized with tags for now, which keeps key rotation simple)
- Comparing public-key fingerprints, so users don't have to trust the server to hand out the right keys

---

## Security at a glance

All encryption and decryption runs in the browser through the **Web Crypto API**; the server only hashes login credentials and signs tokens and invites. Only standard implementations are used (no algorithm is implemented from scratch).

| Mechanism | Used for |
| --- | --- |
| **AES-256-GCM** | Encrypting each file (and its name, tags and expiry date) with its own random key; wrapping file keys, group keys and the private key |
| **PBKDF2-SHA256** (600,000 iterations) | Stretching the password into a master key, so brute-forcing it is slow |
| **HKDF-SHA256** | Splitting the master key into independent keys: the login credential sent to the server and the personal wrapping key that never leaves the browser |
| **RSA-OAEP-3072** | Each user's key pair: sharing group keys with members and sealing personal file keys and folder names |
| **SHA-256** | File integrity checks (hash of the encrypted file, verified after download) |
| **HMAC-SHA256** | Signed session tokens (JWT) and signed invite links |
| **scrypt** | Hashing the login credential on the server |
| **Recovery key** | A 128-bit key shown once at signup; it lets the user reset the password without losing their files |

Private keys are kept in memory as non-extractable keys and are never sent to the server in readable form.

Other measures: permissions checked server-side on every request, group key rotation when a member leaves, rate limiting, request size limits, a group activity log and an account security log recorded by the server, and preview restricted to safe file types (no HTML or SVG), so a malicious file can't run scripts in the app.

In the production setup every answer also carries security headers, set with **helmet**. The Content Security Policy starts from `default-src 'none'` and allows only the app's own scripts, styles and API, plus `blob:` images and media (the files decrypted in the browser). There are no `unsafe-inline` or `unsafe-eval` exceptions, so injected code doesn't run and the page can't send data to another site. In development the page comes from Vite, which needs inline scripts, so the policy applies only to the production setup.

---

## Architecture

```
Browser (React + JavaScript)
  └─ Web Crypto API: encrypts and decrypts files and keys
          │  REST / JSON (encrypted data only)
          ▼
Node.js + Express server
  ├── /api/auth     → register, login, JWT
  ├── /api/folders  → folders
  ├── /api/files    → upload and download of encrypted files, favorites
  ├── /api/groups   → groups, members, keys, invites sent
  ├── /api/invites  → invitations received, accept and decline
  └── /api/activity → events of all groups, account security log
          │
          ▼
MySQL + file storage on disk (encrypted data only)
```

In production the same Express server also sends the built React app, so there is one address
for everything. In development Vite serves the app and forwards `/api` to Express.

The backend is a single Express server, organized in separate routers.
Each router could later become its own microservice.

## Tech stack

- **Frontend:** React (Vite), JavaScript, HTML, CSS
- **Backend:** Node.js, Express, REST APIs
- **Security:** Web Crypto API, JWT, scrypt
- **Database:** MySQL

## Repository structure

```
vaultshare/
├── frontend/    # mockups and the React app (all encryption happens here)
├── backend/     # Node.js + Express REST API, and the server of the built website
├── docs/        # design: data model, APIs, architecture
└── package.json # commands for the whole project: setup, build, start
```

---

## Roadmap

- [x] Idea and initial design
- [x] HTML and CSS interface mockups
- [x] Requirements, data model and REST API design
- [x] Backend: authentication, recovery key, rate limiting
- [x] Backend: folders, encrypted file upload and download, tags
- [x] Backend: groups, signed and in-app invites, roles, group files, activity log
- [x] Backend: group key rotation when a member leaves
- [x] Backend: password change, logout everywhere, account deletion, ownership transfer
- [x] Backend: account security log
- [x] Automated API tests (227 tests, see `backend/test/results.md`)
- [x] Web Crypto module: key derivation, key pairs, recovery key, files, group keys (34 tests)
- [x] Frontend tests for expiry dates (7) and for the date filter and sorting (9)
- [x] React frontend: sign-up, login and account recovery
- [x] React frontend: vault (folders, encrypted upload and download, preview, search by name, tag and date, sorting, zip download)
- [x] React frontend: groups, invitations, key handover, shared files, roles, key rotation
- [x] React frontend: group activity, Activity page, "Save to my vault"
- [x] React frontend: settings (password change, logout everywhere, account deletion)
- [x] Favorites: private stars on personal and group files
- [x] Expiring documents: encrypted expiry dates and reminders in the app
- [x] Production setup: Express serves the built frontend, one command and one address
- [x] Security headers: helmet and a strict Content Security Policy
- [ ] Final report and security documentation
- [ ] Future work: public share links, folders in groups

## Running locally

Requirements: Node.js 22.12+ and MySQL 8+.

### Setup (once)

From the main project folder:

```bash
npm run setup                          # installs the backend and the frontend
cp backend/.env.example backend/.env   # fill in the database password and generate the secrets
mysql -u root -p vaultshare < backend/db/schema.sql
```

Generate each secret (`JWT_SECRET`, `INVITE_SECRET`) with `openssl rand -base64 48`.

### Start everything (production setup)

```bash
npm start                   # website and API on http://localhost:5678
```

This builds the React app, then starts Express, which serves both the website and the API
on one address. Run it again after changing the frontend.

Browsers allow the Web Crypto API only on `localhost` or over HTTPS, so on a real server
VaultShare needs HTTPS in front of it. Set `PUBLIC_URL` in `backend/.env` to the public
address (for example `https://vault.example.com`): invite links are built from it.

### Development

Two terminals, with automatic reload:

```bash
cd backend && npm run dev         # API on http://localhost:5678/api
cd frontend/app && npm run dev    # website on http://localhost:5173
```

Both setups use port 5678, so stop one before starting the other.

### Tests

`npm test` in `backend` (API) and in `frontend/app` (cryptography, expiry dates, date filter and sorting).

## Related projects

- **Nextcloud**: full self-hosted suite; end-to-end encryption is optional and limited to specific folders.
- **Proton Drive** and **Tresorit**: end-to-end encrypted cloud storage.

VaultShare follows the security model of the latter in a smaller project focused on group sharing.
