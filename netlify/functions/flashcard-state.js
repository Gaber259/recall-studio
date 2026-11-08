import { getStore } from "@netlify/blobs";
import { verifyRequestOrigin } from "@netlify/identity";
import { authenticatedUser, authError, json } from "../lib/auth.js";

const STORE_NAME = "flashcard-progress";

function stateKey(user) {
  return "user-" + user.id + ".json";
}

export default async function handler(request) {
  if (!["GET", "PUT"].includes(request.method)) return json({ error: "Method not allowed" }, 405, { Allow: "GET, PUT" });
  try {
    if (request.method === "PUT") verifyRequestOrigin(request);
    const user = await authenticatedUser();
    if (!user) return json({ error: "Your session expired. Sign in again." }, 401);
    if (request.headers.get("X-Flashcard-User") !== user.id) {
      return json({ error: "The signed-in account changed. Sign in again before syncing.", code: "ACCOUNT_CHANGED" }, 409);
    }
    const store = getStore({ name: STORE_NAME, consistency: "strong" });
    if (request.method === "GET") {
      const saved = await store.getWithMetadata(stateKey(user), { type: "json" });
      return json({ state: saved?.data?.state || null, updatedAt: saved?.data?.updatedAt || null, revision: saved?.etag || null });
    }
    const { state, revision } = await request.json();
    if (!state || typeof state !== "object" || !Array.isArray(state.cards) || !state.cards.every((card) => card && typeof card.id === "string")) {
      return json({ error: "Missing or invalid app state." }, 400);
    }
    if (revision !== null && (typeof revision !== "string" || !revision)) return json({ error: "Load cloud progress before saving." }, 428);

    const payload = {
      state: { ...state, undoStack: [] },
      updatedAt: new Date().toISOString(),
    };
    const result = await store.setJSON(stateKey(user), payload, revision === null ? { onlyIfNew: true } : { onlyIfMatch: revision });
    if (!result.modified) return json({ error: "Cloud progress changed on another device. Choose which progress to keep.", code: "PROGRESS_CONFLICT" }, 409);
    if (!result.etag) throw new Error("Cloud save could not be verified.");
    return json({ ok: true, updatedAt: payload.updatedAt, revision: result.etag });
  } catch (error) {
    return authError(error, "Cloud progress is temporarily unavailable. Device progress has been kept.");
  }
}
