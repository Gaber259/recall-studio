const API_BASE = "/.netlify/functions";

async function readJson(response) {
  let data;
  try {
    data = await response.json();
    if (!data || typeof data !== "object" || Array.isArray(data)) throw new Error();
  } catch {
    const error = new Error("Cloud sign-in is unavailable here. Use the deployed Netlify app or Netlify Dev.");
    error.status = response.status >= 400 ? response.status : 404;
    throw error;
  }
  if (!response.ok) {
    const error = new Error(data.error || "Cloud sync request failed.");
    error.status = response.status;
    error.code = data.code;
    throw error;
  }
  return data;
}

async function apiFetch(path, options = {}) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 20_000);
  try {
    const response = await fetch(API_BASE + path, {
      ...options,
      credentials: "include",
      cache: "no-store",
      signal: controller.signal,
      headers: { "Content-Type": "application/json", ...options.headers },
    });
    return await readJson(response);
  } catch (error) {
    if (error.name === "AbortError") throw new Error("Cloud request timed out. Please try again.");
    throw error;
  } finally {
    clearTimeout(timer);
  }
}

function checkedUser(user, optional = false) {
  if (optional && user === null) return null;
  if (!user || typeof user.id !== "string" || !user.id || typeof user.email !== "string" || !user.email) {
    throw new Error("The sign-in service returned an invalid account. Please try again.");
  }
  return { id: user.id, email: user.email };
}

export async function getCloudUser() {
  const data = await apiFetch("/auth-user");
  return checkedUser(data.user, true);
}

export async function loginCloudUser(email, password) {
  const data = await apiFetch("/auth-login", {
    method: "POST",
    body: JSON.stringify({ email, password }),
  });
  return checkedUser(data.user);
}

export async function signupCloudUser(email, password) {
  const data = await apiFetch("/auth-signup", {
    method: "POST",
    body: JSON.stringify({ email, password }),
  });
  if (data.confirmationRequired === true) return { confirmationRequired: true, email: data.email };
  if (data.signInRequired === true) return { signInRequired: true, email: data.email };
  return { user: checkedUser(data.user) };
}

export async function logoutCloudUser() {
  await apiFetch("/auth-logout", { method: "POST" });
}

export async function loadCloudState(userId) {
  const data = await apiFetch("/flashcard-state", { headers: { "X-Flashcard-User": userId } });
  if (!("state" in data) || (data.state !== null && (typeof data.state !== "object" || !Array.isArray(data.state.cards) || !data.state.cards.every((card) => card && typeof card.id === "string")))) {
    throw new Error("Cloud progress could not be read. Automatic upload has been paused.");
  }
  return { state: data.state, updatedAt: data.updatedAt || null, revision: data.revision || null };
}

export async function saveCloudState(state, userId, revision = null) {
  return apiFetch("/flashcard-state", {
    method: "PUT",
    headers: { "X-Flashcard-User": userId },
    body: JSON.stringify({ state, revision }),
  });
}

export async function requestCloudPasswordRecovery(email) {
  return apiFetch("/auth-recovery", { method: "POST", body: JSON.stringify({ email }) });
}

export async function completeCloudCallback(type, token, password) {
  const data = await apiFetch("/auth-callback", { method: "POST", body: JSON.stringify({ type, token, password }) });
  return { ...data, user: data.user ? checkedUser(data.user) : null };
}
