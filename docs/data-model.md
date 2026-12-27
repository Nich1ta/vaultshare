# Data model

This document describes the main resources of VaultShare and their fields, as returned
by the API (camelCase). In the MySQL database the same fields use snake_case
(see `backend/db/schema.sql`).

All dates use ISO 8601 format (UTC). Sizes are in bytes.
Every field whose name starts with `encrypted` is encrypted **in the browser**:
the server stores it but can't read it.

## User

```json
{
  "id": "u_8f3a2c",
  "name": "Nichita",
  "email": "nichita@example.com",
  "loginKeyHash": "9f2c1a7e...:4be81d03...",
  "publicKey": "MIIBIjANBgkq...",
  "encryptedPrivateKey": "U2FsdGVkX1...",
  "keySalt": "q8Zt3Lp0...",
  "recoveryKeyHash": "7c1d0b2a...:e91f44c0...",
  "recoveryEncryptedPrivateKey": "Xk9pQ2vL...",
  "tokenVersion": 0,
  "storageUsed": 1288490188,
  "storageLimit": 10737418240,
  "createdAt": "2026-11-02T10:15:00Z"
}
```

| Field                          | Description                                                                                    |
| ------------------------------ | ---------------------------------------------------------------------------------------------- |
| `email`                        | Unique, stored in lowercase                                                                    |
| `loginKeyHash`                 | scrypt hash of `loginKey`, stored as `salt:hash`. The password itself never reaches the server |
| `publicKey`                    | Used by others to share group keys with this user                                              |
| `encryptedPrivateKey`          | The private key, encrypted in the browser with a key derived from the password                 |
| `keySalt`                      | Salt used with PBKDF2 to derive that key from the password                                     |
| `recoveryKeyHash`              | scrypt hash of the value derived from the recovery key                                         |
| `recoveryEncryptedPrivateKey`  | A second copy of the private key, encrypted with the recovery key                              |
| `tokenVersion`                 | Written inside every token. Incremented on password change, recovery and "log out everywhere", which invalidates all older tokens |
| `storageUsed` / `storageLimit` | Quota, 10 GB by default. Every upload is charged to the uploader, also in groups               |

The hashes and the encrypted private keys are never returned by `GET /auth/me`.
Login returns `publicKey`, `encryptedPrivateKey` and `keySalt`, so the browser can unlock the keys.

## Folder

```json
{
  "id": "fo_2b91e4",
  "encryptedName": "Xk2pQ9vL...",
  "ownerId": "u_8f3a2c",
  "parentId": null,
  "createdAt": "2026-11-02T10:15:00Z"
}
```

`parentId` is `null` for top-level folders, or the id of the parent folder.
Folders belong to the personal vault only. Deleting a folder deletes its subfolders
and their files (`ON DELETE CASCADE`, plus the files' bytes on disk).

## File

```json
{
  "id": "fi_3j72d2",
  "folderId": "fo_2b91e4",
  "groupId": null,
  "ownerId": "u_8f3a2c",
  "encryptedName": "pL7wQ2nR...",
  "encryptedTags": "Wm9kQ1xr...",
  "encryptedExpiry": "Rk7sT4bY...",
  "mimeType": "application/pdf",
  "size": 3145728,
  "iv": "9fK2mQ7xR1sL",
  "encryptedKey": "Zt8vN3qP...",
  "sha256": "e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855",
  "favorite": false,
  "createdAt": "2026-11-17T14:32:00Z"
}
```

| Field           | Description                                                                                             |
| --------------- | ------------------------------------------------------------------------------------------------------- |
| `folderId`      | Folder in the personal vault, or `null`                                                                 |
| `groupId`       | Group the file belongs to, or `null` for personal files. A file is in a folder **or** a group           |
| `ownerId`       | Who uploaded the file, and whose quota it uses                                                          |
| `encryptedTags` | The tags as an encrypted JSON array, or `null`. Filtering by tag happens in the browser                 |
| `encryptedExpiry` | The expiry date (`YYYY-MM-DD`) encrypted with the file's key, or `null`. In a group, every member sees it |
| `size`          | Size of the encrypted file in bytes                                                                     |
| `iv`            | Random value used by AES-GCM, different for every file                                                  |
| `encryptedKey`  | The file's AES key, encrypted with the owner's key (personal files) or with the group key (group files) |
| `sha256`        | Hash of the encrypted file, checked by the server on upload and by the browser on download              |
| `favorite`      | `true` if the user making the request starred the file. Not a column: it comes from the table below     |

The encrypted bytes are stored on disk as `backend/uploads/<id>`, never under the original name.

The server can see **whether** a file has an expiry date, but not which date it is. For this reason reminders
appear only inside the app, and can't be sent by email. An expired file is only marked as expired in the
browser: the server never deletes it.

## Favorite

One row per star (table `favorites`, primary key `(userId, fileId)`).

```json
{
  "userId": "u_8f3a2c",
  "fileId": "fi_3j72d2",
  "createdAt": "2026-12-27T14:05:00.123Z"
}
```

A star belongs to one user, so the members of a group can each have their own favorites. It never gives
access to a file: permissions are checked again on every request. Deleting the file or the account deletes
its stars, and so does leaving the group for the stars on its files.

The API never shows a star to other users, but it isn't encrypted: the server knows which files a user starred,
not their names or contents.

## Group

```json
{
  "id": "g_51d0e7",
  "encryptedName": "Hq4vT8mW...",
  "ownerId": "u_8f3a2c",
  "keyVersion": 2,
  "needsRotation": false,
  "createdAt": "2026-11-02T10:15:00Z"
}
```

| Field           | Description                                                                                                                 |
| --------------- | --------------------------------------------------------------------------------------------------------------------------- |
| `keyVersion`    | Increases every time the group key is rotated. Uploads must say which version they used                                     |
| `needsRotation` | `true` after a member who had the key leaves or is removed. New uploads are blocked until an owner or admin rotates the key |

## Group member

One row per member of a group (table `group_members`, primary key `(groupId, userId)`).

```json
{
  "groupId": "g_51d0e7",
  "userId": "u_4c7e91",
  "role": "admin",
  "status": "active",
  "encryptedGroupKey": "Mz3tB8qN...",
  "joinedAt": "2026-11-03T09:40:00Z"
}
```

| Field               | Description                                                                                                                                                   |
| ------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `role`              | One of `"owner"`, `"admin"`, `"member"`, `"read-only"`                                                                                                        |
| `status`            | `"active"`, or `"pending_key"` for a new member who hasn't received the group key yet                                                                         |
| `encryptedGroupKey` | The group's AES key, encrypted with **this member's** public key. `null` while `pending_key`. Each member has a different value, and only they can decrypt it |

## Invite

```json
{
  "id": "inv_7d20a9c4e1b2f803",
  "groupId": "g_51d0e7",
  "invitedBy": "u_8f3a2c",
  "email": "gaia@example.com",
  "role": "member",
  "expiresAt": "2026-12-03T13:15:00Z",
  "usedAt": null,
  "createdAt": "2026-11-26T13:15:00Z"
}
```

| Field       | Description                                                                                |
| ----------- | ------------------------------------------------------------------------------------------ |
| `email`     | Only the account with this email can accept the invite                                     |
| `role`      | Role the new member will receive: `"admin"`, `"member"` or `"read-only"` (never `"owner"`) |
| `expiresAt` | 7 days after creation                                                                      |
| `usedAt`    | When the invite was accepted, or `null`. An invite can be used only once                   |

The invite's HMAC signature is **not stored**: the server recomputes it from these fields
with its secret key, and compares it with the one in the link.

## Activity

```json
{
  "id": "act_c41b88",
  "groupId": "g_51d0e7",
  "actorId": "u_8f3a2c",
  "action": "member_removed",
  "details": { "targetUserId": "u_9e2f10" },
  "createdAt": "2026-11-12T16:05:00.123Z"
}
```

| Field       | Description                                                                                                                                                            |
| ----------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `actorId`   | The user who performed the action, or `null` if their account was deleted                                                                                              |
| `action`    | One of `"group_created"`, `"member_joined"`, `"member_left"`, `"member_removed"`, `"role_changed"`, `"key_sent"`, `"key_rotated"`, `"file_uploaded"`, `"file_deleted"`, `"ownership_transferred"` |
| `details`   | JSON with ids only (e.g. `targetUserId`, `fileId`, `role`, `keyVersion`), never names or contents                                                                      |
| `createdAt` | With milliseconds, so events in the same second keep their order                                                                                                       |

## Security event

```json
{
  "id": "sec_7be20c41d9f3",
  "userId": "u_8f3a2c",
  "action": "login_failed",
  "device": "Chrome on macOS",
  "createdAt": "2026-12-22T13:05:00.123Z"
}
```

| Field    | Description                                                                                                                                                   |
| -------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `userId` | The account the event is about. Only this user can read it; deleting the account deletes its events                                                           |
| `action` | One of `"account_created"`, `"login"`, `"login_failed"`, `"password_changed"`, `"password_reset"`, `"recovery_failed"`, `"logout_all"`                          |
| `device` | Browser and system, taken from the `User-Agent` header, or `null` if unknown. The full header and the IP address are not stored, to keep as little as possible |

Events older than 90 days are deleted the next time the account is used: after a successful login or sign-up, or after logging out everywhere.
