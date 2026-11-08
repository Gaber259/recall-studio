import assert from "node:assert/strict";
import { mock, test } from "node:test";

const origin = "https://app.example.test";
const identityUrl = origin + "/.netlify/identity";
const user = { id: "test-account-A", email: "a@example.test", confirmed_at: "2026-01-01T00:00:00Z" };
const cookieJar = new Map();
const cookiesSet = [];
const blobs = new Map();
const blobWrites = [];
const tokenUsers = new Map();
let autoConfirm = false;
let providerDown = false;
let loginDown = false;
let storageDown = false;
let missingEtag = false;
let revision = 0;
let recoveredPassword = null;
let recoveryEmail = null;
function token(expiry) {
  return "test." + Buffer.from(JSON.stringify({ sub: user.id, exp: expiry })).toString("base64url") + ".test";
}
const freshToken = token(Math.floor(Date.now() / 1000) + 3600);
tokenUsers.set(freshToken, user);
globalThis.Netlify = {
  context: {
    url: origin,
    cookies: {
      get: (name) => cookieJar.get(name),
      set: (cookie) => { cookieJar.set(cookie.name, cookie.value); cookiesSet.push(cookie); },
      delete: (name) => cookieJar.delete(name),
    },
  },
};
globalThis.netlifyIdentityContext = { url: identityUrl };
globalThis.fetch = async (url, options = {}) => {
  assert(String(url).startsWith(identityUrl), "test must not contact an external service");
  if (providerDown) throw new Error("Simulated provider outage");
  const endpoint = String(url).slice(identityUrl.length);
  if (endpoint === "/token") {
    if (loginDown) throw new Error("Sign-in service unavailable");
    const body = new URLSearchParams(options.body);
    if (body.get("grant_type") === "refresh_token" || body.get("password") === "test-password-123" || body.get("password") === recoveredPassword) {
      return Response.json({ access_token: freshToken, refresh_token: "test-refresh" });
    }
    return Response.json({ error_description: "Invalid login credentials" }, { status: 401 });
  }
  if (endpoint === "/user") {
    const auth = new Headers(options.headers).get("Authorization");
    const current = tokenUsers.get(auth?.replace(/^Bearer /, ""));
    if (current && options.method === "PUT") recoveredPassword = JSON.parse(options.body).password;
    return current ? Response.json(current) : Response.json({ msg: "Unauthorized" }, { status: 401 });
  }
  if (endpoint === "/signup") return Response.json({ ...user, confirmed_at: autoConfirm ? user.confirmed_at : undefined });
  if (endpoint === "/verify") {
    const body = JSON.parse(options.body);
    if (body.token === "expired") return Response.json({ msg: "Expired token" }, { status: 400 });
    if (body.password) recoveredPassword = body.password;
    return Response.json({ access_token: freshToken, refresh_token: "test-refresh", expires_in: 3600, token_type: "bearer" });
  }
  if (endpoint === "/recover") { recoveryEmail = JSON.parse(options.body).email; return Response.json({}); }
  if (endpoint === "/logout") return new Response(null, { status: 204 });
  throw new Error("Unknown simulated identity endpoint");
};

mock.module("@netlify/blobs", { namedExports: { getStore: (options) => {
  assert.equal(options.name, "flashcard-progress");
  assert.equal(options.consistency, "strong");
  return {
    getWithMetadata: async (key) => { if (storageDown) throw new Error("Storage unavailable"); return blobs.get(key) || null; },
    setJSON: async (key, value, condition) => {
      if (storageDown) throw new Error("Storage unavailable");
      if (missingEtag) return { modified: true, etag: "" };
      const previous = blobs.get(key);
      if (condition.onlyIfNew ? Boolean(previous) : previous?.etag !== condition.onlyIfMatch) return { modified: false };
      const etag = "test-revision-" + ++revision;
      blobs.set(key, { data: value, etag });
      blobWrites.push(key);
      return { modified: true, etag };
    },
  };
} } });
const login = (await import("../netlify/functions/auth-login.js")).default;
const signup = (await import("../netlify/functions/auth-signup.js")).default;
const logout = (await import("../netlify/functions/auth-logout.js")).default;
const currentUser = (await import("../netlify/functions/auth-user.js")).default;
const progress = (await import("../netlify/functions/flashcard-state.js")).default;
const recovery = (await import("../netlify/functions/auth-recovery.js")).default;
const callback = (await import("../netlify/functions/auth-callback.js")).default;
function request(method = "POST", body, headers = {}) {
  return new Request(origin + "/.netlify/functions/test", { method, headers: { Origin: origin, "Content-Type": "application/json", ...headers }, ...(body === undefined ? {} : { body: JSON.stringify(body) }) });
}

test("sign-in validates input, origin, methods and provider failures", async () => {
  assert.equal((await login(request("GET"))).status, 405);
  assert.equal((await login(request("POST", { email: user.email, password: "wrong" }, { Origin: "https://other.example.test" }))).status, 403);
  assert.equal((await login(request("POST", { email: 42, password: [] }))).status, 400);
  assert.equal((await login(request("POST", { email: user.email, password: "wrong" }))).status, 401);
  providerDown = true;
  assert.equal((await login(request("POST", { email: user.email, password: "test-password-123" }))).status, 503);
  providerDown = false;
  const response = await login(request("POST", { email: " A@EXAMPLE.TEST ", password: "test-password-123" }));
  assert.equal(response.status, 200);
  assert.deepEqual((await response.json()).user, { id: user.id, email: user.email });
  assert(cookiesSet.every((cookie) => cookie.secure && cookie.sameSite === "Lax"));
  assert.equal(response.headers.get("Cache-Control"), "no-store");
  assert.equal(response.headers.get("X-Content-Type-Options"), "nosniff");
  assert.equal(response.headers.get("Vary"), "Cookie");
});
test("all six dedicated account entrypoints are executable and reject invalid requests", async () => {
  for (const handler of [login, signup, logout, currentUser, recovery, callback]) assert.equal(typeof handler, "function");
  assert.equal((await login(request("POST", {}, { "Content-Type": "text/plain" }))).status, 415);
  assert.equal((await login(request("POST", []))).status, 400);
  assert.equal((await login(request("POST", { notes: "x".repeat(16385) }))).status, 413);
  const malformed = new Request(origin + "/.netlify/functions/auth-login", {
    method: "POST", headers: { Origin: origin, "Content-Type": "application/json" }, body: "{",
  });
  assert.equal((await login(malformed)).status, 400);
});
test("unconfirmed signup never reports a logged-in user; confirmed signup establishes a session", async () => {
  cookieJar.clear();
  const pending = await signup(request("POST", { email: user.email, password: "test-password-123" }));
  assert.equal((await pending.json()).confirmationRequired, true);
  assert.equal(cookieJar.size, 0);
  autoConfirm = true;
  loginDown = true;
  assert.equal((await (await signup(request("POST", { email: user.email, password: "test-password-123" }))).json()).signInRequired, true, "a created account is retained when automatic sign-in fails");
  loginDown = false;
  const confirmed = await signup(request("POST", { email: user.email, password: "test-password-123" }));
  assert.equal((await confirmed.json()).user.id, user.id);
  assert(cookieJar.has("nf_jwt"));
});
test("expired access tokens refresh before account lookup, including stale request contexts", async () => {
  const expired = token(Math.floor(Date.now() / 1000) - 100);
  cookieJar.set("nf_jwt", expired);
  cookieJar.set("nf_refresh", "test-refresh");
  globalThis.netlifyIdentityContext.token = expired;
  const response = await currentUser(request("GET"));
  assert.equal((await response.json()).user.id, user.id);
  assert.equal(cookieJar.get("nf_jwt"), freshToken);
  delete globalThis.netlifyIdentityContext.token;
});
test("progress is authenticated and scoped to the expected account; writes require a matching revision", async () => {
  cookieJar.clear();
  assert.equal((await progress(request("GET"))).status, 401);
  cookieJar.set("nf_jwt", freshToken);
  assert.equal((await progress(request("PUT", { state: { cards: [] }, revision: null }, { "X-Flashcard-User": "another-account" }))).status, 409);
  assert.equal(blobWrites.length, 0);
  const headers = { "X-Flashcard-User": user.id };
  assert.equal((await progress(request("PUT", { state: { cards: [] } }, headers))).status, 428);
  const created = await progress(request("PUT", { state: { cards: [], undoStack: ["private"] }, revision: null }, headers));
  const saved = await created.json();
  assert.equal(created.status, 200);
  assert.deepEqual(blobs.get("user-" + user.id + ".json").data.state.undoStack, []);
  const loaded = await progress(request("GET", undefined, headers));
  assert.equal((await loaded.json()).revision, saved.revision);
  assert.equal((await progress(request("PUT", { state: { cards: [] }, revision: null }, headers))).status, 409);
  assert.equal((await progress(request("PUT", { state: { cards: [] }, revision: saved.revision }, headers))).status, 200);
  missingEtag = true;
  assert.equal((await progress(request("PUT", { state: { cards: [] }, revision: "test" }, headers))).status, 503);
  missingEtag = false;
  storageDown = true;
  assert.equal((await progress(request("GET", undefined, headers))).status, 503);
  storageDown = false;
});
test("email confirmation, recovery and invite links are validated and complete the intended account flow", async () => {
  assert.equal((await callback(request("POST", { type: "confirmation", token: "expired" }))).status, 400);
  assert.equal((await callback(request("POST", { type: "confirmation", token: "test-link" })).then((response) => response.json())).confirmed, true);
  assert.equal((await recovery(request("POST", { email: user.email }))).status, 200);
  assert.equal(recoveryEmail, user.email);
  assert.equal((await callback(request("POST", { type: "recovery", token: "test-link", password: "short" }))).status, 400);
  for (const type of ["recovery", "invite"]) {
    const result = await callback(request("POST", { type, token: "test-link", password: "new-test-password" }));
    assert.equal(result.status, 200);
    assert.equal((await result.json()).user.id, user.id);
    assert.equal(recoveredPassword, "new-test-password");
  }
  loginDown = true;
  const partial = await callback(request("POST", { type: "recovery", token: "test-link", password: "new-test-password" }));
  assert.equal((await partial.json()).passwordUpdated, true, "reset success is shown even if subsequent sign-in is unavailable");
  loginDown = false;
});
test("sign-out rejects cross-origin requests and removes both session cookies", async () => {
  assert.equal((await logout(request("POST", {}, { Origin: "https://other.example.test" }))).status, 403);
  assert(cookieJar.has("nf_jwt"));
  assert.equal((await logout(request("POST", {}))).status, 200);
  assert.equal(cookieJar.size, 0);
});
