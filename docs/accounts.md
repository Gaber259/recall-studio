# Accounts and Cloud Progress

The app uses the existing Netlify Identity service and the `flashcard-progress` Blobs store. Existing account IDs and blob keys (`user-<id>.json`) are retained.

## Account Flow

- Email/password login validates the returned user before loading progress. Passwords are sent to the server endpoint and are never stored in app progress or browser caches.
- Signup requires matching passwords of at least eight characters. Existing shorter passwords can still be used to sign in. If email confirmation is required, account creation shows a confirmation message instead of pretending the user is signed in.
- Confirmation, recovery, and invitation tokens are read from the URL hash, removed from browser history, and sent once to the server. React Strict Mode does not redeem a confirmation token twice.
- Password recovery sends an email without revealing whether an address is registered. Recovery and invitation links allow the user to set a password. If password creation succeeds but automatic login fails, the user is directed to sign in with the new password.
- Expiring access tokens are refreshed on account lookup and progress requests. Session cookies are set and refreshed through the Netlify server runtime.
- Account actions appear in the account popup. A failed sign-out leaves the signed-in account visible and provides a retry; it does not pretend that server cookies were cleared.

## Progress Ownership

Guest progress remains under the original `recall-studio-state-v1` key. Account caches use `recall-studio-state-v1:account:<id>`. Unsynced tab changes also have a session-storage copy. Signing out restores the guest profile; another account's progress is not copied into it.

A new account starts with its own preloaded decks. The account popup offers **Import guest progress** while the account is empty. That explicit action is the only automatic-UI path that copies guest data into an account.

Cloud writes start only after that user's progress has loaded. Failed or malformed reads pause cloud writes; locally cached account progress can still be retained. A later successful retry checks the server revision before uploading pending changes.

Every progress request supplies the expected account ID. The server derives the actual user from the authenticated session and rejects a mismatch, preventing a pending save from being written into an account selected in another tab.

Saves are serialized within a tab. Blobs reads use strong consistency and writes use the last-read ETag (`onlyIfMatch`, or `onlyIfNew` for a new account). A stale write reports a conflict without overwriting newer cloud progress. The account popup lets the user explicitly choose **Load cloud progress** or **Use this device's progress**. The app does not merge two independently edited snapshots automatically.

Sign-out/account changes propagate through browser storage events. Authentication and progress responses use `Cache-Control: no-store`; the service worker excludes `/.netlify/` routes.

## Deployment and Verification

The canonical account site is `gorgeous-gumption-60de86.netlify.app`. Identity users
and Blobs stores belong to a site, not to the source folder. Deploying the same
frontend to Decards does not move accounts, SQL data, or saved progress. Confirm
the project with `netlify status` before deploying; `netlify link --name` will not
switch an already linked checkout, so unlink the local checkout first when needed.

For a local UI using the real online account and progress backend, run
`npm run dev:cloud`. The Vite-only proxy forwards `/.netlify/functions/` and
`/.netlify/identity/` to the canonical site's HTTPS API. It checks the local
browser's origin before rewriting the upstream Origin header, and rewrites remote
cookie domains to host-only local cookies without removing Secure or HttpOnly.
No administrative token is exposed to the frontend and production builds do not
include this proxy. Login must be performed separately in each browser origin.
Signed-in study in this mode uses real cloud progress; it is not a test sandbox.

`npm run test:cloud` exercises the development proxy against an isolated local
server, including origin rejection, cookie protections, and request forwarding.

Deploy the frontend and Netlify Functions together from this project root. The dependency lockfile includes the updated Blobs SDK. Publishing `dist` alone does not install the server functions.

The imported Netlify account changes use `@netlify/identity` 2. Each of the six account endpoints has its own deployable file under `netlify/functions`, forwarding to its implementation under `netlify/lib/accounts`. Live verification found that the previous shared-function aliases did not reliably serve these reserved function URLs, so the application no longer depends on custom aliases. The handlers retain bounded JSON validation, origin checks, verified user identity, signup confirmation, expired-session refresh, recovery/invite completion, and the original cloud-progress contracts. PWA cache version 6 is included in `public/sw.js`.

The source contains `.netlify/features/netlify-identity` as the imported Identity feature marker. It does not change registration or email-confirmation settings. The downloaded historical `20260816110203_create_user_progress` migration is preserved unchanged; the current `flashcard-state` handler continues to use Blobs. No production database migration or user-data transfer was run as part of the local import.

Identity must be enabled on the deployed project. Email confirmation, invitation, and recovery links must point to this app's deployed URL. Run `netlify dev` for the local functions runtime; the plain Vite server supports guest study and displays an unavailable-service error when account endpoints are absent.

`npm run test:accounts` exercises the server handlers and installed Identity/GoTrue SDK against an isolated provider transport and blob store. It checks validation, origin protection, secure cookie attributes, signup confirmation, session refresh, account ownership, conditional writes, error responses, and link completion. These tests require Node.js with module mocking support (Node 22.3+).

`node scripts/check-accounts.mjs` exercises the actual React UI against an isolated simulated backend. An optional argument can point to an existing Playwright `index.mjs`. Tests cover incorrect passwords, account switching, new-account isolation, explicit guest import, failed reads, failed logout, stale saves, expired sessions, callbacks, reload, and cross-tab logout.

The tests do not send real email or create production accounts. Live Identity configuration, email delivery, and actual production cookie behavior must be checked after deployment.

## References

- [Netlify Identity in functions](https://docs.netlify.com/manage/security/secure-access-to-sites/identity/use-identity-in-functions/)
- [Netlify Identity emails and callbacks](https://docs.netlify.com/manage/security/secure-access-to-sites/identity/identity-generated-emails/)
- [Netlify Blobs conditional writes](https://docs.netlify.com/build/data-and-storage/netlify-blobs/)
