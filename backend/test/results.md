# VaultShare API test results

Run on 2027-01-02 17:56 UTC with Node.js v26.12.0, in 14.7 s.

**All 227 tests passed.** ✅

## Summary

| Area | Passed | Failed | Not run |
| --- | ---: | ---: | ---: |
| Auth | 29 | 0 | 0 |
| Folders | 10 | 0 | 0 |
| Files | 17 | 0 | 0 |
| Groups | 41 | 0 | 0 |
| Key rotation | 16 | 0 | 0 |
| Account deletion | 6 | 0 | 0 |
| Rate limiting | 4 | 0 | 0 |
| Profile | 8 | 0 | 0 |
| Folder moves | 8 | 0 | 0 |
| Group rename | 7 | 0 | 0 |
| Invite roles | 4 | 0 | 0 |
| My invitations | 7 | 0 | 0 |
| Activity page | 18 | 0 | 0 |
| Favorites | 19 | 0 | 0 |
| Expiry dates | 14 | 0 | 0 |
| Website | 13 | 0 | 0 |
| Security headers | 6 | 0 | 0 |
| **Total** | **227** | **0** | **0** |

## All tests

### Auth

- ✅ Registration and login › registers an account and stores the email in lowercase _(98 ms)_
- ✅ Registration and login › refuses a second account with the same email, even with different capitals (409) _(52 ms)_
- ✅ Registration and login › refuses a registration with a missing field (400) _(2 ms)_
- ✅ Registration and login › refuses fields that are not text (400) _(1 ms)_
- ✅ Registration and login › refuses a body that is not valid JSON (400) _(1 ms)_
- ✅ Registration and login › logs in with the right key and returns a token, the user and their encrypted keys _(32 ms)_
- ✅ Registration and login › accepts the email with different capitals at login _(27 ms)_
- ✅ Registration and login › refuses a wrong key (401) _(26 ms)_
- ✅ Registration and login › answers an unknown email exactly like a wrong key, so emails can't be discovered _(54 ms)_
- ✅ Tokens › blocks protected routes without a token (401) _(1 ms)_
- ✅ Tokens › refuses a token whose content was changed to another user (401) _(1 ms)_
- ✅ Tokens › refuses an unsigned token (alg: none) (401) _(1 ms)_
- ✅ Tokens › returns the profile with the storage usage, and no secrets _(5 ms)_
- ✅ Password change › refuses the change if the current password is wrong (403), without ending the session _(33 ms)_
- ✅ Password change › changes the password and returns a new token _(65 ms)_
- ✅ Password change › logs out every other session, but the new token works _(4 ms)_
- ✅ Password change › the old password stops working and the new one works _(56 ms)_
- ✅ Log out everywhere › invalidates every token of the user _(120 ms)_
- ✅ Account recovery › refuses a wrong recovery key (401) _(31 ms)_
- ✅ Account recovery › answers an unknown email exactly like a wrong recovery key _(56 ms)_
- ✅ Account recovery › returns the backup copy of the private key for the right recovery key _(27 ms)_
- ✅ Account recovery › refuses to finish with a wrong recovery key (401) _(29 ms)_
- ✅ Account recovery › sets a new password and a new recovery key, and logs out old sessions _(88 ms)_
- ✅ Account recovery › the old password stops working, the new one works with the new keys _(61 ms)_
- ✅ Account recovery › the old recovery key can't be used again, the new one works _(58 ms)_
- ✅ Server › reports that the database is connected _(2 ms)_
- ✅ Server › answers unknown routes with a JSON 404 _(1 ms)_
- ✅ Server › doesn't reveal which framework it uses (no X-Powered-By header) _(1 ms)_
- ✅ Server › only lets the VaultShare frontend read its answers (CORS) _(1 ms)_

### Folders

- ✅ creates a folder with an encrypted name _(4 ms)_
- ✅ refuses a plain-text name (400) _(2 ms)_
- ✅ creates a subfolder inside a folder _(2 ms)_
- ✅ lists only the top-level folders when no parent is given _(2 ms)_
- ✅ lists the subfolders of a folder _(1 ms)_
- ✅ refuses a parentId that is not a single value (400) _(1 ms)_
- ✅ renames a folder _(4 ms)_
- ✅ hides the folders from other users _(1 ms)_
- ✅ doesn't let other users rename, delete or add subfolders to them (404) _(6 ms)_
- ✅ deleting a folder also deletes its subfolders and their files, and frees the space _(18 ms)_

### Files

- ✅ Upload › uploads an encrypted file and stores it on disk under its id _(16 ms)_
- ✅ Upload › charges the file's size to the uploader's quota _(2 ms)_
- ✅ Upload › refuses a file whose SHA-256 doesn't match, and keeps nothing of it (400) _(3 ms)_
- ✅ Upload › refuses an upload without the file (400) _(2 ms)_
- ✅ Upload › refuses metadata that is not valid JSON (400) _(2 ms)_
- ✅ Upload › refuses a file in a folder and in a group at the same time (400) _(2 ms)_
- ✅ Upload › refuses an upload into another user's folder (404) _(4 ms)_
- ✅ Upload › refuses files larger than 100 MB, and keeps nothing of them (413) _(210 ms)_
- ✅ Reading › lists the user's files _(3 ms)_
- ✅ Reading › downloads exactly the bytes that were uploaded, as raw data _(3 ms)_
- ✅ Reading › doesn't let another user read, download, change or delete the file (404) _(5 ms)_
- ✅ Changes › moves a file into a folder _(6 ms)_
- ✅ Changes › renames a file and changes its tags in one request _(3 ms)_
- ✅ Changes › moves the file back to the top level and removes its tags _(2 ms)_
- ✅ Changes › refuses an empty change (400) _(1 ms)_
- ✅ Changes › refuses to move a file into another user's folder (404) _(2 ms)_
- ✅ Delete › deletes a file, removes it from disk and frees the space _(5 ms)_

### Groups

- ✅ Creating groups › creates a group with the creator as its active owner _(7 ms)_
- ✅ Creating groups › lists the group with the user's role and own copy of the key _(3 ms)_
- ✅ Creating groups › shows the group only to its members (404 for anyone else) _(4 ms)_
- ✅ Invites › refuses to invite someone as owner (400) _(2 ms)_
- ✅ Invites › creates an invite link that contains the server's signature _(3 ms)_
- ✅ Invites › lists pending invites, with a link identical to the original _(3 ms)_
- ✅ Invites › hides the pending invites from outsiders (404) _(11 ms)_
- ✅ Invites › refuses a forged signature (400) _(4 ms)_
- ✅ Invites › refuses an invite used by a different account (403) _(2 ms)_
- ✅ Invites › lets the invited person join, without the group key yet (pending_key) _(4 ms)_
- ✅ Invites › refuses to use the same invite twice (410) _(2 ms)_
- ✅ Invites › refuses an expired invite (410) _(7 ms)_
- ✅ Invites › cancels a pending invite, which then stops working _(7 ms)_
- ✅ Members and keys › a member still waiting for the key can't see the group's files (403) _(1 ms)_
- ✅ Members and keys › a member without the key can't send keys or invite people (403) _(2 ms)_
- ✅ Members and keys › the owner sends the group key and the member becomes active _(3 ms)_
- ✅ Members and keys › the key can't be sent twice (409) _(1 ms)_
- ✅ Members and keys › members see each other's public keys, but only their own copy of the group key _(2 ms)_
- ✅ Group files › a read-only member can't upload (403) _(9 ms)_
- ✅ Group files › a member can upload with the current key version _(9 ms)_
- ✅ Group files › refuses a group upload without the key version (400) _(3 ms)_
- ✅ Group files › refuses a group upload with an outdated key version (409) _(3 ms)_
- ✅ Group files › group files don't appear in the uploader's personal vault _(2 ms)_
- ✅ Group files › every active member can list and download the group's files _(10 ms)_
- ✅ Group files › a member can't delete someone else's file (403) _(2 ms)_
- ✅ Group files › the owner can delete any group file, and the space goes back to the uploader _(5 ms)_
- ✅ Admins › only the owner can make admins _(4 ms)_
- ✅ Admins › an admin can change members' roles, but can't touch the owner _(5 ms)_
- ✅ Admins › the owner can't leave the group (403) _(1 ms)_
- ✅ Activity log › records every kind of action, newest first _(5 ms)_
- ✅ Activity log › shows who was involved, using ids and names but never file names _(3 ms)_
- ✅ Activity log › hides the activity log from outsiders (404) _(2 ms)_
- ✅ Leaving and transferring ownership › a member who leaves loses access to the group and its files _(11 ms)_
- ✅ Leaving and transferring ownership › after a member with the key leaves, the group needs a new key _(1 ms)_
- ✅ Leaving and transferring ownership › can't transfer the group to yourself (400) _(1 ms)_
- ✅ Leaving and transferring ownership › can't transfer the group to a member who doesn't have the key yet (409) _(6 ms)_
- ✅ Leaving and transferring ownership › only the owner can transfer the group (403) _(1 ms)_
- ✅ Leaving and transferring ownership › transfers the group: the new owner becomes owner and the old one admin _(4 ms)_
- ✅ Leaving and transferring ownership › the old owner can leave after the transfer _(2 ms)_
- ✅ Deleting groups › only the owner can delete the group (403) _(1 ms)_
- ✅ Deleting groups › deleting a group removes its files from disk and frees each uploader's space _(7 ms)_

### Key rotation

- ✅ removing a member who never had the key doesn't require a rotation _(10 ms)_
- ✅ removing a member who had the key marks the group for rotation _(5 ms)_
- ✅ blocks new uploads until the key is rotated (409) _(3 ms)_
- ✅ the removed member can't rotate the key (404) _(3 ms)_
- ✅ a simple member can't rotate the key (403) _(1 ms)_
- ✅ refuses a rotation without the group name re-encrypted with the new key (400) _(1 ms)_
- ✅ refuses a rotation that skips a version (409) _(2 ms)_
- ✅ refuses a rotation that forgets a file (400) _(3 ms)_
- ✅ refuses a rotation that forgets a member (400) _(2 ms)_
- ✅ refuses a rotation that gives the new key to the removed member (400) _(3 ms)_
- ✅ rotates everything in one step: new version, new member keys and re-wrapped file keys _(12 ms)_
- ✅ refuses uploads with the old key version and accepts the new one _(7 ms)_
- ✅ records the rotation in the activity log _(3 ms)_
- ✅ rotates the key of a group with 2000 files _(232 ms)_
- ✅ refuses large requests everywhere else (413) _(2 ms)_
- ✅ refuses a large rotation without a token (401) _(1 ms)_

### Account deletion

- ✅ refuses a wrong password (403), without ending the session _(40 ms)_
- ✅ refuses while the user still owns a group, and says which ones (409) _(48 ms)_
- ✅ deletes the account and every file the user uploaded, personal or shared _(66 ms)_
- ✅ the old token stops working and the account can't log in anymore (401) _(28 ms)_
- ✅ the groups the user was in need a new key, and the user's files are gone from them _(4 ms)_
- ✅ past actions stay in the group's log, without a name _(3 ms)_

### Rate limiting

- ✅ successful logins don't count towards the limit _(137 ms)_
- ✅ after 3 failed logins, the next attempt is blocked (429) _(81 ms)_
- ✅ once blocked, even the right password is refused (429) _(1 ms)_
- ✅ limits how many accounts can be created from the same address (429) _(107 ms)_

### Profile

- ✅ changes the name, trimming the spaces around it _(11 ms)_
- ✅ the next login returns the new name _(27 ms)_
- ✅ group members see the new name _(14 ms)_
- ✅ refuses empty, blank, too long or non-text names (400) _(6 ms)_
- ✅ accepts a name of exactly 100 characters _(2 ms)_
- ✅ needs a valid token (401) _(1 ms)_
- ✅ shows how much of the storage is used by files uploaded to groups _(16 ms)_
- ✅ registration applies the same rules to the name (400) _(1 ms)_

### Folder moves

- ✅ moves a folder together with its subfolders and files _(9 ms)_
- ✅ moves a folder back to the top level (parentId null) _(4 ms)_
- ✅ refuses to move a folder into itself (400) _(2 ms)_
- ✅ refuses to move a folder into its own subfolder, at any depth (400) _(8 ms)_
- ✅ refuses a destination that belongs to someone else or doesn't exist (404) _(3 ms)_
- ✅ doesn't let other users move the folder (404) _(2 ms)_
- ✅ renames and moves in the same request _(2 ms)_
- ✅ refuses an invalid parentId or a request with nothing to change (400) _(2 ms)_

### Group rename

- ✅ the owner renames the group, and every member sees the new encrypted name _(6 ms)_
- ✅ an admin can rename the group too _(2 ms)_
- ✅ members, read-only members and members still waiting for the key can't (403) _(4 ms)_
- ✅ someone outside the group gets 404 _(1 ms)_
- ✅ refuses a missing name or key version (400) _(1 ms)_
- ✅ refuses a name encrypted with an outdated key version (409) _(2 ms)_
- ✅ refuses a rename while the key must be rotated (409) _(4 ms)_

### Invite roles

- ✅ the owner can invite admins _(2 ms)_
- ✅ an admin can invite members and read-only members _(3 ms)_
- ✅ an admin can't invite another admin (403) _(1 ms)_
- ✅ an admin still waiting for the group key can't invite anyone (403) _(1 ms)_

### My invitations

- ✅ shows the invites sent to my email, with who sent them and the role _(6 ms)_
- ✅ shows a group only once, even when it was invited twice _(3 ms)_
- ✅ never shows invites meant for someone else _(2 ms)_
- ✅ someone else can't decline my invite (404) _(2 ms)_
- ✅ accepting from the list works without the link, and the invitation disappears _(6 ms)_
- ✅ declining removes the invite, and its link stops working _(5 ms)_
- ✅ needs a valid token (401) _(1 ms)_

### Activity page

- ✅ Groups tab › merges the events of all my groups, newest first _(3 ms)_
- ✅ Groups tab › says who did what, and to whom _(1 ms)_
- ✅ Groups tab › never shows events of groups I'm not in _(2 ms)_
- ✅ Groups tab › hides a group's events after I leave it _(5 ms)_
- ✅ Groups tab › records the key handover once, even when two requests arrive together _(9 ms)_
- ✅ Groups tab › needs a valid token (401) _(1 ms)_
- ✅ Security tab › records the sign-up and the login, newest first _(2 ms)_
- ✅ Security tab › shows a short device label, never the full browser string _(83 ms)_
- ✅ Security tab › records a login with the wrong password _(27 ms)_
- ✅ Security tab › answers the same for an unknown email, and records nothing _(235 ms)_
- ✅ Security tab › records a wrong recovery key _(50 ms)_
- ✅ Security tab › records a password change _(61 ms)_
- ✅ Security tab › records a password reset with the recovery key _(102 ms)_
- ✅ Security tab › records logging out from every device _(30 ms)_
- ✅ Security tab › shows only my own events _(1 ms)_
- ✅ Security tab › deletes events older than 90 days _(30 ms)_
- ✅ Security tab › deleting the account deletes its log _(31 ms)_
- ✅ Security tab › needs a valid token (401) _(1 ms)_

### Favorites

- ✅ Star and unstar › a new file is not a favorite, and the list starts empty _(3 ms)_
- ✅ Star and unstar › stars a personal file, and the vault list shows it _(3 ms)_
- ✅ Star and unstar › starring twice changes nothing _(2 ms)_
- ✅ Star and unstar › lists personal and group favorites together, the latest star first _(3 ms)_
- ✅ Star and unstar › returns what the browser needs to decrypt a favorite _(2 ms)_
- ✅ Star and unstar › renaming a file keeps its star _(2 ms)_
- ✅ Star and unstar › removes a star, and removing it twice changes nothing _(4 ms)_
- ✅ Privacy and access › another member doesn't see my star _(3 ms)_
- ✅ Privacy and access › a star leaves no trace in the group's activity _(2 ms)_
- ✅ Privacy and access › a read-only member can star a group file, without touching other stars _(4 ms)_
- ✅ Privacy and access › someone without access can't star or unstar a file (404) _(6 ms)_
- ✅ Privacy and access › a member still waiting for the key can't star a file (404) _(83 ms)_
- ✅ Privacy and access › a file that doesn't exist can't be starred (404) _(1 ms)_
- ✅ Privacy and access › needs a valid token (401) _(1 ms)_
- ✅ When files or members go away › a removed member loses their stars in the group, but keeps the personal ones _(12 ms)_
- ✅ When files or members go away › coming back to the group doesn't bring old stars back _(6 ms)_
- ✅ When files or members go away › deleting a file deletes its stars _(7 ms)_
- ✅ When files or members go away › deleting a folder deletes the stars of the files inside _(10 ms)_
- ✅ When files or members go away › deleting the group deletes the stars on its files _(6 ms)_

### Expiry dates

- ✅ Setting the date › a new file has no expiry date, and the list starts empty _(2 ms)_
- ✅ Setting the date › sets a date, and changes nothing else in the file _(3 ms)_
- ✅ Setting the date › changes the date _(3 ms)_
- ✅ Setting the date › renaming a file keeps its date _(2 ms)_
- ✅ Setting the date › null removes the date, and the file is still there _(5 ms)_
- ✅ Setting the date › a file can be uploaded with its date _(9 ms)_
- ✅ Setting the date › refuses dates that are empty, too long or not text (400) _(4 ms)_
- ✅ Groups and access › every active member sees the date of a group file _(4 ms)_
- ✅ Groups and access › only the uploader, an admin or the owner can change it (403) _(10 ms)_
- ✅ Groups and access › someone without access can't see or set a date (404) _(3 ms)_
- ✅ Groups and access › a personal file with a date is listed only for its owner _(4 ms)_
- ✅ Groups and access › a member still waiting for the key doesn't see the group's files _(83 ms)_
- ✅ Groups and access › a removed member no longer sees them _(5 ms)_
- ✅ Groups and access › needs a valid token (401) _(1 ms)_

### Website

- ✅ One address for everything (npm start) › sends the website at the main address _(20 ms)_
- ✅ One address for everything (npm start) › refreshing a page inside the app works _(5 ms)_
- ✅ One address for everything (npm start) › the page is always checked again, so a new build is seen at once _(1 ms)_
- ✅ One address for everything (npm start) › sends scripts with the right type, and lets the browser keep them _(1 ms)_
- ✅ One address for everything (npm start) › a missing script is a 404, not the page _(2 ms)_
- ✅ One address for everything (npm start) › the API still answers on the same address _(14 ms)_
- ✅ One address for everything (npm start) › an unknown API route is still a JSON 404 _(2 ms)_
- ✅ One address for everything (npm start) › files outside the build can't be reached _(1 ms)_
- ✅ One address for everything (npm start) › invite links point to the same address _(94 ms)_
- ✅ Settings of the production server › PUBLIC_URL changes the address of the invite links _(236 ms)_
- ✅ Settings of the production server › without a build the server stops and says what to do _(126 ms)_
- ✅ Development (npm run dev) › the API server doesn't send the website: Vite does _(4 ms)_
- ✅ Development (npm run dev) › invite links point to the Vite address _(102 ms)_

### Security headers

- ✅ the page has the strict Content Security Policy _(21 ms)_
- ✅ the policy never allows inline or generated code _(2 ms)_
- ✅ API answers and errors have it too _(17 ms)_
- ✅ other sites can't show VaultShare in a frame, guess file types or see invite links _(1 ms)_
- ✅ on localhost HTTPS is not enforced, or the site couldn't be opened _(1 ms)_
- ✅ with an https:// address HTTPS is enforced _(138 ms)_
