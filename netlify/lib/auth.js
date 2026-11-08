import { AuthError, MissingIdentityError, getIdentityConfig, getUser, refreshSession } from "@netlify/identity";

export function json(data, status = 200, headers = {}) {
  return Response.json(data, { status, headers: { "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff", Vary: "Cookie", ...headers } });
}

export function authError(error, fallback) {
  if (error instanceof MissingIdentityError) return json({ error: "Netlify Identity is unavailable. Open the deployed app or use Netlify Dev." }, 503);
  const providerStatus = error.status ?? error.cause?.status;
  const status = Number.isInteger(providerStatus) && providerStatus >= 400 && providerStatus < 600 ? providerStatus : error instanceof SyntaxError ? 400 : 503;
  let message = status >= 500 ? fallback : error.message || fallback;
  if (error instanceof AuthError) {
    if (/email.*not.*confirmed/i.test(error.message)) message = "Check your email and confirm your account before signing in.";
    else if (status === 401 || status === 400 && /credentials|password|grant/i.test(error.message)) message = "Invalid email or password. Please try again.";
    else if (status === 403) message = "This action is not allowed. Signups may be invite-only, or the request origin is invalid.";
    else if (status === 429) message = "Too many attempts. Wait a moment before trying again.";
  }
  return json({ error: message }, status);
}

export async function readAuthBody(request) {
  if (request.headers.get("content-type")?.split(";")[0].trim().toLowerCase() !== "application/json") {
    throw Object.assign(new Error("Send the request as JSON."), { status: 415 });
  }
  const text = await request.text();
  if (new TextEncoder().encode(text).length > 16384) throw Object.assign(new Error("The request is too large."), { status: 413 });
  const body = JSON.parse(text);
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    throw Object.assign(new Error("Send a valid JSON object."), { status: 400 });
  }
  return body;
}

export function credentials(body, signup = false) {
  const email = typeof body?.email === "string" ? body.email.trim().toLowerCase() : "";
  const password = body?.password;
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 254 || typeof password !== "string" || !password || password.length > 1024) {
    throw Object.assign(new Error("A valid email and password are required."), { status: 400 });
  }
  if (signup && password.length < 8) throw Object.assign(new Error("Use at least 8 characters for your password."), { status: 400 });
  return { email, password };
}

export function publicUser(user) {
  if (!user || typeof user.id !== "string" || !user.id || typeof user.email !== "string" || !user.email) {
    throw Object.assign(new Error("The account could not be verified."), { status: 502 });
  }
  return { id: user.id, email: user.email };
}

export async function authenticatedUser() {
  if (!getIdentityConfig()) throw new MissingIdentityError();
  const token = await refreshSession();
  if (!token) return getUser();
  // The request context can still contain the expired token after cookie refresh.
  const response = await fetch(getIdentityConfig().url + "/user", {
    headers: { Authorization: "Bearer " + token }, signal: AbortSignal.timeout(12_000),
  });
  if (response.status === 401) return null;
  if (!response.ok) throw new Error("Could not verify the refreshed session.");
  return response.json();
}
