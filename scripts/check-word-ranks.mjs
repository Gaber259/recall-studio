import assert from "node:assert/strict";
import fs from "node:fs/promises";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { createBundledCards } from "../src/data/bundledDecks.js";
import rows, { LANGUAGE_REACTOR_DECK_NAME as deckName } from "../src/data/languageReactorRows.js";
import { makeDeckScope, makeCategoryScope } from "../src/utils/queueManager.js";
import { accountStorageKey, STORAGE_KEY } from "../src/utils/localStorage.js";
import { formatWordRank } from "../src/utils/wordRank.js";

const { chromium } = await import(process.argv[2] ? pathToFileURL(process.argv[2]).href : "playwright");
const browser = await chromium.launch({ headless: true, ...(process.platform === "win32" ? { channel: "msedge" } : {}) });
const url = process.env.TEST_APP_URL || "http://127.0.0.1:5173/";
const screenshots = path.resolve("artifacts/word-ranks");
await fs.mkdir(screenshots, { recursive: true });
const now = new Date();
const originals = new Map(rows.map((row) => [row.source, row]));
const oldCards = createBundledCards(now).map(({ frequencyRank, ...card }) => {
  const original = originals.get(card.source);
  return original ? { ...card, category: original.category + (card.typingKind === "sentence" ? " Sentences" : "") } : card;
});
const marker = oldCards.find((card) => !card.cardType && card.germanWord === "erlebt");
Object.assign(marker, { favorite: true, reviewCount: 9, dueDate: "2030-01-01T12:00:00.000Z" });
const fixture = { version: 3, cards: oldCards, queue: [], reviewSequence: 7, reviewLogs: [],
  selectedCategory: makeDeckScope(deckName), settings: { studyMode: "oral", includeNewCards: true, sessionMasteryGoal: 20, desiredRetention: 0.9 },
  session: { answeredCount: 7, currentStreak: 2, masteredCardIds: [] }, deletedCardIds: [] };
const user = { id: "rank-qa", email: "rank@example.test" };
const bands = ["Rank 101-200", "Rank 201-300", "Rank 301-500", "Rank 501-700", "Rank 701-1,000",
  "Rank 1,001-1,500", "Rank 1,501-2,000", "Rank 2,001-2,500"];
const errors = [];

async function saved(page, account) {
  return page.evaluate(({ key, account }) => {
    const value = JSON.parse(localStorage.getItem(key));
    return account ? value?.state : value;
  }, { key: account ? accountStorageKey(user.id) : STORAGE_KEY, account });
}

async function layout(page, name) {
  await page.waitForTimeout(500);
  const result = await page.evaluate(() => {
    const face = document.querySelector(".typing-card-face");
    const rank = face.querySelector(".word-rank").getBoundingClientRect();
    const bounds = face.getBoundingClientRect();
    const children = [...face.children];
    return face.scrollWidth <= face.clientWidth + 1 && face.scrollHeight <= face.clientHeight + 2
      && rank.right <= bounds.right && rank.left >= bounds.left
      && children.every((child, index) => !index || child.getBoundingClientRect().top >= children[index - 1].getBoundingClientRect().bottom - 1)
      && document.querySelector(".controls").getBoundingClientRect().bottom <= innerHeight + 1
      && (innerWidth > 860 || document.documentElement.scrollHeight <= innerHeight + 1);
  });
  assert(result, name + ": ranked prompt, input, and controls must fit without overlap");
  await page.screenshot({ path: path.join(screenshots, name + ".png") });
}

try {
  for (const [width, height, account] of [[1440, 900, false], [390, 844, false], [320, 568, false], [844, 390, false], [390, 844, true]]) {
    const context = await browser.newContext({ viewport: { width, height }, hasTouch: width <= 860 });
    await context.addInitScript(({ key, state }) => {
      if (!localStorage.getItem(key)) localStorage.setItem(key, JSON.stringify(state));
    }, { key: STORAGE_KEY, state: fixture });
    let cloud = { state: structuredClone(fixture), revision: "rank-1", updatedAt: now.toISOString() };
    let writes = 0;
    await context.route("**/.netlify/functions/**", async (route) => {
      const request = route.request();
      const endpoint = new URL(request.url()).pathname.split("/").at(-1);
      if (endpoint === "auth-user") return route.fulfill({ json: { user: account ? user : null } });
      assert(account && endpoint === "flashcard-state", "QA must never reach real account data");
      assert.equal(request.headers()["x-flashcard-user"], user.id);
      if (request.method() === "GET") return route.fulfill({ json: cloud });
      const body = request.postDataJSON();
      assert.equal(body.revision, cloud.revision);
      cloud = { state: body.state, revision: "rank-" + (++writes + 1), updatedAt: new Date().toISOString() };
      return route.fulfill({ json: { ok: true, revision: cloud.revision, updatedAt: cloud.updatedAt } });
    });
    const page = await context.newPage();
    page.on("pageerror", (error) => errors.push(error.message));
    await page.goto(url);
    await page.waitForFunction(({ key, account }) => {
      const value = JSON.parse(localStorage.getItem(key));
      return (account ? value?.state : value)?.cards.some((card) => card.frequencyRank === 1447);
    }, { key: account ? accountStorageKey(user.id) : STORAGE_KEY, account });
    const before = await saved(page, account);
    assert.equal(before.cards.length, oldCards.length + 12, "no duplicate ranked cards are added");
    assert.equal(before.cards.find((card) => card.id === marker.id).reviewCount, 9);
    assert.equal(before.cards.find((card) => card.id === marker.id).favorite, true);
    assert.equal(before.session.answeredCount, 7);
    await page.getByRole("button", { name: "Open settings", exact: true }).click();
    const modal = page.locator(".settings-modal");
    const branch = modal.locator(".deck-branch").filter({ has: page.getByTitle(deckName, { exact: true }) });
    const names = await branch.locator(".category-branch .scope-select-button").evaluateAll((buttons) => buttons.map((button) => button.title));
    assert.deepEqual(names.slice(0, 16), bands.flatMap((band) => [band, band + " Sentences"]));
    await modal.getByTitle("Rank 1,001-1,500", { exact: true }).click();
    await modal.waitFor({ state: "detached" });
    const oral = await saved(page, account);
    assert.equal(oral.selectedCategory, makeCategoryScope(deckName, "Rank 1,001-1,500"));
    const current = oral.cards.find((card) => card.id === oral.queue[0]);
    const label = formatWordRank(current.frequencyRank);
    assert.equal(await page.locator(".flashcard-front .word-rank").innerText(), label);
    for (let attempt = 0; attempt < 2 && !await page.getByRole("button", { name: "Good", exact: true }).isEnabled(); attempt += 1) {
      await page.getByRole("button", { name: "Question side", exact: true }).focus();
      await page.keyboard.press("Space");
      await page.waitForTimeout(250);
    }
    assert.equal(await page.locator(".flashcard-back .word-rank").innerText(), label);
    await page.getByRole("button", { name: "Typed", exact: true }).click();
    const input = page.getByRole("textbox", { name: "German answer", exact: true });
    await input.waitFor();
    assert(await input.evaluate((element) => document.activeElement === element));
    const typed = await saved(page, account);
    const expectedRank = formatWordRank(typed.cards.find((card) => card.id === typed.queue[0]).frequencyRank);
    assert.equal(await page.locator(".typing-card-face .word-rank").innerText(), expectedRank);
    const name = (account ? "account-" : "guest-") + width + "x" + height;
    await layout(page, name);
    await input.fill("Test");
    await input.press("Enter");
    assert.equal(await page.locator(".typing-card-face .word-rank").innerText(), expectedRank);
    await layout(page, name + "-comparison");
    await page.reload();
    await page.getByRole("textbox", { name: "German answer", exact: true }).waitFor();
    assert.equal(await page.locator(".typing-card-face .word-rank").innerText(), expectedRank);
    if (width === 390) {
      await page.getByRole("button", { name: "Open settings", exact: true }).click();
      await page.locator(".settings-modal").getByRole("button", { name: "Content", exact: true }).click();
      const library = page.locator(".library-modal");
      await library.getByPlaceholder("Search words, meanings, examples, notes").fill("1447");
      const expand = library.locator(".content-category-button").first();
      await expand.click();
      await library.locator(".content-card-row").first().click();
      assert((await library.locator(".card-preview-panel").innerText()).includes("Rank #1,447"));
      await page.screenshot({ path: path.join(screenshots, name + "-library.png") });
    }
    await context.close();
    console.log("Passed ranked categories, oral/typed labels, reload, and existing progress: " + name);
  }
  assert.deepEqual(errors, []);
} finally {
  await browser.close();
}
