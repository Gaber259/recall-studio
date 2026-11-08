export const STORAGE_KEY = "recall-studio-state-v1";

function getStorage() {
  try {
    return typeof window === "undefined" ? null : window.localStorage;
  } catch {
    return null;
  }
}

function createPersistableState(state) {
  if (!state || typeof state !== "object") return state;
  return {
    ...state,
    undoStack: [],
  };
}

export function saveAppState(state, storage = getStorage()) {
  if (!storage) return false;
  try {
    storage.setItem(STORAGE_KEY, JSON.stringify(createPersistableState(state)));
    return true;
  } catch (error) {
    console.warn("Could not save flashcard progress.", error);
    return false;
  }
}

export function loadSavedState(storage = getStorage()) {
  if (!storage) return null;
  try {
    const raw = storage.getItem(STORAGE_KEY);
    if (!raw) return null;
    return JSON.parse(raw);
  } catch {
    return null;
  }
}

export function accountStorageKey(userId) {
  return STORAGE_KEY + ":account:" + encodeURIComponent(userId);
}

export function loadAccountRecord(userId, storage = getStorage()) {
  try {
    // Keep each tab's unsynced progress if another tab updates the shared cache.
    const pending = typeof window !== "undefined" ? JSON.parse(window.sessionStorage.getItem(accountStorageKey(userId))) : null;
    if (pending?.dirty) return pending;
  } catch { /* Fall back to the shared account cache if tab storage is unavailable. */ }
  try {
    return storage ? JSON.parse(storage.getItem(accountStorageKey(userId))) : null;
  } catch {
    return null;
  }
}

export function saveAccountRecord(userId, record, storage = getStorage()) {
  const value = JSON.stringify({ ...record, state: createPersistableState(record.state) });
  let saved = false;
  try {
    if (storage) { storage.setItem(accountStorageKey(userId), value); saved = true; }
  } catch { /* A tab cache can still preserve progress when local storage is full. */ }
  try {
    if (typeof window !== "undefined") { window.sessionStorage.setItem(accountStorageKey(userId), value); saved = true; }
  } catch { /* Cloud sync remains available without a tab cache. */ }
  return saved;
}

export function rememberAccount(user, storage = getStorage()) {
  try {
    if (!storage) return;
    if (user) storage.setItem(STORAGE_KEY + ":last-account", JSON.stringify(user));
    else storage.removeItem(STORAGE_KEY + ":last-account");
  } catch { /* Cloud access can continue when browser storage is unavailable. */ }
}

export function getRememberedAccount(storage = getStorage()) {
  try {
    return storage ? JSON.parse(storage.getItem(STORAGE_KEY + ":last-account")) : null;
  } catch {
    return null;
  }
}

export function clearSavedState(storage = getStorage()) {
  if (!storage) return false;
  try {
    storage.removeItem(STORAGE_KEY);
    return true;
  } catch {
    return false;
  }
}

export function createMemoryStorage(options = {}) {
  const store = new Map();

  return {
    getItem(key) {
      return store.has(key) ? store.get(key) : null;
    },
    setItem(key, value) {
      if (options.throwOnSet) throw new Error("Simulated storage failure");
      store.set(key, String(value));
    },
    removeItem(key) {
      store.delete(key);
    },
    clear() {
      store.clear();
    },
  };
}
