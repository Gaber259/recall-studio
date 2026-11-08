import assert from "node:assert/strict";
import fs from "node:fs/promises";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { PRACTICE_DECK_NAME } from "../src/data/germanPracticeRows.js";
import { getTypingContent } from "../src/utils/typingPractice.js";

const { chromium } = await import(process.argv[2] ? pathToFileURL(process.argv[2]).href : "playwright");
const browser = await chromium.launch({ headless: true, ...(process.platform === "win32" ? { channel: "msedge" } : {}) });
const screenshots = path.resolve("artifacts/interface");
await fs.mkdir(screenshots, { recursive: true });
const errors = [];
const key = "recall-studio-state-v1";
const url = process.env.TEST_APP_URL || "http://127.0.0.1:5173/";
const viewports = process.argv.includes("--compact-only") ? []
  : [[1440, 900], [1366, 768], [1024, 768], [768, 1024], [390, 844], [360, 640], [320, 568], [844, 390]];

async function state(page) {
  return page.evaluate((storageKey) => JSON.parse(localStorage.getItem(storageKey)), key);
}
async function settle(page) { await page.waitForTimeout(600); }
async function selectPractice(page) {
  await page.getByRole("button", { name: "Open settings", exact: true }).click();
  await page.locator(".settings-modal").getByTitle(PRACTICE_DECK_NAME, { exact: true }).click();
  await settle(page);
}
async function checkLayout(page, name) {
  const measurements = await page.evaluate(() => {
    const controls = document.querySelector(".controls").getBoundingClientRect();
    const faces = [...document.querySelectorAll(".flashcard-face")].map((face) => ({
      height: face.clientHeight, contentHeight: face.scrollHeight, width: face.clientWidth, contentWidth: face.scrollWidth,
      bottomSpace: face.getBoundingClientRect().bottom - Math.max(...[...face.children].map((child) => child.getBoundingClientRect().bottom)),
      paddingBottom: Number.parseFloat(getComputedStyle(face).paddingBottom),
      textScale: Number.parseFloat(getComputedStyle(face).getPropertyValue("--text-scale")),
      overlaps: [...face.children].filter((child) => child.getBoundingClientRect().height > 0).some((child, index, children) =>
        index > 0 && child.getBoundingClientRect().top < children[index - 1].getBoundingClientRect().bottom - 1),
    }));
    return { width: innerWidth, height: innerHeight, pageWidth: document.documentElement.scrollWidth, pageHeight: document.documentElement.scrollHeight, controlsBottom: controls.bottom, faces };
  });
  assert(measurements.pageWidth <= measurements.width + 1, name + ": no horizontal overflow");
  assert(measurements.controlsBottom <= measurements.height + 1, name + ": controls remain visible");
  for (const face of measurements.faces) {
    assert(face.contentHeight <= face.height + 2, name + ": all card content fits vertically " + JSON.stringify(face));
    assert(face.contentWidth <= face.width + 2, name + ": all card content fits horizontally");
    assert.equal(face.overlaps, false, name + ": card sections never overlap");
  }
  if (measurements.faces.every((face) => face.textScale === 1)) {
    assert(measurements.faces.some((face) => face.bottomSpace <= face.paddingBottom + 6), name + ": card height follows its content");
  }
  if (measurements.width <= 860) assert(measurements.pageHeight <= measurements.height + 1, name + ": no study scrolling");
  await page.screenshot({ path: path.join(screenshots, name + ".png") });
}

try {
  for (const [width, height] of viewports) {
    const context = await browser.newContext({ viewport: { width, height }, ...(width <= 860 ? { hasTouch: true } : {}) });
    const page = await context.newPage();
    page.on("pageerror", (error) => errors.push(error.message));
    await page.route("**/.netlify/functions/auth-user", (route) => route.fulfill({ json: { user: null } }));
    await page.goto(url);
    await page.locator(".flashcard").waitFor();
    await selectPractice(page);
    const saved = await state(page);
    assert.equal(saved.cards.filter((card) => card.deckName === PRACTICE_DECK_NAME).length, 186);
    await page.getByRole("button", { name: "Show English first", exact: true }).click();
    assert.equal(await page.locator(".flashcard-front h2").innerText(), "I woke up late today.");
    await page.getByRole("button", { name: "Show German first", exact: true }).click();
    await checkLayout(page, "oral-" + width + "x" + height);
    const heightBeforeFlip = await page.locator(".flashcard").evaluate((element) => element.offsetHeight);
    const card = page.getByRole("button", { name: "Question side", exact: true });
    if (width <= 860) await card.tap({ position: { x: 15, y: 70 } });
    else await card.click({ position: { x: 15, y: 70 } });
    await settle(page);
    assert.equal(await page.locator(".flashcard").evaluate((element) => element.offsetHeight), heightBeforeFlip, "flipping keeps a stable card height");
    assert.equal(await page.getByRole("button", { name: "Good", exact: true }).isEnabled(), true, "quick tap reveals answer");
    await page.keyboard.press("3");
    await settle(page);
    assert.equal((await state(page)).session.answeredCount, 1, "grading shortcuts work after flip");
    await page.getByRole("button", { name: "Typed", exact: true }).click();
    await settle(page);
    assert(await page.getByRole("textbox", { name: "German answer" }).evaluate((element) => document.activeElement === element), "typing input is focused automatically");
    await checkLayout(page, "typed-" + width + "x" + height);
    const typedState = await state(page);
    const current = typedState.cards.find((entry) => entry.id === typedState.queue[0]);
    await page.getByRole("textbox", { name: "German answer" }).fill(getTypingContent(current).expectedAnswer.replace(/ /g, "  "));
    await page.keyboard.press("Enter");
    await settle(page);
    assert.equal(await page.locator(".typing-result-panel > strong").innerText(), "Correct");
    await checkLayout(page, "result-" + width + "x" + height);
    await page.keyboard.press("4");
    await settle(page);
    assert.equal((await state(page)).session.masteredCardIds.length, 0, "one typed Easy cannot master a card");
    assert.equal((await state(page)).cards.find((card) => card.id === current.id).recallProgress.typedCorrect, 1);
    await page.getByRole("button", { name: "Switch to dark mode", exact: true }).click();
    await settle(page);
    await checkLayout(page, "dark-" + width + "x" + height);
    await page.getByRole("button", { name: "Open settings", exact: true }).click();
    await page.locator(".settings-modal").getByRole("button", { name: "Content", exact: true }).click();
    await settle(page);
    await page.getByPlaceholder("Search words, meanings, examples, notes").fill(PRACTICE_DECK_NAME);
    assert.equal(await page.locator(".content-category").count(), 7);
    assert(await page.locator(".content-card-row").count() > 0, "search expands results");
    const rowSizes = await page.locator(".content-category-header").evaluateAll((elements) => elements.map((element) => ({ height: element.clientHeight, scrollHeight: element.scrollHeight })));
    assert(rowSizes.every((size) => size.height >= 40 && size.scrollHeight <= size.height + 2), "library rows do not collapse");
    await page.screenshot({ path: path.join(screenshots, "library-" + width + "x" + height + ".png") });
    await page.keyboard.press("Escape");
    await settle(page);
    assert.equal(await page.locator(".library-modal").count(), 0, "Escape dismisses dialog");
    const longestState = await state(page);
    const longest = longestState.cards.filter((entry) => entry.preloaded && entry.germanWord && !entry.cardType)
      .sort((a, b) => [b.germanWord, b.englishMeaning, b.exampleGerman, b.exampleEnglish, b.plural, b.pastForm, b.perfectForm].join(" ").length - [a.germanWord, a.englishMeaning, a.exampleGerman, a.exampleEnglish, a.plural, a.pastForm, a.perfectForm].join(" ").length)[0];
    longestState.cards = longestState.cards.map((entry) => entry.id === longest.id ? { ...entry, state: "learning", dueDate: "2020-01-01T00:00:00.000Z", typedUnlocked: false, directionStats: { forwardEasy: false, reverseUnlocked: false, reverseEasy: false } } : entry);
    longestState.selectedCategory = "All Categories";
    longestState.settings.studyMode = "oral";
    longestState.queue = [longest.id];
    await page.evaluate(({ storageKey, snapshot }) => localStorage.setItem(storageKey, JSON.stringify(snapshot)), { storageKey: key, snapshot: longestState });
    await page.reload();
    await settle(page);
    await checkLayout(page, "longest-oral-" + width + "x" + height);
    if (await page.locator(".flashcard-front .example-toggle").count()) {
      await page.locator(".flashcard-front .example-toggle").click();
      await settle(page);
      await checkLayout(page, "longest-example-" + width + "x" + height);
    }
    await page.getByRole("button", { name: "Question side", exact: true }).click({ position: { x: 10, y: 70 } });
    await settle(page);
    await checkLayout(page, "longest-answer-" + width + "x" + height);
    const sentenceState = await state(page);
    const longestSentence = sentenceState.cards.filter((entry) => entry.cardType === "typing" && (entry.wordType === "Sentence" || entry.typingKind === "sentence"))
      .sort((a, b) => (b.promptSentence.length + b.expectedAnswer.length) - (a.promptSentence.length + a.expectedAnswer.length))[0];
    sentenceState.cards = sentenceState.cards.map((entry) => {
      if (entry.id === longestSentence.sourceCardId) return { ...entry, lastRating: 4, directionStats: { ...entry.directionStats, forwardEasy: true } };
      return entry.id === longestSentence.id ? { ...entry, state: "learning", typedUnlocked: true, dueDate: "2020-01-01T00:00:00.000Z" } : entry;
    });
    sentenceState.settings.studyMode = "typed";
    sentenceState.queue = [longestSentence.id];
    await page.evaluate(({ storageKey, snapshot }) => localStorage.setItem(storageKey, JSON.stringify(snapshot)), { storageKey: key, snapshot: sentenceState });
    await page.reload();
    await settle(page);
    assert.equal((await state(page)).queue[0], longestSentence.id, "long sentence fixture is unlocked and current");
    await checkLayout(page, "longest-sentence-" + width + "x" + height);
    await page.getByRole("textbox", { name: "German answer" }).fill(longestSentence.expectedAnswer);
    await page.keyboard.press("Enter");
    await settle(page);
    assert.equal(await page.locator(".typing-result-panel > strong").innerText(), "Correct");
    assert.equal(await page.locator(".typing-comparison-row").innerText(), longestSentence.expectedAnswer, "feedback preserves sentence spaces");
    await checkLayout(page, "longest-sentence-result-" + width + "x" + height);
    await context.close();
    console.log("Passed layout and study flow: " + width + "x" + height);
  }

  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  page.on("pageerror", (error) => errors.push(error.message));
  await page.route("**/.netlify/functions/auth-user", (route) => route.fulfill({ json: { user: null } }));
  await page.goto(url);
  await page.locator(".flashcard").waitFor();
  const shortCardState = await state(page);
  const shortCard = shortCardState.cards.find((entry) => entry.germanWord === "absagen" && !entry.cardType);
  assert(shortCard, "the reported short vocabulary card exists");
  shortCardState.selectedCategory = "All Categories";
  shortCardState.settings.studyMode = "oral";
  shortCardState.queue = [shortCard.id];
  await page.evaluate(({ storageKey, snapshot }) => localStorage.setItem(storageKey, JSON.stringify(snapshot)), { storageKey: key, snapshot: shortCardState });
  await page.reload();
  for (const [width, height] of [[1440, 900], [390, 844], [360, 640], [320, 568], [844, 390], [1440, 900]]) {
    await page.setViewportSize({ width, height });
    await settle(page);
    await checkLayout(page, "compact-vocabulary-" + width + "x" + height);
    const beforeSwitch = await state(page);
    await page.getByRole("button", { name: "Show English first", exact: true }).click();
    await settle(page);
    assert.equal(await page.locator(".flashcard-front h2").innerText(), shortCard.englishMeaning || shortCard.answer, "word cards support English-first recall");
    const afterSwitch = await state(page);
    assert.equal(afterSwitch.session.answeredCount, beforeSwitch.session.answeredCount, "switching does not grade or advance the card");
    assert.equal(afterSwitch.settings.sentenceFirstSide, beforeSwitch.settings.sentenceFirstSide, "switching a word does not change sentence preferences");
    await page.reload();
    await settle(page);
    assert.equal(await page.locator(".flashcard-front h2").innerText(), shortCard.englishMeaning || shortCard.answer, "word direction survives reload");
    await checkLayout(page, "reverse-vocabulary-" + width + "x" + height);
    await page.getByRole("button", { name: "Show German first", exact: true }).click();
    await settle(page);
    assert.equal(await page.locator(".flashcard-front h2").innerText(), "absagen", "word cards switch back to German-first recall");
    if (height > 500) {
      const buttonGap = await page.evaluate(() => document.querySelector(".review-buttons").getBoundingClientRect().top - document.querySelector(".card-stack").getBoundingClientRect().bottom);
      assert(buttonGap >= 0 && buttonGap <= 12, "grading buttons sit directly below compact cards");
    }
  }
  await selectPractice(page);
  const initial = await state(page);
  await page.getByRole("button", { name: "Open settings", exact: true }).click();
  await page.locator(".settings-modal").getByRole("button", { name: "Content", exact: true }).click();
  await page.getByTitle("Rename " + PRACTICE_DECK_NAME, { exact: true }).click();
  await page.getByRole("textbox", { name: "New deck name" }).fill("My German Practice");
  await page.getByTitle("Save deck name", { exact: true }).click();
  await page.reload();
  await settle(page);
  assert.equal((await state(page)).cards.filter((card) => card.deckName === "My German Practice").length, 186, "renames survive reload");
  await page.getByRole("button", { name: "Open settings", exact: true }).click();
  await page.locator(".settings-modal").getByRole("button", { name: "Content", exact: true }).click();
  await page.getByPlaceholder("Search words, meanings, examples, notes").fill("My German Practice");
  await page.locator(".content-card-row-wrap .row-delete").first().click();
  const afterDelete = await state(page);
  assert(afterDelete.cards.length < initial.cards.length, "delete removes content instantly");
  await page.reload();
  await settle(page);
  assert.equal((await state(page)).cards.length, afterDelete.cards.length, "deleted content stays deleted");
  assert.deepEqual(errors, [], "no unhandled browser errors");
  console.log("Passed rename/delete persistence; screenshots in " + screenshots);
} finally {
  await browser.close();
}
