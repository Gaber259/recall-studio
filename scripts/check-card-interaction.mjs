import assert from "node:assert/strict";
import fs from "node:fs/promises";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { buildImportPreview } from "../src/utils/excelImporter.js";
import { makeDeckScope } from "../src/utils/queueManager.js";
import { getTypingContent } from "../src/utils/typingPractice.js";

const { chromium } = await import(process.argv[2] ? pathToFileURL(process.argv[2]).href : "playwright");
const browser = await chromium.launch({ headless: true, ...(process.platform === "win32" ? { channel: "msedge" } : {}) });
const key = "recall-studio-state-v1";
const url = process.env.TEST_APP_URL || "http://127.0.0.1:5173/";
const screenshots = path.resolve("artifacts/card-interaction");
await fs.mkdir(screenshots, { recursive: true });
const errors = [];
const switchOnly = process.argv.includes("--switch-only");
const focusOnly = process.argv.includes("--focus-only");
const rows = [
  { deckName: "Interaction QA", category: "Words", article: "das", germanWord: "Buch", englishMeaning: "book", wordType: "Noun", exampleGerman: "Ich lese ein Buch.", exampleEnglish: "I am reading a book.", source: "QA fixture" },
  { deckName: "Interaction QA", category: "Words", germanWord: "lernen", englishMeaning: "learn", wordType: "Verb" },
];
function fixture(kind = "oral", reverse = false) {
  const cards = buildImportPreview(rows, [], { idFactory: (row) => "interaction-" + row.germanWord.replace(/\s/g, "-") }).validCards
    .map((card) => ({ ...card, typedUnlocked: true, lastRating: 4, studyDirection: reverse ? "reverse" : "forward", directionStats: { ...card.directionStats, forwardEasy: true } }));
  const current = cards.find((card) => kind === "plain" ? !card.cardType && card.germanWord === "lernen"
    : kind === "oral" ? !card.cardType && card.germanWord === "Buch" : card.typingKind === kind);
  assert(current, "fixture includes " + kind);
  return {
    version: 3, cards, reviewLogs: [], queue: [current.id], selectedCategory: makeDeckScope("Interaction QA"), reviewSequence: 0,
    settings: { studyMode: ["oral", "plain"].includes(kind) ? "oral" : "typed", includeNewCards: true, sessionMasteryGoal: 20, desiredRetention: 0.9 },
    session: { answeredCount: 0, currentStreak: 0, masteredCardIds: [], startedAt: new Date().toISOString() },
  };
}
async function state(page) { return page.evaluate((storageKey) => JSON.parse(localStorage.getItem(storageKey)), key); }
async function load(page, kind, reverse) {
  const snapshot = fixture(kind, reverse);
  await page.evaluate(({ storageKey, saved }) => localStorage.setItem(storageKey, JSON.stringify(saved)), { storageKey: key, saved: snapshot });
  await page.reload();
  await page.locator(".flashcard").waitFor();
  await page.waitForTimeout(300);
  assert.equal((await state(page)).queue[0], snapshot.queue[0]);
  return snapshot.cards.find((card) => card.id === snapshot.queue[0]);
}
async function capture(page, name) {
  await page.waitForTimeout(500);
  const layout = await page.evaluate(() => ({
    controlsVisible: document.querySelector(".controls").getBoundingClientRect().bottom <= innerHeight + 1,
    fits: [...document.querySelectorAll(".flashcard-face")].every((face) => face.scrollHeight <= face.clientHeight + 2 && face.scrollWidth <= face.clientWidth + 2),
    noMobileScroll: innerWidth > 860 || document.documentElement.scrollHeight <= innerHeight + 1,
  }));
  assert.deepEqual(layout, { controlsVisible: true, fits: true, noMobileScroll: true }, name + ": content and controls fit");
  await page.screenshot({ path: path.join(screenshots, name + ".png") });
}

try {
  for (const [width, height] of (switchOnly ? [[1440, 900], [390, 844], [320, 568], [844, 390]] : [[1440, 900], [360, 640]])) {
    const touch = width <= 860;
    const context = await browser.newContext({ viewport: { width, height }, hasTouch: touch });
    const page = await context.newPage();
    page.on("pageerror", (error) => errors.push(error.message));
    await page.route("**/.netlify/functions/auth-user", (route) => route.fulfill({ json: { user: null } }));
    await page.goto(url);
    await page.locator(".flashcard").waitFor();
    const tap = async (locator) => touch ? locator.tap() : locator.click();
    if (focusOnly) {
      for (const kind of ["oral"]) {
        await load(page, kind);
        for (const theme of ["light", "dark"]) {
          if (theme === "dark") await page.getByRole("button", { name: "Switch to dark mode", exact: true }).click();
          const toggle = page.locator(kind === "oral" ? ".flashcard-front .example-toggle" : ".typing-card-face .example-toggle");
          await toggle.focus();
          await page.keyboard.press("Tab");
          await page.keyboard.press("Shift+Tab");
          const focus = await toggle.evaluate((element) => ({
            visible: element.matches(":focus-visible"),
            rowOutline: getComputedStyle(element).outlineStyle,
            arrowOutline: getComputedStyle(element.querySelector("svg")).outlineStyle,
            arrowColor: getComputedStyle(element.querySelector("svg")).outlineColor,
          }));
          assert.equal(focus.visible, true, "keyboard focus remains visible");
          assert.equal(focus.rowOutline, "none", "example row is not outlined");
          assert.equal(focus.arrowOutline, "solid", "only the arrow receives the focus outline");
          assert.equal(focus.arrowColor, theme === "dark" ? "rgb(196, 181, 253)" : "rgb(15, 118, 110)", "arrow focus matches the theme");
          await page.keyboard.press("Space");
          assert.equal(await toggle.getAttribute("aria-expanded"), "true", "focused dropdown still expands with Space");
          await capture(page, "arrow-focus-" + kind + "-" + theme + "-" + width);
          await page.keyboard.press("Space");
          assert.equal(await toggle.getAttribute("aria-expanded"), "false", "focused dropdown still collapses with Space");
        }
      }
      await context.close();
      console.log("Passed arrow-only focus, themes, keyboard access, and layout: " + width + "x" + height);
      continue;
    }
    if (!switchOnly) {
    await load(page, "oral");
    const title = page.locator(".flashcard-front h2");
    assert.equal(await page.locator(".flashcard-front .example-disclosure p").count(), 0, "example starts hidden");
    await capture(page, "collapsed-" + width);
    if (!touch) {
      const bounds = await title.boundingBox();
      await page.mouse.move(bounds.x + 10, bounds.y + 10);
      await page.mouse.down();
      await page.waitForTimeout(350);
      await page.mouse.up();
      assert.equal(await page.locator(".example-toggle[aria-expanded=true]").count(), 0, "holding does not reveal or flip");
    }
    await title.evaluate((element) => {
      const range = document.createRange();
      range.selectNodeContents(element);
      getSelection().removeAllRanges();
      getSelection().addRange(range);
    });
    await title.dispatchEvent("pointerdown", { button: 0, isPrimary: true, clientX: 10, clientY: 10 });
    await title.dispatchEvent("pointerup", { button: 0, isPrimary: true, clientX: 10, clientY: 10 });
    assert.equal(await page.locator(".example-toggle[aria-expanded=true]").count(), 0, "selecting text does not reveal or flip");
    await page.evaluate(() => getSelection().removeAllRanges());
    await tap(title);
    assert.equal(await page.getByRole("button", { name: "Question side", exact: true }).count(), 1, "first tap stays on prompt");
    assert.equal(await page.locator(".flashcard-front .example-disclosure p").innerText(), rows[0].exampleGerman);
    assert(await page.getByRole("button", { name: "Good", exact: true }).isDisabled(), "revealing a hint is not revealing the answer");
    await capture(page, "expanded-" + width);
    const expandedHeight = await page.locator(".flashcard").evaluate((element) => element.offsetHeight);
    await tap(title);
    await capture(page, "flipped-" + width);
    assert.equal(await page.getByRole("button", { name: "Answer side", exact: true }).count(), 1, "second tap flips");
    assert.equal(await page.locator(".flashcard").evaluate((element) => element.offsetHeight), expandedHeight, "flipping keeps controls stable");
    await page.keyboard.press("3");
    assert.equal((await state(page)).reviewSequence, 1, "number grading works immediately after tapping");

    await load(page, "oral");
    await tap(page.locator(".flashcard-front .example-toggle"));
    assert.equal(await page.getByRole("button", { name: "Question side", exact: true }).count(), 1, "dropdown never flips the card");
    await tap(page.locator(".flashcard-front .example-toggle"));
    assert.equal(await page.locator(".flashcard-front .example-disclosure p").count(), 0, "dropdown can collapse");
    await tap(page.getByRole("button", { name: "Add to favorites", exact: true }));
    assert.equal(await page.locator(".example-toggle[aria-expanded=true]").count(), 0, "favorite action does not reveal a hint");
    await page.getByRole("button", { name: "Question side", exact: true }).focus();
    await page.keyboard.press("Space");
    assert.equal(await page.locator(".flashcard-front .example-toggle").getAttribute("aria-expanded"), "true", "first Space reveals example");
    await page.keyboard.press("Space");
    assert.equal(await page.getByRole("button", { name: "Answer side", exact: true }).count(), 1, "second Space flips");
    await page.getByRole("button", { name: "Show English first", exact: true }).click();
    assert.equal(await page.locator(".flashcard-front .example-toggle").getAttribute("aria-expanded"), "false", "switching direction resets hint");
    await tap(title);
    assert.equal(await page.locator(".flashcard-front .example-disclosure p").innerText(), rows[0].exampleEnglish, "reverse prompts reveal the English example");
    await page.getByRole("button", { name: "Skip", exact: true }).click();
    assert.equal(await page.locator(".example-toggle[aria-expanded=true]").count(), 0, "next card starts collapsed");

    await load(page, "plain");
    await tap(title);
    assert.equal(await page.getByRole("button", { name: "Answer side", exact: true }).count(), 1, "cards without examples flip immediately");
    await load(page, "word");
    assert(await page.getByRole("textbox", { name: "German answer" }).evaluate((element) => element === document.activeElement), "typed answers are focused automatically");
    assert.equal(await page.locator(".example-toggle, .typing-detail-grid").count(), 0, "typed cards omit the word type and duplicate examples");
    assert.equal(await page.locator(".sentence-prompt").innerText(), rows[0].exampleEnglish, "word-linked typing now uses the whole example sentence");
    assert.equal(await page.locator(".vocabulary-target").innerText(), "book", "the linked word is highlighted within the sentence");
    await capture(page, "typed-sentence-" + width);
    }

    for (const kind of ["word", "sentence"]) {
      const current = await load(page, kind);
      const content = getTypingContent(current);
      const prompt = page.locator(".sentence-prompt");
      await page.getByRole("textbox", { name: "German answer", exact: true }).fill("unfinished draft");
      await tap(page.getByRole("button", { name: "Show German first", exact: true }));
      const englishInput = page.getByRole("textbox", { name: "English answer", exact: true });
      assert.equal(await englishInput.inputValue(), "", "switching clears the previous draft");
      assert(await englishInput.evaluate((element) => element === document.activeElement), "switching focuses the new language input");
      assert.equal(await prompt.innerText(), content.expectedAnswer, "German sentence requests a full English answer");
      assert.equal((await state(page)).reviewSequence, 0, "direction switches are not reviews");
      if (kind === "word") {
        assert.equal(await page.locator(".example-toggle, .typing-detail-grid").count(), 0, "duplicate examples and word type stay removed in reverse mode");
        assert.equal(await page.locator(".vocabulary-target").innerText(), "Buch", "the German vocabulary is highlighted when reversing");
      }
      await capture(page, "reverse-typed-" + kind + "-" + width);
      await page.reload();
      await englishInput.waitFor();
      assert.equal(await prompt.innerText(), content.expectedAnswer, "typing direction survives reload");
      const persisted = (await state(page)).cards.find((card) => card.id === current.id);
      assert.equal(persisted.typingDirection, "english");
      assert.equal(persisted.expectedAnswer, current.expectedAnswer, "canonical German translation is unchanged");
      await englishInput.fill(content.prompt.replace(/ /g, "  "));
      await englishInput.press("Enter");
      assert.equal(await page.locator(".typing-result-panel > strong").innerText(), "Correct", "reverse answers use the English translation and ignore extra spaces");
      assert.equal(await page.locator(".typing-reference-row").innerText(), "Reference: " + content.prompt);
      assert.equal((await state(page)).reviewSequence, 0, "checking the answer still waits for self-rating");
      await tap(page.getByRole("button", { name: "Show English first", exact: true }));
      const germanInput = page.getByRole("textbox", { name: "German answer", exact: true });
      assert.equal(await germanInput.inputValue(), "", "switching after correction resets the answer");
      assert.equal(await page.locator(".typing-result-panel").count(), 0, "old correction is discarded after switching");
      assert.equal(await prompt.innerText(), content.prompt, "switching back restores English prompts");
      assert(await page.getByRole("button", { name: "Easy", exact: true }).isDisabled(), "old results cannot be graded in the new direction");
      assert(await germanInput.evaluate((element) => element === document.activeElement), "switching back restores input focus");
      await tap(page.getByRole("button", { name: "Show German first", exact: true }));
      await englishInput.fill("wrong answer");
      await englishInput.press("Enter");
      assert.equal(await page.locator(".typing-result-panel > strong").innerText(), "Compare with reference");
      await capture(page, "reverse-correction-" + kind + "-" + width);
      await page.getByRole("button", { name: "Easy", exact: true }).click();
      const log = (await state(page)).reviewLogs.at(-1);
      assert.equal(log.rating, 4, "manual ratings are preserved in both typing directions");
      assert.equal(log.typingDirection, "english");
      assert.equal(log.typedCorrect, false);
    }

    if (!switchOnly) {
    for (const kind of ["word", "sentence"]) {
      for (const correct of [true, false]) {
        for (const [rating, label] of [[1, "Again"], [2, "Hard"], [3, "Good"], [4, "Easy"]]) {
          const current = await load(page, kind);
          if (kind === "sentence") assert.equal(await page.locator(".sentence-prompt").innerText(), rows[0].exampleEnglish, "sentence question is never hidden");
          assert(await page.getByRole("button", { name: label, exact: true }).isDisabled(), "rating waits for answer check");
          await page.getByRole("textbox", { name: "German answer" }).fill(correct ? getTypingContent(current).expectedAnswer : "wrong answer");
          await page.keyboard.press("Enter");
          assert.equal(await page.locator(".typing-result-panel > strong").innerText(), correct ? "Correct" : "Compare with reference");
          assert.equal((await state(page)).reviewSequence, 0, "checking never automatically grades or advances");
          for (const name of ["Again", "Hard", "Good", "Easy"]) assert(await page.getByRole("button", { name, exact: true }).isEnabled(), "all ratings are available after checking");
          if (kind === "sentence" && !correct && rating === 4) await capture(page, "sentence-correction-" + width);
          await page.getByRole("button", { name: label, exact: true }).click();
          const saved = await state(page);
          assert.equal(saved.lastAnswered.rating, rating, "selected rating is preserved");
          assert.equal(saved.reviewLogs.at(-1).typedCorrect, correct, "checker result remains diagnostic in the log");
          assert.equal(saved.cards.find((card) => card.id === current.id).recallProgress.typedCorrect, rating === 1 ? 0 : 1, "recall progress follows self-rating");
        }
      }
    }
    }
    await context.close();
    console.log("Passed typed direction, persistence, layout, focus, and self-rating" + (switchOnly ? "" : "; example disclosure and oral interaction") + ": " + width + "x" + height);
  }
  assert.deepEqual(errors, [], "no unhandled browser errors");
} finally {
  await browser.close();
}
