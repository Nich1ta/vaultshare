# VaultShare

**End-to-end encrypted file storage with group sharing.**

VaultShare is a web application for storing personal files and sharing them within groups of users (study groups, roommates, work teams, families). Files are encrypted in the browser before upload: the server only stores encrypted data, unreadable even to whoever runs the system.

> 🚧 **Work in progress.** Developed for the _Internet Technologies_ course, University of Parma, academic year 2026/2027.

---

## Features

### Personal vault

- Encrypted upload and download, with an integrity check (SHA-256) on every file
- Folders and subfolders, encrypted tags, moving and renaming files
- Search by name, tag and date (in the browser, since names and tags are encrypted)
- In-browser preview of PDFs and images
- Storage quota (10 GB per user)
- Account recovery with a single-use recovery key
- Password change, "log out everywhere" and account deletion

### Groups

- Group creation, with invite links that are signed, personal, single-use and expire after 7 days
- Roles: owner, admin, member, read-only, and transferring ownership
- Pending invites can be listed and cancelled
- Shared files, encrypted with a group key that the server never sees
- The group key is rotated when a member leaves or is removed
- Group activity log

### Future work

- Optional expiry dates on documents, with reminders
- Time-limited links to a single file, for people without an account

---

## Security at a glance

All encryption and decryption runs in the browser through the **Web Crypto API**; the server only hashes login credentials and signs tokens and invites. Only standard implementations are used (no algorithm is implemented from scratch).

| Mechanism | Used for |
| --- | --- |
| **AES-256-GCM** | Encrypting each file (and its name and tags) with its own random key; wrapping file keys, group keys and the private key |
| **PBKDF2-SHA256** (600,000 iterations) | Stretching the password into a master key, so brute-forcing it is slow |
| **HKDF-SHA256** | Splitting the master key into independent keys: the login credential sent to the server and the personal wrapping key that never leaves the browser |
| **RSA-OAEP-3072** | Each user's key pair: sharing group keys with members and sealing personal file keys and folder names |
| **SHA-256** | File integrity checks (hash of the encrypted file, verified after download) |
| **HMAC-SHA256** | Signed session tokens (JWT) and signed invite links |
| **scrypt** | Hashing the login credential on the server |
| **Recovery key** | A 128-bit key shown once at signup; it lets the user reset the password without losing their files |

Private keys are kept in memory as non-extractable keys and are never sent to the server in readable form.

Other measures: permissions checked server-side on every request, group key rotation when a member leaves, login rate limiting, activity log.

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
  ├── /api/files    → upload and download of encrypted files
  └── /api/groups   → groups, invites, members, keys
          │
          ▼
MySQL + file storage on disk (encrypted data only)
```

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
├── frontend/   # mockups and the React app (all encryption happens here)
├── backend/    # Node.js + Express REST API
└── docs/       # design: data model, APIs, architecture
```

---

## Roadmap

- [x] Idea and initial design
- [x] HTML and CSS interface mockups
- [x] Requirements, data model and REST API design
- [x] Backend: authentication, recovery key, rate limiting
- [x] Backend: folders, encrypted file upload and download, tags
- [x] Backend: groups, signed invites, roles, group files, activity log
- [x] Backend: group key rotation when a member leaves
- [x] Backend: password change, logout everywhere, account deletion, ownership transfer
- [x] Automated API tests (120 tests, see `backend/test/results.md`)
- [x] Web Crypto module: key derivation, key pairs, recovery key, files, group keys (34 tests)
- [x] React frontend: sign-up, login and account recovery
- [ ] React frontend: vault (folders, encrypted upload and download)
- [ ] React frontend: groups, invites, shared files, key rotation
- [ ] Final report and security documentation
- [ ] Future work: expiry reminders, public share links

## Running locally

Requirements: Node.js 20+ and MySQL 8+.

```bash
cd backend
cp .env.example .env        # fill in the database password and generate the secrets
npm install
mysql -u root -p vaultshare < db/schema.sql
npm run dev                 # API on http://localhost:5678/api
```

Generate each secret (`JWT_SECRET`, `INVITE_SECRET`) with `openssl rand -base64 48`.

Then, in a second terminal:

```bash
cd frontend/app
npm install
npm run dev                 # website on http://localhost:5173
```

Tests: `npm test` in `backend` (API) and in `frontend/app` (cryptography).

## Related projects

- **Nextcloud**: full self-hosted suite; end-to-end encryption is optional and limited to specific folders.
- **Proton Drive** and **Tresorit**: end-to-end encrypted cloud storage.

VaultShare follows the security model of the latter in a smaller project focused on group sharing.
