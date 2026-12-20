# Recall Studio

[Try the live app](https://gorgeous-gumption-60de86.netlify.app/) · [Source code](https://github.com/Gaber259/recall-studio) · [Design process](docs/design-process.md)

I started this project while learning German. I could recognize a word on a card, flip it over, and still struggle to use it in a sentence. Recall Studio turns that gap into a study routine: recognize a word, recall it from English, then write it in context.

![Direct sentence practice in the Communication category](docs/screenshots/sentence-study.png)

## From a word to a sentence

1. **Recognize.** In Normal mode, start with a German word. A short tap reveals an example; the next tap flips the card. Long-press or select text without grading it.
2. **Recall.** Hard, Good or Easy moves a new word into reverse practice. Two successful English-first recalls unlock the linked typing task. Again resets the reverse streak.
3. **Write.** Translate the whole example sentence. The highlighted word is the focus, not the only part to type. Without a translated example pair, the original word prompt is used. Switch directions with the arrows.
4. **Compare and rate.** The checker aligns characters, ignores whitespace and preserves capitalization and umlauts. It compares with one reference, so a valid alternative translation may differ. The learner, not the text comparison, chooses the rating.

Oral mode keeps flip cards available. Typed mode goes directly to writing. Separate sentence exercises normally unlock after Easy on their linked vocabulary. Selecting a sentence category explicitly starts targeted practice without unlocking those sentences in the mixed deck.

## How scheduling works

The [FSRS-inspired scheduler](src/utils/fsrsScheduler.js) estimates difficulty, stability and recall probability from ratings and elapsed time. It uses desired retention to set future intervals. This is a custom implementation, not the official FSRS library.

The [session queue](src/utils/queueManager.js) combines due cards with eligible practice. Repetition within a session is distinct from the next scheduled date. Again, Hard, Good and Easy target positions 1, 3, 7 and 12 cards ahead when eligible. Queue length and recall gates can change those distances.

The [recall rules](src/utils/recallProgress.js) require three counted typed successes. After the first, the next one can count after 10 other reviews or 5 minutes. After the second, the gap is 20 reviews or 15 minutes. Again resets the streak. A session targets 20 mastered items by default, adjustable in Settings.

## Reading the graphs

<img src="docs/screenshots/learning-activity.png" alt="Weekly learning activity with sample data" width="62%"> <img src="docs/screenshots/mobile-study.png" alt="Mobile study view" width="32%">

Open the chart icon beside Settings. The [activity report](src/utils/learningStats.js) uses the current profile's saved review history across all decks. The screenshot uses sample data.

- **Words mastered** counts the first recorded mastery of each linked vocabulary item. Relearning it or completing its separate sentence exercise does not add another word.
- **Reviews** counts all ratings, including sentence work. The colored bar shows the distribution of self-ratings, not automatic accuracy.
- **Pace** averages complete calendar weeks (starting Monday) or months in the displayed window, including inactive periods. Until a full period exists, the panel shows the current count. Dates use the device's local time.
- **Deck progress** is a current snapshot, not a historical total. Goethe A2 has 286 vocabulary entries, 858 physical cards and 572 study items because the oral and typed word share one item. Empty Favorites starts at 0%.

## Design and engineering

I built the React and Vite interface around short study sessions. Early versions put scheduling details beside the card. Phone testing revealed overlapping examples and hard-to-reach controls, so the study screen now keeps the ratings close to the prompt and moves detailed graphs into a dialog. A first-visit tour is replayable from Settings.

Excel imports map named columns rather than positions. Stable card IDs link word and sentence practice and let the app reconcile built-in content with saved reviews, favorites and deletions. Guest progress stays local. Signed-in sessions use Netlify Identity, Functions and Blobs, with revision checks to prevent stale writes. The service worker caches the app shell separately from account requests.

[Interface iterations](docs/design-process.md) · [Learning model](docs/learning-model.md) · [Sentence feedback](docs/sentence-practice.md) · [Account architecture](docs/accounts.md)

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
npm.cmd test
npm.cmd run build
```

Browser regression scripts are in `scripts`. They accept a Playwright module path
as their first argument and use `TEST_APP_URL` when the preview is not on port 5173.

Run `node scripts/check-simplified.mjs` with the app running and Playwright installed for responsive browser checks. The archived Language Reactor and German Practice decks are test fixtures, not active content. The historical SQL migration does not run against the current Blobs store.
