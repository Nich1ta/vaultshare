# REST API

## Conventions

- Base URL: `http://localhost:5678/api`
- Requests and responses use JSON, except file upload and download.
- After login, every request must include the token in the header:
  `Authorization: Bearer <token>` (tokens expire after 2 hours, and stop working at once
  after a password change, a recovery or "log out everywhere").
- Ids follow the data model (`u_...`, `fo_...`, `fi_...`, `g_...`, `inv_...`, `act_...`, `sec_...`).
- Names, tags and keys arrive **already encrypted** by the browser. The server stores
  them as opaque strings and never sees file contents, names or keys in plain text.
- Resources that belong to someone else answer `404`, exactly like resources that
  don't exist, so an attacker can't tell them apart (prevents IDOR / enumeration).

### Security headers

Every answer carries the headers set by helmet, including a Content Security Policy:

```
default-src 'none'; script-src 'self'; style-src 'self'; connect-src 'self';
img-src 'self' blob:; media-src blob:; base-uri 'none'; form-action 'none';
frame-ancestors 'none'
```

`Strict-Transport-Security` and `upgrade-insecure-requests` are added only when `PUBLIC_URL`
starts with `https://`.

### Status codes

| Code                    | Meaning                                                                                    |
| ----------------------- | ------------------------------------------------------------------------------------------ |
| `200 OK`                | Request succeeded                                                                          |
| `201 Created`           | A new resource was created                                                                 |
| `204 No Content`        | Succeeded, nothing to return (e.g. after a delete)                                         |
| `400 Bad Request`       | Missing or invalid data (wrong types, invalid JSON, hash mismatch...)                      |
| `401 Unauthorized`      | Missing, invalid or expired token, or wrong credentials at login or recovery               |
| `403 Forbidden`         | You can see the resource but aren't allowed to do this (e.g. a read-only member uploading), or the password confirming an action is wrong |
| `404 Not Found`         | The resource doesn't exist, or it isn't yours                                              |
| `409 Conflict`          | The request clashes with the current state (email taken, outdated key version...)          |
| `410 Gone`              | The invite expired or was already used                                                     |
| `413 Payload Too Large` | File bigger than 100 MB, or JSON bigger than 100 KB (3 MB for a key rotation)              |
| `429 Too Many Requests` | Rate limit reached                                                                         |

All errors have the form `{ "error": "message" }`.

### Rate limits

| Scope                      | Limit                                  |
| -------------------------- | -------------------------------------- |
| Login, recovery, password change, account deletion | 10 **failed** attempts per IP / 15 min |
| Registration               | 5 per IP / hour                        |
| Whole API                  | 300 requests per IP / minute           |

## Endpoints

### Auth

| Method | URL                    | Description                                         | Req.     |
| ------ | ---------------------- | --------------------------------------------------- | -------- |
| POST   | `/auth/register`       | Create an account (with a recovery key)             | FR1, FR3 |
| POST   | `/auth/login`          | Log in, returns a token                             | FR2      |
| GET    | `/auth/me`             | Current user's profile and storage usage            | FR10     |
| PATCH  | `/auth/me`             | Change the display name `{ name }`                  | FR1      |
| POST   | `/auth/recover/start`  | Prove you have the recovery key, get the key backup | FR3      |
| POST   | `/auth/recover/finish` | Set a new password and a new recovery key           | FR3      |
| POST   | `/auth/password`       | Change the password (logged in)                     | FR2      |
| POST   | `/auth/logout-all`     | Log out from every device                           | FR2      |
| DELETE | `/auth/me`             | Delete the account and all its data                 | FR1      |

A normal logout happens in the browser: it deletes the token and the keys from memory.
`/auth/logout-all` also invalidates the tokens on every other device.

### Folders

| Method | URL                  | Description                                     | Req. |
| ------ | -------------------- | ----------------------------------------------- | ---- |
| GET    | `/folders?parentId=` | List folders (top level if no `parentId`)       | FR6  |
| POST   | `/folders`           | Create a folder `{ encryptedName, parentId? }`  | FR6  |
| PATCH  | `/folders/:id`       | Rename or move a folder `{ encryptedName?, parentId? }` | FR6  |
| DELETE | `/folders/:id`       | Delete a folder, its subfolders and their files | FR8  |

### Files

| Method | URL                  | Description                                                               | Req.      |
| ------ | -------------------- | ------------------------------------------------------------------------- | --------- |
| GET    | `/files?folderId=`   | Personal files in a folder (top level if no `folderId`)                   | FR7       |
| GET    | `/files?groupId=`    | Files of a group                                                          | FR14      |
| POST   | `/files`             | Upload an encrypted file                                                  | FR4, FR14 |
| GET    | `/files/:id`         | File metadata                                                             | FR5       |
| GET    | `/files/:id/content` | Download the encrypted bytes                                              | FR5       |
| PATCH  | `/files/:id`         | Move, rename, change tags or expiry date `{ folderId?, encryptedName?, encryptedTags?, encryptedExpiry? }` | FR6, FR7, FR9 |
| DELETE | `/files/:id`         | Delete a file                                                             | FR8       |
| GET    | `/files/expiring`    | My files with an expiry date, personal and from groups                    | FR9       |
| GET    | `/files/favorites`   | My favorite files, personal and from groups                               | FR18      |
| PUT    | `/files/:id/favorite` | Add a file to my favorites                                               | FR18      |
| DELETE | `/files/:id/favorite` | Remove a file from my favorites                                          | FR18      |

### Groups and invites

| Method | URL                           | Description                                             | Req.       |
| ------ | ----------------------------- | ------------------------------------------------------- | ---------- |
| GET    | `/groups`                     | The user's groups (with their role and copy of the key) | FR11       |
| POST   | `/groups`                     | Create a group `{ encryptedName, encryptedGroupKey }`   | FR11       |
| GET    | `/groups/:id`                 | Group details and members (with their public keys)      | FR11       |
| PATCH  | `/groups/:id`                 | Rename a group `{ encryptedName, keyVersion }` (owner/admin) | FR11  |
| DELETE | `/groups/:id`                 | Delete a group and its files (owner only)               | FR11       |
| POST   | `/groups/:id/invites`         | Create a signed invite `{ email, role }`                | FR12       |
| GET    | `/groups/:id/invites`         | Pending invites, with their links (owner/admin)         | FR12       |
| DELETE | `/groups/:id/invites/:inviteId` | Cancel a pending invite (owner/admin)                 | FR12       |
| GET    | `/invites`                    | Invitations sent to my email (in-app, no link needed)   | FR12       |
| POST   | `/invites/:id/accept`         | Accept an invite `{ signature }`                        | FR12       |
| DELETE | `/invites/:id`                | Decline an invitation sent to me                        | FR12       |
| PATCH  | `/groups/:id/members/:userId` | Send the group key and/or change role                   | FR12, FR13 |
| DELETE | `/groups/:id/members/:userId` | Remove a member, or leave the group (your own id)       | FR13       |
| PUT    | `/groups/:id/keys`            | Rotate the group key                                    | NFR7       |
| POST   | `/groups/:id/transfer`        | Make another member the owner `{ userId }`              | FR13       |
| GET    | `/groups/:id/activity`        | Latest 50 events, newest first                          | FR15       |

### Activity

| Method | URL                  | Description                                                | Req. |
| ------ | -------------------- | ---------------------------------------------------------- | ---- |
| GET    | `/activity/groups`   | Latest 100 events of all the user's groups, newest first   | FR15 |
| GET    | `/activity/security` | Latest 100 security events of the account, newest first    | FR17 |

### Other

| Method | URL       | Description                          |
| ------ | --------- | ------------------------------------ |
| GET    | `/health` | Server and database status (no auth) |

## Details

### POST /auth/register

Request:

```json
{
  "name": "Nichita",
  "email": "nichita@example.com",
  "loginKey": "derived-in-the-browser...",
  "publicKey": "MIIBIjANBgkq...",
  "encryptedPrivateKey": "U2FsdGVkX1...",
  "keySalt": "q8Zt3Lp0...",
  "recoveryLoginKey": "derived-from-the-recovery-key...",
  "recoveryEncryptedPrivateKey": "Xk9pQ2vL..."
}
```

Response `201 Created`:

```json
{
  "id": "u_8f3a2c",
  "name": "Nichita",
  "email": "nichita@example.com",
  "createdAt": "2026-11-26T13:15:00Z"
}
```

Errors: `400` missing or invalid field, `409` email already registered, `429` too many sign-ups.

- `loginKey` is not the password: the browser derives it from the password with PBKDF2,
  so the real password never leaves the device. The server stores only a scrypt hash of it.
- The email is stored in lowercase.
- The browser also generates a random **recovery key**, shows it once to the user, and
  sends two things derived from it: `recoveryLoginKey` (stored as a scrypt hash, like
  `loginKey`) and `recoveryEncryptedPrivateKey`, a second copy of the private key
  encrypted with the recovery key.

### POST /auth/login

Request:

```json
{
  "email": "nichita@example.com",
  "loginKey": "derived-in-the-browser..."
}
```

Response `200 OK`:

```json
{
  "token": "eyJhbGciOiJIUzI1NiIs...",
  "user": {
    "id": "u_8f3a2c",
    "name": "Nichita",
    "email": "nichita@example.com"
  },
  "keySalt": "q8Zt3Lp0...",
  "publicKey": "MIIBIjANBgkq...",
  "encryptedPrivateKey": "U2FsdGVkX1..."
}
```

Errors: `400` missing field, `401` wrong email or loginKey, `429` too many failed attempts.

- The token is a JWT signed with HMAC-SHA256 (HS256), valid for 2 hours.
- The `401` is identical, **in content and in timing**, whether the email exists or not:
  the server runs scrypt on a dummy hash for unknown emails, so neither the message nor
  the response time reveals which emails are registered.

### POST /auth/recover/start

Request: `{ "email": "...", "recoveryLoginKey": "..." }`

Response `200 OK`: `{ "recoveryEncryptedPrivateKey": "Xk9pQ2vL..." }`

Errors: `400`, `401` wrong email or recovery key (same message and timing), `429`.

### POST /auth/recover/finish

Request:

```json
{
  "email": "nichita@example.com",
  "recoveryLoginKey": "...",
  "newLoginKey": "...",
  "newKeySalt": "...",
  "newEncryptedPrivateKey": "...",
  "newRecoveryLoginKey": "...",
  "newRecoveryEncryptedPrivateKey": "..."
}
```

Response `204 No Content`.

Errors: `400`, `401`, `429`.

The browser decrypts the private key with the recovery key, then re-encrypts it with
the new password **and** with a new recovery key. The key pair doesn't change, so group
keys and files keep working. The old password and the old recovery key stop working.

### GET /auth/me

Response `200 OK`:

```json
{
  "id": "u_8f3a2c",
  "name": "Nichita",
  "email": "nichita@example.com",
  "storageUsed": 1288490188,
  "groupStorageUsed": 314572800,
  "storageLimit": 10737418240,
  "createdAt": "2026-11-26T13:15:00Z"
}
```

`storageUsed` is the total: personal files plus the files the user uploaded to groups.
`groupStorageUsed` is the part used by group files. Group files count for whoever uploaded
them, so nobody can fill another member's storage, and deleting a file gives the space
back to its uploader.

### PATCH /auth/me

Request: `{ "name": "Nichita Chipercean" }`

Response `200 OK`: `{ "name": "Nichita Chipercean" }`

Errors: `400` the name is missing, blank or longer than 100 characters (spaces around it
are removed first; registration applies the same rule), `401`.

The display name is the only profile field stored in plain text, because group members
need to see who is in the group.

### POST /auth/password

Request: `{ "currentLoginKey": "...", "newLoginKey": "...", "newKeySalt": "...", "newEncryptedPrivateKey": "..." }`

Response `200 OK`: `{ "token": "eyJ..." }`, a new token for this device.

Errors: `400`, `403` wrong current password, `429`.

The current password is required even with a valid token, so a stolen token isn't enough
to take over the account. A wrong one answers `403` and not `401`, because the session is still
valid: the browser logs out only on a `401`. The browser re-encrypts the private key with the new password;
the recovery key doesn't change. Every token issued before stops working: each user has a
`tokenVersion`, written inside every token and checked on every request, and a password
change increments it.

### POST /auth/logout-all

Response `204`. Increments the user's `tokenVersion`, so every token stops working,
including the one used for this request.

### DELETE /auth/me

Request: `{ "loginKey": "..." }`

Response `204`. Errors: `403` wrong password, `409` the user still owns groups
(the response lists them in `groupIds`: transfer or delete them first), `429`.

Deletes the user, their folders and every file they uploaded (personal and in groups),
both from the database and from disk. The user leaves every group; groups where they had
the key get `needsRotation: true`. Their past events stay in the activity logs, without
a name.

### PATCH /folders/:id

Request: any combination of

```json
{ "encryptedName": "...", "parentId": "fo_2b91e4" }
```

`parentId: null` moves the folder to the top level. The folder keeps its subfolders and
files: only its parent changes, so nothing is re-encrypted or copied.

Response `200 OK`: the Folder object.

Errors: `400` nothing to update, invalid fields, or the destination is the folder itself
or one of its subfolders (this would create a cycle), `404` folder or destination not
found (you can only move your own folders into your own folders).

The cycle check walks up from the destination to the top level with a recursive query;
moves of the same user run one at a time (the user's row is locked), so two parallel moves
can't create a cycle together.

### DELETE /folders/:id

Deletes the folder, all its subfolders at any depth (recursive query), and the files
inside them, both from the database and from disk. The freed space is given back to the
user's quota. Response `204`.

### GET /files

Use **one** of the two query parameters:

- `folderId`: personal files in this folder (no parameter: personal files at the top level)
- `groupId`: all the files of a group (only for `active` members)

Response `200 OK`: an array of File objects, as described in `data-model.md`.

Errors: `400` both parameters given, `403` group member still waiting for the key,
`404` folder or group not found (or not yours).

Personal lists never include files uploaded to groups.
Names and tags are encrypted, so **search, tag filtering and sorting happen in the browser** after decrypting.
The lists arrive in the order the files were added.

### POST /files

Request: `multipart/form-data` with

- `file`: the encrypted file (max 100 MB)
- `metadata`: JSON with
  - `encryptedName`, `mimeType`, `iv`, `encryptedKey`, `sha256` (required)
  - `encryptedTags`, `encryptedExpiry` (optional)
  - `folderId` **or** `groupId` (optional, not both)
  - `keyVersion` (required with `groupId`: the version of the group key used)

Response `201 Created`: the File object.

Errors:

- `400` invalid metadata, or the SHA-256 of the received bytes doesn't match `sha256`
- `403` read-only member, member without the key, or storage limit exceeded
- `404` folder or group not found
- `409` the group key must be rotated first, or `keyVersion` is outdated
- `413` file too large

The uploader's quota is charged, also for group files. The file is saved on disk under
its id, never under a name chosen by the user (prevents path traversal).

### GET /files/:id/content

Response `200 OK`: the encrypted bytes (`Content-Type: application/octet-stream`,
`X-Content-Type-Options: nosniff`).

Errors: `401` no token, `404` file not found or no access.

After the download, the browser:

1. computes the SHA-256 of the received bytes and compares it with `sha256` from the metadata;
2. if they don't match, it rejects the file, because it was altered;
3. otherwise it decrypts `encryptedKey`, then decrypts the file with AES-GCM using `iv`.

### PATCH /files/:id

Request: any combination of

```json
{ "folderId": "fo_2b91e4", "encryptedName": "...", "encryptedTags": "...", "encryptedExpiry": "..." }
```

`folderId: null` moves the file to the top level, `encryptedTags: null` removes the tags,
`encryptedExpiry: null` removes the expiry date.

Errors: `400` nothing to update, or trying to move a group file into a folder,
`403` not allowed, `404` file or folder not found (you can only move into your own folders).

### GET /files/expiring

Response `200 OK`: an array of File objects, every file with an expiry date that the user can open:
personal files, and files of the groups where they are an `active` member.

The dates are encrypted, so the server can't sort them or tell which ones are close: the browser
decrypts them, sorts the files and counts the reminders.

### GET /files/favorites

Response `200 OK`: an array of File objects, the latest star first. It includes personal files
and files of the groups where the user is an `active` member.

### PUT /files/:id/favorite, DELETE /files/:id/favorite

Add or remove the user's star. No request body. Response `204`, also when the file already was
(or wasn't) a favorite.

Errors: `404` file not found or no access.

Anyone who can open a file can star it, read-only members included. A star is private: the other
members don't see it, and it isn't recorded in the group's activity.

### Who can modify or delete a file

- Personal file: its owner.
- Group file: whoever uploaded it, or the group's owner/admin.

Deleting gives the space back to the uploader.

### POST /groups

Request: `{ "encryptedName": "...", "encryptedGroupKey": "..." }`

The browser generates the group key and encrypts it with the creator's public key.
The creator becomes `owner`. Response `201` with the group.

### GET /groups/:id

Response `200 OK`:

```json
{
  "id": "g_51d0e7",
  "ownerId": "u_8f3a2c",
  "encryptedName": "Hq4vT8mW...",
  "keyVersion": 2,
  "needsRotation": 0,
  "createdAt": "2026-11-02T10:15:00Z",
  "myRole": "owner",
  "myStatus": "active",
  "encryptedGroupKey": "Rk9vX2pL...",
  "members": [
    {
      "userId": "u_8f3a2c",
      "name": "Nichita",
      "publicKey": "MIIBIjANBgkq...",
      "role": "owner",
      "status": "active",
      "joinedAt": "2026-11-02T10:15:00Z"
    }
  ]
}
```

Only the requesting user's own copy of the group key is returned. Members' public keys
are included so an admin's browser can encrypt the group key for them.

Errors: `404` group not found or not a member.

### PATCH /groups/:id

Request: `{ "encryptedName": "...", "keyVersion": 2 }`

Response `200 OK`: `{ "id": "g_51d0e7", "encryptedName": "...", "keyVersion": 2 }`

Errors: `400` missing or invalid fields, `403` not an active owner or admin, `404` group
not found or not a member, `409` `keyVersion` is outdated or the key must be rotated first.

The name is encrypted with the group key, so the request says which key version was used:
a name encrypted with an old key would be unreadable for members who only have the new one.

### POST /groups/:id/invites

Request: `{ "email": "gaia@example.com", "role": "member" }`

Response `201 Created`:

```json
{
  "id": "inv_7d20a9c4e1b2f803",
  "link": "http://localhost:5173/invite/inv_7d20a9c4e1b2f803?sig=a3f9c1e7b2...",
  "signature": "a3f9c1e7b2...",
  "expiresAt": "2026-12-03T13:15:00Z"
}
```

Errors: `400` invalid role (nobody can be invited as `"owner"`), `403` not an active owner or
admin, or an admin trying to invite another admin (only the owner can create admins, exactly
like when changing roles), `404` group not found.

The signature is an HMAC-SHA256 of the invite's id, group, email and role, computed with a
server secret (`INVITE_SECRET`, separate from the JWT secret). It's recomputed when the invite
is accepted, so a forged or modified link fails. Invites expire after 7 days.

### POST /invites/:id/accept

Request: `{ "signature": "a3f9c1e7b2..." }`

Response `200 OK`:

```json
{ "groupId": "g_51d0e7", "role": "member", "status": "pending_key" }
```

Errors: `400` invalid invite or signature, `403` the invite is for another email,
`409` already a member, `410` expired or already used.

The server can't give the new member the group key, because it can't read it.
The member joins as `pending_key`. The next time an owner or admin opens the group,
their browser encrypts the group key with the new member's public key and sends it
with `PATCH /groups/:id/members/:userId`.

### GET /invites

Response `200 OK`: the invitations sent to the logged-in user's email that are still valid,
newest first, one per group, skipping groups the user is already in. Each has `id`,
`groupId`, `role`, `invitedByName`, `expiresAt`, `createdAt` and the `signature` to accept it.

Invitations appear inside the app, so the person inviting doesn't have to send the link:
the email decides who can see and accept the invite. The group's name isn't included,
because it's encrypted with the group key, which the invitee only receives after joining.

### DELETE /invites/:id

Response `204`: the invitation is declined and deleted, so its link stops working too.
Errors: `404` not found, already used, or sent to another email.

### GET /groups/:id/invites

Response `200 OK`: the pending invites (not used, not expired), newest first, each with
`id`, `email`, `role`, `invitedByName`, `expiresAt` and its `link`. The link is rebuilt by
recomputing the HMAC signature, so it's identical to the original one.

Errors: `403` not an owner or admin, `404` group not found.

### DELETE /groups/:id/invites/:inviteId

Response `204`. The invite disappears, so its link stops working (`400 Invalid invite`).
Errors: `403` not an owner or admin, `404` invite not found, already used, or from another group.

### POST /groups/:id/transfer

Request: `{ "userId": "u_4c7e91" }`

Response `200 OK`: `{ "ownerId": "u_4c7e91", "myRole": "admin" }`

The new owner must be an `active` member (`409` otherwise). The old owner becomes `admin`,
so they can keep managing the group or leave it. Errors: `400` transfer to yourself,
`403` not the owner, `404` group or member not found.

### PATCH /groups/:id/members/:userId

Request: `{ "encryptedGroupKey": "..." }`, `{ "role": "admin" }`, or both.

- Sending the key turns a `pending_key` member into `active` (`409` if they already have it).
- Roles: `admin`, `member`, `read-only`. Only the owner can make admins; admins can manage
  `member` and `read-only` users; nobody can change the owner.

Response `200 OK`: `{ "userId": "...", "role": "...", "status": "..." }`

### DELETE /groups/:id/members/:userId

Removes a member, or lets you leave the group if `userId` is your own id
(the owner can't leave: they delete the group instead). Response `204`.

The stars they put on the group's files are deleted.

If the removed member had the key, the group gets `needsRotation: true` and new uploads
are blocked until the key is rotated.

### PUT /groups/:id/keys

Request:

```json
{
  "keyVersion": 3,
  "encryptedName": "Hq4vT8mW...",
  "memberKeys": [{ "userId": "u_8f3a2c", "encryptedGroupKey": "..." }],
  "fileKeys": [{ "fileId": "fi_3j72d2", "encryptedKey": "..." }]
}
```

The browser of an owner or admin generates a new group key, encrypts it for every
remaining active member, and re-encrypts every file's key with it (the files themselves
are not re-encrypted). The group name is encrypted with the group key, so it's re-encrypted
too: otherwise members, who only receive the new key, couldn't read it anymore.

The server accepts the rotation only if:

- `keyVersion` is exactly the current version + 1 (`409` otherwise);
- `memberKeys` contains **every** active member and nobody else, and `fileKeys` contains
  **every** file of the group (`400` otherwise), so nobody gets locked out and no removed
  member gets the new key.

Everything is saved in one transaction. Response `200`: `{ "keyVersion": 3, "needsRotation": false }`.

Limit: files a removed member already downloaded can't be revoked, as in any sharing system.

### GET /groups/:id/activity

Response `200 OK`: up to 50 events, newest first:

```json
[
  {
    "id": "act_c41b88",
    "action": "member_removed",
    "details": { "targetUserId": "u_9e2f10" },
    "actorId": "u_8f3a2c",
    "actorName": "Nichita",
    "targetName": "Sebastiano",
    "createdAt": "2026-11-12T16:05:00.123Z"
  }
]
```

Events are recorded by the server, in the same transaction as the action, so they can't be
forged by clients. Details only contain ids, never names or contents.

### GET /activity/groups

Response `200 OK`: up to 100 events, newest first, with the same fields as
`GET /groups/:id/activity` plus `groupId`. Only groups the user is in now are included:
after leaving a group, its events disappear from the list.

Group and file names are not in the answer, because the server can't read them: the
browser matches the ids with the names it decrypts.

### GET /activity/security

Response `200 OK`: up to 100 events, newest first:

```json
[
  {
    "id": "sec_7be20c41d9f3",
    "action": "login_failed",
    "device": "Chrome on macOS",
    "createdAt": "2026-12-22T13:05:00.123Z"
  }
]
```

Events: `account_created`, `login`, `login_failed`, `password_changed`, `password_reset`
(with the recovery key), `recovery_failed`, `logout_all`.

A failed attempt is recorded after the `401` was sent, and only if the email has an
account. The answer is the same either way and never waits for the log, so the log can't be used to
find out which emails are registered.
