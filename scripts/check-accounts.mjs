import assert from "node:assert/strict";
import { pathToFileURL } from "node:url";
import { createVocabularyCard } from "../src/utils/excelImporter.js";
import { makeDeckScope } from "../src/utils/queueManager.js";
import { accountStorageKey, STORAGE_KEY } from "../src/utils/localStorage.js";

const { chromium } = await import(process.argv[2] ? pathToFileURL(process.argv[2]).href : "playwright");
const browser = await chromium.launch({ headless: true, ...(process.platform === "win32" ? { channel: "msedge" } : {}) });
const url = process.env.TEST_APP_URL || "http://127.0.0.1:5173/";
const errors = [];
const users = { A: { id: "account-A", email: "a@example.test" }, B: { id: "account-B", email: "b@example.test" }, C: { id: "account-C", email: "c@example.test" } };
const password = "test-password-123";
function fixture(owner) {
  const deckName = owner + " private deck";
  const card = createVocabularyCard({ deckName, category: owner, germanWord: owner + " Geheimnis", englishMeaning: owner + " secret" }, new Date(), () => owner + "-marker");
  return { version: 3, cards: [card], queue: [card.id], reviewSequence: 0, reviewLogs: [], selectedCategory: makeDeckScope(deckName), settings: { studyMode: "normal", desiredRetention: 0.9, includeNewCards: true, sessionMasteryGoal: 20 }, session: { answeredCount: 0, currentStreak: 0, masteredCardIds: [] } };
}
async function until(predicate) {
  const end = Date.now() + 10_000;
  while (!predicate()) { if (Date.now() > end) throw new Error("Expected account operation did not complete."); await new Promise((resolve) => setTimeout(resolve, 50)); }
}
async function setup(hash = "", broken = false) {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 } });
  const server = { user: null, loadFailure: false, logoutFailure: false, puts: [], recovery: [], callbacks: [], signupConfirm: true, data: { "account-A": { state: fixture("A"), revision: "A-1", updatedAt: "2026-10-01T00:00:00Z" }, "account-B": { state: fixture("B"), revision: "B-1", updatedAt: "2026-10-02T00:00:00Z" } } };
  await context.addInitScript(({ key, value }) => { if (!localStorage.getItem(key)) localStorage.setItem(key, JSON.stringify(value)); }, { key: STORAGE_KEY, value: fixture("guest") });
  await context.route("**/.netlify/functions/**", async (route) => {
    const req = route.request();
    const endpoint = new URL(req.url()).pathname.split("/").at(-1);
    const body = req.method() === "GET" ? null : req.postDataJSON();
    const reply = (json, status = 200) => route.fulfill({ json, status });
    if (broken) return route.fulfill({ contentType: "text/html", body: "<!doctype html><html>App shell</html>" });
    if (endpoint === "auth-user") return reply({ user: server.user });
    if (endpoint === "auth-login") {
      const user = Object.values(users).find((entry) => entry.email === body.email.trim().toLowerCase());
      if (!user || body.password !== password) return reply({ error: "Invalid login credentials." }, 401);
      server.user = user;
      return reply({ user });
    }
    if (endpoint === "auth-signup") return server.signupConfirm ? reply({ confirmationRequired: true, email: body.email }) : reply({ error: "Email already registered." }, 400);
    if (endpoint === "auth-recovery") { server.recovery.push(body.email); return reply({ ok: true, message: "If that email has an account, a reset link has been sent." }); }
    if (endpoint === "auth-callback") {
      server.callbacks.push(body.type);
      if (body.token === "expired-test-link") return reply({ error: "Account link expired. Request a new link." }, 400);
      if (body.type === "confirmation") return reply({ confirmed: true, email: users.A.email });
      server.user = users.A;
      return reply({ user: server.user });
    }
    if (endpoint === "auth-logout") {
      if (server.logoutFailure) return reply({ error: "Sign out unavailable." }, 503);
      server.user = null;
      return reply({ ok: true });
    }
    if (endpoint === "flashcard-state") {
      const owner = req.headers()["x-flashcard-user"];
      if (!server.user) return reply({ error: "Your session expired. Sign in again." }, 401);
      if (owner !== server.user.id) return reply({ error: "Account changed.", code: "ACCOUNT_CHANGED" }, 409);
      if (req.method() === "GET") return server.loadFailure ? reply({ error: "Test cloud read failed." }, 503) : reply(server.data[owner] || { state: null, revision: null, updatedAt: null });
      server.puts.push({ owner, state: body.state });
      if ((server.data[owner]?.revision || null) !== body.revision) return reply({ error: "Cloud progress changed.", code: "PROGRESS_CONFLICT" }, 409);
      const revision = owner + "-" + (server.puts.length + 1);
      const updatedAt = new Date().toISOString();
      server.data[owner] = { state: body.state, revision, updatedAt };
      return reply({ ok: true, revision, updatedAt });
    }
    return reply({ error: "Unknown endpoint" }, 404);
  });
  const page = await context.newPage();
  page.on("pageerror", (error) => errors.push(error.message));
  await page.goto(url + hash);
  return { context, page, server };
}
async function signIn(page, email, secret = password) {
  await page.locator(".cloud-account-button").click();
  const modal = page.locator(".auth-modal");
  await modal.getByLabel("Email", { exact: true }).fill(email);
  await modal.getByLabel("Password", { exact: true }).fill(secret);
  await modal.getByRole("button", { name: "Log in", exact: true }).click();
}
async function record(page, owner) { return page.evaluate((key) => JSON.parse(localStorage.getItem(key)), owner ? accountStorageKey(owner) : STORAGE_KEY); }
async function checkDirectionSwitch(page, owner) {
  const control = page.locator(".flashcard-front .card-direction-button");
  assert.equal(await control.count(), 1, "existing account " + owner + " has the same oral direction control as guests");
  const before = (await record(page, users[owner].id)).state.session.answeredCount;
  await control.click();
  assert.equal(await page.locator(".flashcard-front h2").innerText(), owner + " secret", "signed-in cards switch to English first");
  await control.click();
  assert.equal(await page.locator(".flashcard-front h2").innerText(), owner + " Geheimnis", "signed-in cards switch back to German first");
  assert.equal((await record(page, users[owner].id)).state.session.answeredCount, before, "direction changes preserve account review progress");
}
async function review(page) {
  await page.getByRole("button", { name: "Question side", exact: true }).focus();
  await page.keyboard.press("Space");
  await page.getByRole("button", { name: "Good", exact: true }).click();
}

try {
  const main = await setup();
  await main.page.locator(".flashcard").waitFor();
  await signIn(main.page, users.A.email, "wrong-password");
  assert.match(await main.page.getByRole("alert").innerText(), /Invalid login/);
  assert.equal(main.server.puts.length, 0);
  await main.page.getByLabel("Password", { exact: true }).fill(password);
  await main.page.locator(".auth-modal").getByRole("button", { name: "Log in", exact: true }).click();
  await main.page.waitForFunction(() => !document.querySelector(".auth-modal"));
  await main.page.locator(".flashcard-front h2").filter({ hasText: "A Geheimnis" }).waitFor();
  await checkDirectionSwitch(main.page, "A");
  await review(main.page);
  await until(() => main.server.data[users.A.id].state.session.answeredCount === 1);
  assert(!main.server.data[users.A.id].state.cards.some((card) => card.id === "guest-marker"));
  assert((await record(main.page)).cards.some((card) => card.id === "guest-marker"));
  await main.page.getByRole("button", { name: "Add new content", exact: true }).click();
  await main.page.locator(".upload-zone input").setInputFiles({ name: "private-a.csv", mimeType: "text/csv", buffer: Buffer.from("deckName,category,germanWord,englishMeaning\nA import,Private,Privatwort,private import\n") });
  await main.page.locator(".preview-table").getByText("Privatwort", { exact: true }).waitFor();
  await main.page.keyboard.press("Escape");
  await main.page.locator(".cloud-account-button").click();
  main.server.logoutFailure = true;
  await main.page.getByRole("button", { name: "Sign out", exact: true }).click();
  assert.match(await main.page.getByRole("alert").innerText(), /still signed in/);
  assert.equal(main.server.user.id, users.A.id);
  main.server.logoutFailure = false;
  await main.page.getByRole("button", { name: "Sign out", exact: true }).click();
  await main.page.locator(".flashcard-front h2").filter({ hasText: "guest Geheimnis" }).waitFor();
  await signIn(main.page, users.B.email);
  await main.page.locator(".flashcard-front h2").filter({ hasText: "B Geheimnis" }).waitFor();
  await checkDirectionSwitch(main.page, "B");
  await main.page.getByRole("button", { name: "Add new content", exact: true }).click();
  assert.equal(await main.page.locator(".import-modal").getByText("private-a.csv", { exact: true }).count(), 0, "another account cannot see a previous account's import preview");
  assert.equal(await main.page.locator(".preview-table").count(), 0);
  await main.page.keyboard.press("Escape");
  await review(main.page);
  await until(() => main.server.data[users.B.id].state.session.answeredCount === 1);
  assert(!main.server.data[users.B.id].state.cards.some((card) => ["A-marker", "guest-marker"].includes(card.id)));
  assert.equal((await record(main.page, users.A.id)).state.session.answeredCount, 1);
  await main.page.reload();
  await main.page.locator(".cloud-account-button").filter({ hasText: users.B.email }).waitFor();
  assert((await record(main.page, users.B.id)).state.cards.some((card) => card.id === "B-marker"));
  assert.equal(await main.page.locator(".flashcard-front .card-direction-button").count(), 1, "account reload keeps direction controls available");
  console.log("Passed incorrect password, account isolation, autosave, sign-out failure, account switching, and reload.");
  await main.context.close();

  const typed = await setup();
  for (const owner of ["A", "B"]) {
    typed.server.data[users[owner].id].state.settings.studyMode = "typed";
    const source = typed.server.data[users[owner].id].state.cards[0];
    source.exampleGerman = owner === "A" ? "Das ist ein Geheimnis." : "Ich kenne ein Geheimnis.";
    source.exampleEnglish = owner === "A" ? "This is a secret." : "I know a secret.";
  }
  await signIn(typed.page, users.A.email);
  await typed.page.getByRole("textbox", { name: "German answer", exact: true }).waitFor();
  await typed.page.getByRole("button", { name: "Show German first", exact: true }).click();
  await typed.page.getByRole("textbox", { name: "English answer", exact: true }).waitFor();
  assert.equal(await typed.page.locator(".sentence-prompt").innerText(), "Das ist ein Geheimnis.");
  assert.equal(await typed.page.locator(".vocabulary-target").innerText(), "Geheimnis");
  assert.equal(await typed.page.locator(".example-toggle, .typing-detail-grid").count(), 0, "signed-in sentence cards omit duplicate information");
  await until(() => typed.server.data[users.A.id].state.cards.some((card) => card.typingDirection === "english"));
  assert.equal(typed.server.data[users.A.id].state.session.answeredCount, 0, "changing typed language does not grade the account's card");
  await typed.page.reload();
  await typed.page.getByRole("textbox", { name: "English answer", exact: true }).waitFor();
  assert.equal(await typed.page.locator(".sentence-prompt").innerText(), "Das ist ein Geheimnis.", "cloud-loaded sentence direction survives reload");
  await typed.page.locator(".cloud-account-button").click();
  await typed.page.getByRole("button", { name: "Sign out", exact: true }).click();
  await signIn(typed.page, users.B.email);
  await typed.page.getByRole("textbox", { name: "German answer", exact: true }).waitFor();
  assert.equal(await typed.page.locator(".sentence-prompt").innerText(), "I know a secret.", "another account retains its own sentence and typing direction");
  await typed.page.getByRole("button", { name: "Show German first", exact: true }).click();
  await until(() => typed.server.data[users.B.id].state.cards.some((card) => card.typingDirection === "english"));
  await typed.page.locator(".cloud-account-button").click();
  await typed.page.getByRole("button", { name: "Sign out", exact: true }).click();
  await signIn(typed.page, users.A.email);
  await typed.page.getByRole("textbox", { name: "English answer", exact: true }).waitFor();
  assert.equal(await typed.page.locator(".sentence-prompt").innerText(), "Das ist ein Geheimnis.", "returning to an account restores its saved sentence language");
  assert(!typed.server.data[users.B.id].state.cards.some((card) => card.id === "A-marker"), "typed switching preserves account isolation");
  console.log("Passed existing-account typed switches, cloud autosave, reload, and isolated language preferences.");
  await typed.context.close();

  const failure = await setup();
  failure.server.loadFailure = true;
  await signIn(failure.page, users.A.email);
  await failure.page.getByRole("alert").filter({ hasText: "Test cloud read failed" }).waitFor();
  await failure.page.getByTitle("Close", { exact: true }).click();
  await failure.page.getByRole("button", { name: "Switch to dark mode", exact: true }).click();
  await failure.page.waitForTimeout(1200);
  assert.equal(failure.server.puts.length, 0, "failed load cannot trigger an automatic guest upload");
  failure.server.loadFailure = false;
  await failure.page.locator(".cloud-account-button").click();
  await failure.page.getByRole("button", { name: "Retry sync", exact: true }).click();
  await failure.page.getByRole("button", { name: "Load cloud progress", exact: true }).waitFor();
  await failure.page.getByRole("button", { name: "Load cloud progress", exact: true }).click();
  await failure.page.getByTitle("Close", { exact: true }).click();
  await failure.page.locator(".flashcard-front h2").filter({ hasText: "A Geheimnis" }).waitFor();
  assert.equal(failure.server.puts.length, 0);
  console.log("Passed failed-read upload prevention and recovery without replacing cloud data.");
  await failure.context.close();

  const stale = await setup();
  await signIn(stale.page, users.A.email);
  await stale.page.locator(".flashcard").waitFor();
  await stale.page.waitForFunction(() => !document.querySelector(".auth-modal"));
  stale.server.data[users.A.id].revision = "changed-on-another-device";
  stale.server.data[users.A.id].state.session.answeredCount = 9;
  await review(stale.page);
  await until(() => stale.server.puts.length === 1);
  await stale.page.locator(".cloud-account-button").click();
  await stale.page.getByRole("button", { name: "Load cloud progress", exact: true }).waitFor();
  assert.equal(stale.server.data[users.A.id].state.session.answeredCount, 9, "stale snapshot cannot overwrite cloud progress");
  await stale.page.getByRole("button", { name: "Load cloud progress", exact: true }).click();
  await until(() => stale.server.puts.length === 1);
  console.log("Passed conflict detection without silent overwrite.");
  await stale.context.close();

  const fresh = await setup();
  await signIn(fresh.page, users.C.email);
  await fresh.page.waitForFunction(() => !document.querySelector(".auth-modal"));
  const newProfile = await record(fresh.page, users.C.id);
  assert(!newProfile.state.cards.some((card) => ["A-marker", "B-marker", "guest-marker"].includes(card.id)), "new accounts start independently");
  assert.equal(fresh.server.puts.length, 0);
  await fresh.page.locator(".cloud-account-button").click();
  await fresh.page.getByRole("button", { name: "Import guest progress", exact: true }).click();
  await until(() => fresh.server.data[users.C.id]?.state.cards.some((card) => card.id === "guest-marker"));
  console.log("Passed new-account isolation and explicit guest-progress import.");
  await fresh.context.close();

  const expired = await setup();
  await signIn(expired.page, users.A.email);
  await expired.page.waitForFunction(() => !document.querySelector(".auth-modal"));
  expired.server.user = null;
  await review(expired.page);
  await expired.page.locator(".cloud-account-button").filter({ hasText: "Sign in again" }).waitFor();
  assert.equal((await record(expired.page, users.A.id)).dirty, true, "expired sessions preserve pending local progress");
  await expired.page.locator(".cloud-account-button").click();
  await expired.page.getByRole("button", { name: "Sign in again", exact: true }).click();
  await expired.page.getByLabel("Password", { exact: true }).fill(password);
  await expired.page.locator(".auth-modal").getByRole("button", { name: "Log in", exact: true }).click();
  await until(() => expired.server.data[users.A.id].state.session.answeredCount === 1);
  console.log("Passed expired-session recovery with pending progress retained.");
  await expired.context.close();

  const tabs = await setup();
  await signIn(tabs.page, users.A.email);
  await tabs.page.waitForFunction(() => !document.querySelector(".auth-modal"));
  const second = await tabs.context.newPage();
  await second.goto(url);
  await second.locator(".cloud-account-button").filter({ hasText: users.A.email }).waitFor();
  await second.locator(".cloud-account-button").click();
  await second.getByRole("button", { name: "Sign out", exact: true }).click();
  await tabs.page.locator(".flashcard-front h2").filter({ hasText: "guest Geheimnis" }).waitFor();
  assert.equal(tabs.server.user, null);
  console.log("Passed sign-out propagation between tabs.");
  await tabs.context.close();

  const signup = await setup();
  await signup.page.locator(".cloud-account-button").click();
  await signup.page.getByRole("button", { name: "Need an account? Create one", exact: true }).click();
  await signup.page.getByLabel("Email", { exact: true }).fill("new@example.test");
  await signup.page.getByLabel("Password", { exact: true }).fill(password);
  await signup.page.getByLabel("Confirm password", { exact: true }).fill(password);
  await signup.page.getByRole("button", { name: "Create account", exact: true }).click();
  await signup.page.getByRole("status").filter({ hasText: "Check your email" }).waitFor();
  assert.equal(signup.server.puts.length, 0, "unconfirmed signup cannot upload data");
  await signup.page.getByRole("button", { name: "Forgot password?", exact: true }).click();
  await signup.page.getByRole("button", { name: "Send reset link", exact: true }).click();
  await until(() => signup.server.recovery.length === 1);
  await signup.page.getByRole("status").filter({ hasText: "reset link" }).waitFor();
  console.log("Passed confirmation-required signup and password-reset request.");
  await signup.context.close();

  for (const type of ["confirmation", "recovery", "invite"]) {
    const callback = await setup("#" + type + "_token=test-link");
    if (type === "confirmation") {
      await callback.page.getByRole("status").filter({ hasText: "Email confirmed" }).waitFor();
      assert.equal(callback.server.callbacks.length, 1, "StrictMode consumes a confirmation token only once");
    } else {
      await callback.page.getByLabel("New password", { exact: true }).fill(password);
      await callback.page.getByLabel("Confirm password", { exact: true }).fill(password);
      await callback.page.getByRole("button", { name: type === "invite" ? "Accept invitation" : "Set new password", exact: true }).click();
      await callback.page.locator(".cloud-account-button").filter({ hasText: users.A.email }).waitFor();
    }
    assert.equal(await callback.page.evaluate(() => location.hash), "", "account tokens are removed from browser history");
    await callback.context.close();
  }
  const unavailable = await setup("", true);
  await signIn(unavailable.page, users.A.email);
  await unavailable.page.getByRole("alert").filter({ hasText: "unavailable" }).waitFor();
  assert((await record(unavailable.page)).cards.some((card) => card.id === "guest-marker"));
  await unavailable.context.close();
  assert.deepEqual(errors, [], "no unhandled browser errors");
  console.log("Passed confirmation/recovery/invite callbacks and unavailable-server handling.");
} finally {
  await browser.close();
}
