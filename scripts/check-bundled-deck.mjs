import assert from "node:assert/strict";
import fs from "node:fs/promises";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { createBundledCards } from "../src/data/bundledDecks.js";
import { LANGUAGE_REACTOR_DECK_NAME as deckName, LANGUAGE_REACTOR_PREFIX as prefix } from "../src/data/languageReactorRows.js";
import { getTypingContent } from "../src/utils/typingPractice.js";
import { makeDeckScope } from "../src/utils/queueManager.js";
import { accountStorageKey, STORAGE_KEY } from "../src/utils/localStorage.js";

const { chromium } = await import(process.argv[2] ? pathToFileURL(process.argv[2]).href : "playwright");
const browser = await chromium.launch({ headless: true, ...(process.platform === "win32" ? { channel: "msedge" } : {}) });
const url = process.env.TEST_APP_URL || "http://127.0.0.1:5173/";
const screenshots = path.resolve("artifacts/bundled-deck");
await fs.mkdir(screenshots, { recursive: true });
const now = new Date();
const oldCards = createBundledCards(now).filter((card) => !card.id.startsWith(prefix));
const marker = oldCards[0].id;
oldCards[0] = { ...oldCards[0], favorite: true, reviewCount: 7, dueDate: "2030-01-01T12:00:00.000Z" };
const fixture = { version: 3, cards: oldCards, queue: [oldCards[1].id], reviewSequence: 7, reviewLogs: [],
  selectedCategory: makeDeckScope(oldCards[0].deckName),
  settings: { studyMode: "normal", includeNewCards: true, sessionMasteryGoal: 20, desiredRetention: 0.9 },
  session: { answeredCount: 7, currentStreak: 2, masteredCardIds: [] }, deletedCardIds: [] };
const user = { id: "bundled-deck-qa", email: "bundle@example.test" };
const errors = [];

async function record(page, account) {
  return page.evaluate(({ key, account }) => {
    const saved = JSON.parse(localStorage.getItem(key));
    return account ? saved?.state : saved;
  }, { key: account ? accountStorageKey(user.id) : STORAGE_KEY, account });
}

async function checkLayout(page, name) {
  await page.waitForTimeout(550);
  const measured = await page.evaluate(() => {
    const face = document.querySelector(".typing-card-face");
    const children = [...face.children];
    const frame = face.closest(".flashcard").getBoundingClientRect();
    const bounds = face.getBoundingClientRect();
    const textRight = Math.max(...[...face.querySelectorAll(".sentence-prompt, .typing-reference-row, .typing-comparison-row")].flatMap((element) => {
      const walker = document.createTreeWalker(element, NodeFilter.SHOW_TEXT);
      const rights = [];
      while (walker.nextNode()) {
        const range = document.createRange();
        range.selectNodeContents(walker.currentNode);
        rights.push(...[...range.getClientRects()].map((rect) => rect.right));
      }
      return rights;
    }));
    return { faceWidth: bounds.width, cardWidth: frame.width,
      textRight, faceRight: bounds.right,
      textContained: textRight <= bounds.right + 1,
      contained: bounds.right <= frame.right + 1 && bounds.left >= frame.left - 1,
      fits: face.scrollHeight <= face.clientHeight + 2 && face.scrollWidth <= face.clientWidth + 2
      && document.querySelector(".controls").getBoundingClientRect().bottom <= innerHeight + 1
      && children.every((child, i) => !i || child.getBoundingClientRect().top >= children[i - 1].getBoundingClientRect().bottom - 1)
      && (innerWidth > 860 || document.documentElement.scrollHeight <= innerHeight + 1) };
  });
  assert(measured.fits && measured.contained && measured.textContained, name + ": typing content and controls fit without clipping or overlapping " + JSON.stringify(measured));
  await page.screenshot({ path: path.join(screenshots, name + ".png") });
}

try {
  const profiles = process.argv.includes("--longest-only") ? []
    : [["guest", 1440, 900], ["guest", 390, 844], ["guest", 320, 568], ["guest", 844, 390], ["account", 390, 844], ["fresh", 390, 844]];
  for (const [mode, width, height] of profiles) {
    const account = mode === "account";
    const context = await browser.newContext({ viewport: { width, height }, hasTouch: width <= 860 });
    if (mode !== "fresh") await context.addInitScript(({ key, state }) => {
      if (!localStorage.getItem(key)) localStorage.setItem(key, JSON.stringify(state));
    }, { key: STORAGE_KEY, state: fixture });
    let cloud = { state: structuredClone(fixture), revision: "qa-1", updatedAt: now.toISOString() };
    const writes = [];
    await context.route("**/.netlify/functions/**", async (route) => {
      const request = route.request();
      const endpoint = new URL(request.url()).pathname.split("/").at(-1);
      if (endpoint === "auth-user") return route.fulfill({ json: { user: account ? user : null } });
      assert(account && endpoint === "flashcard-state", "tests never reach real account endpoints");
      assert.equal(request.headers()["x-flashcard-user"], user.id);
      if (request.method() === "GET") return route.fulfill({ json: cloud });
      const body = request.postDataJSON();
      assert.equal(body.revision, cloud.revision);
      writes.push(body.state);
      cloud = { state: body.state, revision: "qa-" + (writes.length + 1), updatedAt: new Date().toISOString() };
      return route.fulfill({ json: { ok: true, revision: cloud.revision, updatedAt: cloud.updatedAt } });
    });
    const page = await context.newPage();
    page.on("pageerror", (error) => errors.push(error.message));
    await page.goto(url);
    const storageKey = account ? accountStorageKey(user.id) : STORAGE_KEY;
    await page.waitForFunction(({ key, account, name }) => {
      const saved = JSON.parse(localStorage.getItem(key));
      return (account ? saved?.state : saved)?.cards.filter((card) => card.deckName === name).length === 571;
    }, { key: storageKey, account, name: deckName });
    if (mode !== "fresh") {
      const state = await record(page, account);
      assert.equal(state.cards.find((card) => card.id === marker).favorite, true);
      assert.equal(state.cards.find((card) => card.id === marker).reviewCount, 7);
      assert.equal(state.session.answeredCount, 7);
    }
    await page.getByRole("button", { name: "Open settings", exact: true }).click();
    await page.locator(".settings-modal").getByTitle(deckName, { exact: true }).click();
    await page.locator(".settings-modal").waitFor({ state: "detached" });
    assert.equal((await record(page, account)).selectedCategory, makeDeckScope(deckName));
    await page.getByRole("button", { name: "Typed", exact: true }).click();
    const input = page.getByRole("textbox", { name: "German answer", exact: true });
    await input.waitFor();
    assert(await input.evaluate((element) => document.activeElement === element));
    const state = await record(page, account);
    const card = state.cards.find((item) => item.id === state.queue[0]);
    assert.equal(card.deckName, deckName);
    const content = getTypingContent({ ...card, vocabularySource: state.cards.find((item) => item.id === card.sourceCardId) });
    assert.equal(await page.locator(".sentence-prompt").innerText(), content.prompt);
    await checkLayout(page, mode + "-prompt-" + width + "x" + height);
    await input.fill(content.expectedAnswer);
    await input.press("Enter");
    assert.equal(await page.locator(".typing-result-panel > strong").innerText(), "Correct");
    await checkLayout(page, mode + "-correction-" + width + "x" + height);
    await page.getByRole("button", { name: "Good", exact: true }).click();
    await page.reload();
    await page.getByRole("textbox", { name: "German answer", exact: true }).waitFor();
    const reloaded = await record(page, account);
    assert.equal(reloaded.cards.filter((item) => item.deckName === deckName).length, 571);
    assert.equal(new Set(reloaded.cards.map((item) => item.id)).size, reloaded.cards.length);
    if (mode !== "fresh") assert.equal(reloaded.cards.find((item) => item.id === marker).favorite, true);
    if (account) assert(writes.some((state) => state.cards.filter((item) => item.deckName === deckName).length === 571), "the updated account can sync the new bundled deck");
    await context.close();
    console.log("Passed new deck, full-sentence typing, reload, and progress preservation: " + mode + " " + width + "x" + height);
  }
  const bundle = createBundledCards(now);
  for (const phrase of [false, true]) {
    const longest = bundle.filter((card) => card.deckName === deckName && card.typingKind === "word" && (card.wordType === "Sentence") === phrase)
      .sort((a, b) => (b.exampleGerman || b.expectedAnswer).length + (b.exampleEnglish || b.promptSentence).length
        - (a.exampleGerman || a.expectedAnswer).length - (a.exampleEnglish || a.promptSentence).length)[0];
    const source = bundle.find((card) => card.id === longest.sourceCardId);
    const content = getTypingContent({ ...longest, vocabularySource: source });
    for (const [width, height] of [[320, 568], [844, 390]]) {
      const context = await browser.newContext({ viewport: { width, height }, hasTouch: true });
      const state = { ...fixture, cards: bundle.map((card) => card.id === longest.id ? { ...card, state: "learning", reviewCount: 1 } : card),
        queue: [longest.id], selectedCategory: makeDeckScope(deckName), settings: { ...fixture.settings, studyMode: "typed" } };
      await context.addInitScript(({ key, state }) => localStorage.setItem(key, JSON.stringify(state)), { key: STORAGE_KEY, state });
      await context.route("**/.netlify/functions/auth-user", (route) => route.fulfill({ json: { user: null } }));
      const page = await context.newPage();
      page.on("pageerror", (error) => errors.push(error.message));
      await page.goto(url);
      const input = page.getByRole("textbox", { name: "German answer", exact: true });
      await input.waitFor();
      assert.equal(await page.locator(".sentence-prompt").innerText(), content.prompt);
      const name = (phrase ? "longest-phrase-" : "longest-example-") + width + "x" + height;
      await checkLayout(page, name);
      await input.fill(content.expectedAnswer);
      await input.press("Enter");
      assert.equal(await page.locator(".typing-result-panel > strong").innerText(), "Correct");
      await checkLayout(page, name + "-correction");
      await context.close();
      console.log("Passed " + name);
    }
  }
  assert.deepEqual(errors, []);
} finally {
  await browser.close();
}
