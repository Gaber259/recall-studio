# Recall Studio

## Simplified Study Experience

The only active bundled deck is Goethe A2 Vocabulary. The starter, German Practice, and
Language Reactor bundled cards are retired on load, including existing account
snapshots; matching Goethe progress and personal imports are preserved.
Decks, favorites, imports, and content management remain available from the top
controls and Settings. Statistics show a mastery ring, today's reviews, and due
reviews on larger screens. Deck scope is on the left and available in Settings.

A seven-step guided tour appears once per browser/device profile. Completing,
skipping, or dismissing it stores a device-local flag, independent of accounts.
Settings includes Replay tutorial. Clearing browser storage resets this flag.
`node scripts/check-simplified.mjs` verifies the tour, replay, and responsive UI.
`npm test` runs the scheduler and all Node suites. Historical deck and rank
fixtures are tested separately and never bundled into the web app.

React flashcards with oral and typed practice, Excel imports, spaced repetition,
favorites, dark mode, and account-based cloud progress.

[Design process](docs/design-process.md): the mobile redesign, study flow, and
typing feedback, with screenshots from the iterations.

## Run Locally

Requires Node.js 22.12 or later.

```powershell
npm.cmd install
npm.cmd run dev
```

Open the URL printed by Vite. To test the account endpoints locally, use
`npx.cmd netlify-cli dev` instead of the plain Vite server.

### Use Your Online Account Locally

```powershell
npm.cmd run dev:cloud
```

Open the URL printed by Vite. This serves the local React code but sends account
and progress requests to `https://gorgeous-gumption-60de86.netlify.app` through a
same-origin development proxy. Sign in with that site's existing account. Local
and online browser sessions are separate; signing in here does not sign in your
other browser tab. Reviews made while signed in update your real online progress.
Guest data is never automatically uploaded into an account.

The connected mode requires the account and progress functions to be deployed to
that same site. Plain `npm run dev` serves only the UI. Netlify Dev is useful for
developing the backend, but its default Blobs store is a separate local sandbox,
not your production progress. Do not use Decards accounts for the Gorgeous site.

An optional server-only `FLASHCARD_CLOUD_URL` in `.env.local` can select a different
HTTPS site origin. Never put a Netlify access token or password in browser code.

## Build and Deploy

```powershell
npm.cmd run build
npx.cmd netlify-cli deploy --prod --dir=dist --functions=netlify/functions --no-build
```

Check `npx.cmd netlify-cli status` before deploying to confirm the intended site.
Deploy the app and functions together: dragging `dist` into Netlify updates only
the frontend, not the account or cloud-progress endpoints.

After publishing, run `npm.cmd run check:deployment`. This verifies that every
account URL serves JSON rather than the SPA fallback, checks method/input/origin
validation, and confirms progress is protected. The check uses no credentials
and cannot create accounts, send emails, consume links, or save progress.

## Verification

```powershell
npm.cmd run test:scheduler
npm.cmd run test:accounts
npm.cmd run build
```

Browser regression scripts are in `scripts`. They accept a Playwright module path
as their first argument and use `TEST_APP_URL` when the preview is not on port 5173.

## Imported Netlify Changes

The October 13 export uses Identity 2 and PWA cache version 5. These changes are
integrated with the editable React source and the existing Blobs cloud-progress
backend. The October 21 account fix gives each account URL its own deployable
function; the imported shared-function aliases failed live route verification.

The English/German direction icon is available beside the favorite star on both
word and sentence cards, including typed cards. It changes the current prompt
without grading the card. On typed cards it swaps the prompt and answer languages,
clears any draft/correction, and focuses the new answer field. The choice is saved
per card with guest or account progress; older cards default to German answers.
PWA cache version 14 delivers the latest
interface updates without deleting locally saved progress.

Example sentences start collapsed. A quick tap on an oral card reveals its example;
the next tap flips the card. Cards without an example flip immediately.
Typed cards use the linked vocabulary's full English/German example pair, with
the focus vocabulary colored green and underlined with a dashed line. Word type
and duplicate examples are omitted. Standalone sentence cards retain their full
translation pair; imports without both example sentences retain their original prompt.
Typing corrections align text, flag localized differences and show the reference.
They never choose or override a difficulty
rating: the learner's Again/Hard/Good/Easy selection controls scheduling and recall
progress, including the existing three spaced, self-rated typed recalls for mastery.

The imported `20260816110203_create_user_progress` SQL migration is preserved
unchanged. It describes the prior database setup; the current cloud-progress
endpoint still uses the `flashcard-progress` Blobs store. Importing these files
does not migrate or copy any production user data.

See [account details](docs/accounts.md) and [learning model](docs/learning-model.md).
See [sentence practice and correction research](docs/sentence-practice.md).

## Archived Language Reactor Deck

The historical test fixture **Language Reactor - 14 Nov 2026** contains:
167 words with subtitle examples and 35 standalone phrases, grouped by video
title or source. Word definitions become the English meanings; the export's
`Subtitle` and `Translation` columns supply the German/English sentence pair.
No missing articles or translations are invented. Phrase rows do not generate
duplicate example cards. Source details remain in the card's info menu.

New bundled cards merge into existing guest and account progress when the app
loads, preserving reviews, favorites, imports, and deleted-card IDs. Refresh or
reopen the installed app online to receive the release; no Excel import on the
phone is required.

`npm run test:bundled` checks the mapping, card links, stable IDs, and merging.
The deterministic data import can be verified against the original file with
`node scripts/import-language-reactor.mjs <export.xlsx> --check`.

The two user-provided rank lists identify 98 existing words across eight bands
from **Rank 101-200** through **Rank 2,001-2,500**. Those words and their linked
practice cards use rank-based categories; the exact rank is visible on the card
and in its library preview. Bands are sorted numerically. Unranked entries keep
their source categories. Ranks are matched using the saved item's lemma (with
reflexive forms supported), not guessed from a translation or substring.
Rank metadata is applied after stable card IDs are generated, so no duplicate
cards or review resets are needed. Original examples and translations are kept.
`npm run test:ranks` checks every rank, range ordering, lemma matching, and
progress preservation; `scripts/check-word-ranks.mjs` exercises the UI and an
isolated signed-in account on desktop and phone viewports.
