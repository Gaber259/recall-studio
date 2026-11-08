import assert from "node:assert/strict";
import { pathToFileURL } from "node:url";
import { buildImportPreview } from "../src/utils/excelImporter.js";
import { makeDeckScope } from "../src/utils/queueManager.js";

const { chromium } = await import(process.argv[2] ? pathToFileURL(process.argv[2]).href : "playwright");
const browser = await chromium.launch({ headless: true, ...(process.platform === "win32" ? { channel: "msedge" } : {}) });
const key = "recall-studio-state-v1";
const url = process.env.TEST_APP_URL || "http://127.0.0.1:5173/";
const errors = [];
async function state(page) { return page.evaluate((storageKey) => JSON.parse(localStorage.getItem(storageKey)), key); }
async function openFixture(count, goal) {
  const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
  page.on("pageerror", (error) => errors.push(error.message));
  await page.route("**/.netlify/functions/auth-user", (route) => route.fulfill({ json: { user: null } }));
  const rows = Array.from({ length: count }, (_, index) => ({ deckName: "Learning QA", category: "Words", germanWord: "Wort " + index, englishMeaning: "word " + index }));
  const cards = buildImportPreview(rows, [], { idFactory: (row) => "qa-" + row.germanWord.replace(/ /g, "-") }).validCards;
  const snapshot = {
    version: 3, cards, reviewLogs: [], queue: cards.filter((card) => !card.cardType).map((card) => card.id),
    selectedCategory: makeDeckScope("Learning QA"), reviewSequence: 0,
    settings: { studyMode: "normal", includeNewCards: true, sessionMasteryGoal: goal, desiredRetention: 0.9 },
    session: { answeredCount: 0, currentStreak: 0, masteredCardIds: [], startedAt: new Date().toISOString() },
  };
  await page.addInitScript(({ storageKey, saved }) => {
    if (!localStorage.getItem(storageKey)) localStorage.setItem(storageKey, JSON.stringify(saved));
  }, { storageKey: key, saved: snapshot });
  await page.goto(url);
  await page.locator(".flashcard").waitFor();
  return page;
}
async function grade(page, correct = true, rating = "Good") {
  const before = await state(page);
  const current = before.cards.find((card) => card.id === before.queue[0]);
  if (current.cardType === "typing") {
    const input = page.getByRole("textbox", { name: "German answer" });
    await input.fill(correct ? current.expectedAnswer : "wrong answer");
    await page.keyboard.press("Enter");
  } else {
    await page.getByRole("button", { name: "Question side", exact: true }).focus();
    await page.keyboard.press("Space");
    if (await page.getByRole("button", { name: "Question side", exact: true }).count()) await page.keyboard.press("Space");
  }
  await page.getByRole("button", { name: rating, exact: true }).click();
  await page.waitForFunction(({ storageKey, sequence }) => JSON.parse(localStorage.getItem(storageKey)).reviewSequence === sequence + 1, { storageKey: key, sequence: before.reviewSequence });
  return { before, current, after: await state(page) };
}
try {
  if (!process.argv.includes("--small-only")) {
  const page = await openFixture(30, 3);
  let final;
  const proofSequences = new Map();
  const reverseSequences = new Map();
  for (let step = 0; step < 350; step += 1) {
    const result = await grade(page, true, step === 0 ? "Hard" : "Good");
    final = result.after;
    const log = final.reviewLogs.at(-1);
    if (!result.current.cardType && log.studyDirection === "reverse") {
      reverseSequences.set(result.current.id, (reverseSequences.get(result.current.id) || 0) + 1);
    }
    if (result.current.cardType === "typing") {
      assert((reverseSequences.get(result.current.sourceCardId) || 0) >= 2, "normal mode requires two English-first recalls before typing");
      const proofs = proofSequences.get(result.current.id) || [];
      if (proofs.length) assert(log.reviewSequence - proofs.at(-1) - 1 >= (proofs.length === 1 ? 10 : 20), "typing proofs have the required other-card gaps");
      proofs.push(log.reviewSequence);
      proofSequences.set(result.current.id, proofs);
      assert.equal(final.cards.find((card) => card.id === result.current.id).typedMastered, proofs.length >= 3);
    }
    if (final.session.masteredCardIds.length >= 3) break;
    assert(final.queue.length > 0, "large deck keeps providing practice cards");
  }
  assert.equal(final.session.masteredCardIds.length, 3, "session finishes at configured number of mastered entries");
  await page.getByRole("heading", { name: "Session goal reached" }).waitFor();
  assert(await page.getByRole("button", { name: "Next deck!" }).isVisible());
  const firstSource = final.cards.find((card) => card.id === "qa-Wort-0");
  assert.equal(firstSource.studyDirection, "reverse", "first Hard triggers English-first recall");
  console.log("Normal-mode learning simulation passed: " + final.reviewSequence + " graded cards, 3 verified masteries.");
  await page.close();
  }

  const small = await openFixture(1, 1);
  await small.setViewportSize({ width: 320, height: 568 });
  await small.clock.install();
  await grade(small);
  assert.equal((await state(small)).cards.find((card) => card.id === "qa-Wort-0").studyDirection, "reverse");
  await grade(small);
  await grade(small);
  await small.getByRole("textbox", { name: "German answer" }).waitFor();
  await grade(small, false, "Easy");
  assert.equal((await state(small)).session.masteredCardIds.length, 0, "one self-rated Easy does not complete three spaced recalls");
  assert.equal((await state(small)).lastAnswered.rating, 4, "the checker cannot replace Easy with Again");
  assert.equal((await state(small)).cards.find((card) => card.cardType === "typing" && card.deckName === "Learning QA").recallProgress.typedCorrect, 1);
  await small.getByRole("heading", { name: "Spaced review pending" }).waitFor();
  await small.clock.fastForward(301_000);
  await small.getByRole("textbox", { name: "German answer" }).waitFor();
  await grade(small, true, "Again");
  assert.equal((await state(small)).cards.find((card) => card.cardType === "typing" && card.deckName === "Learning QA").recallProgress.typedCorrect, 0, "self-rated Again resets recalls even with a matching answer");
  await small.getByRole("heading", { name: "Spaced review pending" }).waitFor();
  assert(await small.locator(".controls").evaluate((element) => element.getBoundingClientRect().bottom <= innerHeight && document.documentElement.scrollHeight <= innerHeight), "pending review fits a small phone without scrolling");
  await small.clock.fastForward(61_000);
  await small.getByRole("textbox", { name: "German answer" }).waitFor();
  await grade(small);
  await small.getByRole("heading", { name: "Spaced review pending" }).waitFor();
  await small.reload();
  await small.getByRole("heading", { name: "Spaced review pending" }).waitFor();
  await small.clock.fastForward(301_000);
  await small.getByRole("textbox", { name: "German answer" }).waitFor();
  await grade(small);
  await small.getByRole("heading", { name: "Spaced review pending" }).waitFor();
  await small.getByRole("button", { name: "Undo", exact: true }).click();
  assert.equal((await state(small)).cards.find((card) => card.cardType === "typing" && card.deckName === "Learning QA").recallProgress.typedCorrect, 1, "undo restores proof count");
  await grade(small);
  await small.getByRole("heading", { name: "Spaced review pending" }).waitFor();
  await small.clock.fastForward(901_000);
  await small.getByRole("textbox", { name: "German answer" }).waitFor();
  await grade(small);
  await small.getByRole("heading", { name: "Session goal reached" }).waitFor();
  assert.equal((await state(small)).session.masteredCardIds.length, 1);
  assert.deepEqual(errors, [], "no unhandled browser errors");
  console.log("Small-deck timed fallback, self-rating, reload, undo, and completion passed.");
} catch (error) {
  for (const context of browser.contexts()) for (const page of context.pages()) {
    console.log(await page.evaluate((storageKey) => {
      const saved = JSON.parse(localStorage.getItem(storageKey));
      return { now: new Date().toISOString(), queue: saved.queue, sequence: saved.reviewSequence, cards: saved.cards.filter((card) => card.deckName === "Learning QA").map((card) => ({ id: card.id, state: card.state, dueDate: card.dueDate, typedUnlocked: card.typedUnlocked, recallProgress: card.recallProgress })), screen: document.body.innerText.slice(-1200) };
    }, key));
  }
  throw error;
} finally {
  await browser.close();
}
