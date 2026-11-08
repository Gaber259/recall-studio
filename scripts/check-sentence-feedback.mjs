import assert from "node:assert/strict";
import fs from "node:fs/promises";
import path from "node:path";
import { pathToFileURL } from "node:url";
import rows from "../src/data/preloadedVocabularyRows.js";
import { buildImportPreview } from "../src/utils/excelImporter.js";
import { makeDeckScope } from "../src/utils/queueManager.js";

const { chromium } = await import(process.argv[2] ? pathToFileURL(process.argv[2]).href : "playwright");
const browser = await chromium.launch({ headless: true, ...(process.platform === "win32" ? { channel: "msedge" } : {}) });
const key = "recall-studio-state-v1";
const url = process.env.TEST_APP_URL || "http://127.0.0.1:5173/";
const screenshots = path.resolve("artifacts/sentence-feedback");
await fs.mkdir(screenshots, { recursive: true });
const source = [...rows].sort((a, b) => b.exampleGerman.length + b.exampleEnglish.length - a.exampleGerman.length - a.exampleEnglish.length)[0];
const deckName = "Sentence feedback QA";
const cards = buildImportPreview([{ ...source, deckName }], [], { idFactory: (row) => "feedback-" + row.germanWord }).validCards
  .map((card) => ({ ...card, typedUnlocked: true, lastRating: 4 }));
const current = cards.find((card) => card.typingKind === "word");
const fixture = {
  version: 3, cards, queue: [current.id], reviewSequence: 0, reviewLogs: [], selectedCategory: makeDeckScope(deckName),
  settings: { studyMode: "typed", includeNewCards: true, sessionMasteryGoal: 20, desiredRetention: 0.9 },
  session: { answeredCount: 0, currentStreak: 0, masteredCardIds: [] },
};
const errors = [];
async function state(page) { return page.evaluate((storageKey) => JSON.parse(localStorage.getItem(storageKey)), key); }
async function layout(page, name) {
  await page.waitForTimeout(500);
  const measured = await page.evaluate(() => {
    const face = document.querySelector(".typing-card-face");
    const children = [...face.children];
    const mark = face.querySelector(".vocabulary-target");
    return {
      fits: face.scrollHeight <= face.clientHeight + 2 && face.scrollWidth <= face.clientWidth + 2,
      controlsVisible: document.querySelector(".controls").getBoundingClientRect().bottom <= innerHeight + 1,
      noOverlap: children.every((element, index) => !index || element.getBoundingClientRect().top >= children[index - 1].getBoundingClientRect().bottom - 1),
      noMobileScroll: innerWidth > 860 || document.documentElement.scrollHeight <= innerHeight + 1,
      underline: getComputedStyle(mark).textDecorationStyle,
      color: getComputedStyle(mark).color,
      dark: document.documentElement.dataset.theme === "dark",
    };
  });
  for (const property of ["fits", "controlsVisible", "noOverlap", "noMobileScroll"]) assert(measured[property], name + ": " + property);
  assert.equal(measured.underline, "dashed");
  assert.equal(measured.color, measured.dark ? "rgb(134, 239, 172)" : "rgb(19, 114, 61)");
  await page.screenshot({ path: path.join(screenshots, name + ".png") });
}
try {
  for (const [index, [width, height]] of [[1440, 900], [1366, 768], [1024, 768], [768, 1024], [390, 844], [360, 640], [320, 568], [844, 390]].entries()) {
    const context = await browser.newContext({ viewport: { width, height }, hasTouch: width <= 860 });
    await context.addInitScript(({ storageKey, saved }) => {
      if (!localStorage.getItem(storageKey)) localStorage.setItem(storageKey, JSON.stringify(saved));
    }, { storageKey: key, saved: fixture });
    await context.route("**/.netlify/functions/auth-user", (route) => route.fulfill({ json: { user: null } }));
    const page = await context.newPage();
    page.on("pageerror", (error) => errors.push(error.message));
    await page.goto(url);
    await page.getByRole("textbox", { name: "German answer", exact: true }).waitFor();
    assert.equal(await page.locator(".sentence-prompt").innerText(), source.exampleEnglish);
    assert.equal(await page.locator(".vocabulary-card-content > h2.sentence-prompt").count(), 1, "the sentence uses the normal card heading");
    assert.equal(await page.locator(".typing-prompt-block").count(), 0, "no boxed prompt or extra language label");
    assert.equal(await page.locator(".typing-detail-grid, .example-toggle").count(), 0);
    if (index % 2) await page.getByRole("button", { name: "Switch to dark mode", exact: true }).click();
    await layout(page, "prompt-" + width + "x" + height);
    const spacing = await page.locator(".typing-answer-area").evaluate((form) => ({
      gap: form.getBoundingClientRect().top - form.previousElementSibling.getBoundingClientRect().bottom,
      expected: 20 * (Number.parseFloat(getComputedStyle(form).getPropertyValue("--text-scale")) || 1),
    }));
    assert(spacing.gap + 1 >= spacing.expected, "the sentence and typing box have comfortable spacing: " + JSON.stringify(spacing));
    const middle = Math.floor(source.exampleGerman.length / 2);
    await page.getByRole("textbox", { name: "German answer", exact: true }).fill(source.exampleGerman.slice(0, middle) + "X" + source.exampleGerman.slice(middle));
    await page.keyboard.press("Enter");
    assert.equal(await page.locator(".typing-comparison-row .letter-wrong").count(), 1, "one extra character does not flag later correct characters");
    assert.equal(await page.locator(".typing-feedback-note").innerText(), "Extra text");
    assert.equal((await state(page)).session.answeredCount, 0);
    await layout(page, "extra-character-" + width + "x" + height);
    await page.getByRole("button", { name: "Show German first", exact: true }).click();
    const input = page.getByRole("textbox", { name: "English answer", exact: true });
    assert(await input.evaluate((element) => document.activeElement === element));
    assert.equal(await page.locator(".sentence-prompt").innerText(), source.exampleGerman);
    const letters = [...source.exampleEnglish.matchAll(/\p{L}/gu)];
    const omitted = letters[Math.floor(letters.length / 2)].index;
    await input.fill(source.exampleEnglish.slice(0, omitted) + source.exampleEnglish.slice(omitted + 1));
    await input.press("Enter");
    assert.equal(await page.locator(".typing-comparison-row .letter-wrong").count(), 0, "remaining typed characters stay correct after an omission");
    assert.equal(await page.locator(".reference-change").count(), 1, "the missing reference character is identified exactly");
    assert.equal(await page.locator(".typing-feedback-note").innerText(), "Missing text");
    await layout(page, "missing-character-" + width + "x" + height);
    await page.getByRole("button", { name: "Hard", exact: true }).click();
    assert.equal((await state(page)).lastAnswered.rating, 2, "the learner still chooses the difficulty");
    await context.close();
    console.log("Passed long sentence prompts, green/dashed targets, localized corrections, and manual rating: " + width + "x" + height);
  }
  assert.deepEqual(errors, []);
} finally {
  await browser.close();
}
