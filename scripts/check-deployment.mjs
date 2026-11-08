import assert from "node:assert/strict";

const base = new URL(process.argv[2] || "https://gorgeous-gumption-60de86.netlify.app").origin;

async function check(endpoint, method, status, origin = base) {
  const response = await fetch(base + "/.netlify/functions/" + endpoint, {
    method,
    cache: "no-store",
    signal: AbortSignal.timeout(20_000),
    ...(method === "POST" ? { headers: { Origin: origin, "Content-Type": "application/json" }, body: "{}" } : {}),
  });
  assert(response.headers.get("content-type")?.includes("application/json"), endpoint + " returned HTML instead of account JSON");
  assert.equal(response.status, status, method + " " + endpoint);
  assert.equal(response.headers.get("cache-control"), "no-store", "account responses must not be cached");
  return response.json();
}

// These anonymous checks never supply credentials, consume links, or create data.
assert.equal((await check("auth-user", "GET", 200)).user, null);
for (const endpoint of ["auth-login", "auth-signup", "auth-logout", "auth-recovery", "auth-callback"]) {
  await check(endpoint, "GET", 405);
}
await check("flashcard-state", "GET", 401);
for (const endpoint of ["auth-login", "auth-signup", "auth-recovery", "auth-callback"]) {
  await check(endpoint, "POST", 400);
}
await check("auth-login", "POST", 403, "https://untrusted.example.test");
console.log("Verified all six account endpoints, protected progress, JSON responses, validation, and origin checks at " + base);
