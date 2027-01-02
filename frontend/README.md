# Frontend

VaultShare web interface.

- `mockup/`: the first static HTML and CSS mockups of the main pages
- `app/`: the React app (Vite, JavaScript). All encryption happens here, in the browser,
  through the Web Crypto API: the server only ever receives encrypted data.

## Structure of `app/src/`

- `main.jsx`, `App.jsx`: entry point and routes
- `crypto.js`: all the cryptography (key derivation, key pairs, recovery key, files, names, group keys)
- `account.js`: sign-up, login, account recovery, password change and account deletion, built on `crypto.js`
- `vault.js`, `groups.js`, `favorites.js`, `activity.js`: files and folders, groups, favorites, and activity, built on `api.js` and `crypto.js`
- `expiry.js`, `located-files.js`: expiry dates and reminders, lists that mix personal and group files
- `preview.js`: the tab that shows a decrypted file
- `file-lists.js`: the date filter of the search, and sorting
- `api.js`: client for the backend API (token, errors, automatic logout on `401`)
- `auth/`: the session, kept **in memory only** (never in `localStorage`)
- `components/`: layout, route protection, recovery key screen, server status
- `pages/`: login, sign-up, recovery, vault, favorites, expiring documents, group, invitations, activity, settings
- `styles.css`: styles, based on the mockups

## Run

Start the backend first (`cd ../backend && npm run dev`), then:

```bash
cd app
npm install
npm run dev     # http://localhost:5173
```

Vite forwards every `/api` request to the backend on port 5678.

For the production setup, run `npm start` in the main project folder: it builds the app into
`app/dist/` and Express serves it on the same address as the API.

## Tests

```bash
npm test
```

Tests for `crypto.js`, `expiry.js` and `file-lists.js`, run in Node, which has the same Web Crypto API as the browser.
