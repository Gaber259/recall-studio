import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { completeCloudCallback, getCloudUser, loadCloudState, loginCloudUser, logoutCloudUser, requestCloudPasswordRecovery, saveCloudState, signupCloudUser } from "./cloudSync.js";
import { getRememberedAccount, loadAccountRecord, loadSavedState, rememberAccount, saveAccountRecord, saveAppState, STORAGE_KEY } from "./localStorage.js";

function readCallback() {
  const params = new URLSearchParams(window.location.hash.slice(1));
  for (const type of ["confirmation", "recovery", "invite"]) {
    const token = params.get(type + "_token");
    if (token) return { type, token };
  }
  return null;
}

export default function useCloudAccount({ appState, setAppState, hydrate, initialState, snapshot }) {
  const [account, setAccount] = useState({ user: null, status: "checking", error: "", empty: false, hasProfile: true });
  const [auth, setAuth] = useState({ open: false, mode: "login", busy: false, error: "", notice: "", email: "" });
  const stateRef = useRef(appState);
  const accountRef = useRef(account);
  const ownerRef = useRef(null);
  const localReadyRef = useRef(true);
  const cloudReadyRef = useRef(false);
  const lastSyncedRef = useRef(null);
  const remoteRef = useRef({ revision: null, updatedAt: null });
  const generationRef = useRef(0);
  const busyRef = useRef(false);
  const timerRef = useRef(null);
  const savingRef = useRef(null);
  const callbackRef = useRef(readCallback());
  const bootstrapRef = useRef(null);

  useLayoutEffect(() => { stateRef.current = appState; accountRef.current = account; }, [appState, account]);
  const updateAccount = useCallback((value) => {
    accountRef.current = { ...accountRef.current, ...value };
    setAccount(accountRef.current);
  }, []);
  const pause = useCallback(() => {
    cloudReadyRef.current = false;
    window.clearTimeout(timerRef.current);
  }, []);

  const activate = useCallback((user, profile, remote, status = "synced", dirty = false, hasProfile = true) => {
    ownerRef.current = user.id;
    localReadyRef.current = true;
    cloudReadyRef.current = status === "synced";
    const metadata = { revision: remote.revision || null, updatedAt: remote.updatedAt || null };
    remoteRef.current = metadata;
    lastSyncedRef.current = dirty ? null : profile;
    stateRef.current = profile;
    setAppState(profile);
    saveAccountRecord(user.id, { state: profile, dirty, ...metadata });
    if (status !== "expired") rememberAccount(user);
    updateAccount({ user, status, empty: !remote.state && !dirty, hasProfile, error: "" });
  }, [setAppState, updateAccount]);

  const flush = useCallback(() => {
    if (savingRef.current) return savingRef.current;
    const owner = ownerRef.current;
    const generation = generationRef.current;
    const run = async () => {
      while (cloudReadyRef.current && owner && owner === ownerRef.current && generation === generationRef.current && stateRef.current !== lastSyncedRef.current) {
        const profile = stateRef.current;
        updateAccount({ status: "saving", error: "" });
        const reply = await saveCloudState(snapshot(profile), owner, remoteRef.current.revision);
        if (generation !== generationRef.current || owner !== ownerRef.current) return;
        if (reply.ok !== true || typeof reply.revision !== "string" || !reply.revision) throw new Error("Cloud save could not be verified. Device progress has been kept.");
        remoteRef.current = { revision: reply.revision, updatedAt: reply.updatedAt };
        lastSyncedRef.current = profile;
        saveAccountRecord(owner, { state: stateRef.current, dirty: stateRef.current !== profile, ...remoteRef.current });
        updateAccount({ status: stateRef.current === profile ? "synced" : "saving", empty: false });
      }
    };
    const pending = run().catch((error) => {
      if (generation === generationRef.current && owner === ownerRef.current) {
        pause();
        updateAccount({ status: error.code === "PROGRESS_CONFLICT" ? "conflict" : error.status === 401 || error.code === "ACCOUNT_CHANGED" ? "expired" : "error", error: error.message, ...(error.code === "ACCOUNT_CHANGED" ? { hasProfile: false } : {}) });
      }
      throw error;
    }).finally(() => { if (savingRef.current === pending) savingRef.current = null; });
    savingRef.current = pending;
    return pending;
  }, [pause, snapshot, updateAccount]);

  const loadProfile = useCallback(async (user, preferCloud = false) => {
    const generation = ++generationRef.current;
    pause();
    localReadyRef.current = false;
    updateAccount({ user, status: "loading", error: "" });
    const cached = loadAccountRecord(user.id);
    try {
      const remote = await loadCloudState(user.id);
      if (generation !== generationRef.current) return false;
      const conflicted = !preferCloud && cached?.dirty && cached.revision !== remote.revision && Boolean(remote.state);
      const useLocal = !preferCloud && cached?.state && cached.dirty;
      const profile = hydrate(useLocal ? cached.state : remote.state || cached?.state || initialState());
      activate(user, profile, remote, conflicted ? "conflict" : "synced", Boolean(useLocal));
      if (conflicted) updateAccount({ error: "Cloud progress changed on another device. Choose the progress to keep." });
      return !conflicted;
    } catch (error) {
      if (generation !== generationRef.current) return false;
      const profile = cached?.state ? hydrate(cached.state) : initialState();
      const status = error.status === 401 || error.code === "ACCOUNT_CHANGED" ? "expired" : "error";
      activate(user, profile, cached || { revision: null, updatedAt: null }, status, Boolean(cached?.dirty), error.code !== "ACCOUNT_CHANGED" && Boolean(cached?.state));
      updateAccount({ error: error.message });
      return false;
    }
  }, [activate, hydrate, initialState, pause, updateAccount]);

  const restoreGuest = useCallback(() => {
    ++generationRef.current;
    pause();
    ownerRef.current = null;
    localReadyRef.current = true;
    const saved = loadSavedState();
    const profile = saved ? hydrate(saved) : initialState();
    stateRef.current = profile;
    setAppState(profile);
    rememberAccount(null);
    updateAccount({ user: null, status: "local", error: "", empty: false, hasProfile: true });
  }, [hydrate, initialState, pause, setAppState, updateAccount]);

  useEffect(() => {
    if (!localReadyRef.current) return;
    const owner = ownerRef.current;
    if (!owner) { saveAppState(appState); return; }
    const dirty = appState !== lastSyncedRef.current;
    saveAccountRecord(owner, { state: appState, dirty, ...remoteRef.current });
    window.clearTimeout(timerRef.current);
    if (dirty && cloudReadyRef.current) timerRef.current = window.setTimeout(() => { flush().catch(() => {}); }, 900);
    return () => window.clearTimeout(timerRef.current);
  }, [appState, flush]);

  useEffect(() => {
    let cancelled = false;
    const generation = generationRef.current;
    if (!bootstrapRef.current) bootstrapRef.current = (async () => {
      const callback = callbackRef.current;
      if (callback) {
        window.history.replaceState(null, "", window.location.pathname + window.location.search);
        if (callback.type !== "confirmation") return { callback };
        const result = await completeCloudCallback(callback.type, callback.token);
        callbackRef.current = null;
        return { user: await getCloudUser(), confirmedEmail: result.email };
      }
      return { user: await getCloudUser() };
    })();
    bootstrapRef.current.then(async (result) => {
      if (cancelled || generation !== generationRef.current) return;
      if (result.callback) {
        setAuth((previous) => ({ ...previous, open: true, mode: result.callback.type === "invite" ? "invite" : "reset" }));
        updateAccount({ status: "local" });
      } else {
        if (result.user) await loadProfile(result.user);
        else { rememberAccount(null); updateAccount({ status: "local" }); }
        if (result.confirmedEmail) setAuth((previous) => ({ ...previous, open: true, mode: "login", email: result.confirmedEmail, notice: "Email confirmed. You can now sign in." }));
      }
    }).catch((error) => {
      if (cancelled || generation !== generationRef.current) return;
      const remembered = getRememberedAccount();
      const cached = remembered?.id ? loadAccountRecord(remembered.id) : null;
      if (cached?.state) {
        activate(remembered, hydrate(cached.state), cached, "error", Boolean(cached.dirty));
        updateAccount({ error: error.message });
      } else updateAccount({ status: error.status === 404 ? "local" : "error", error: error.message });
      if (callbackRef.current) setAuth((previous) => ({ ...previous, open: true, mode: "login", error: "This account link could not be completed. Request a new link or sign in." }));
    });
    return () => { cancelled = true; };
  }, [activate, hydrate, loadProfile, updateAccount]);

  const submit = useCallback(async ({ email, password, mode }) => {
    if (busyRef.current) return;
    busyRef.current = true;
    setAuth((previous) => ({ ...previous, busy: true, error: "", notice: "" }));
    try {
      if (mode === "forgot") {
        const reply = await requestCloudPasswordRecovery(email.trim());
        setAuth((previous) => ({ ...previous, notice: reply.message }));
        return;
      }
      await flush().catch(() => {});
      pause();
      ++generationRef.current;
      let user;
      if (mode === "reset" || mode === "invite") {
        if (!callbackRef.current) throw new Error("Request a new account link.");
        const result = await completeCloudCallback(callbackRef.current.type, callbackRef.current.token, password);
        user = result.user;
        callbackRef.current = null;
        if (result.signInRequired) {
          setAuth((previous) => ({ ...previous, mode: "login", email: result.email, notice: "Password updated. Sign in with your new password." }));
          return;
        }
      } else if (mode === "signup") {
        const result = await signupCloudUser(email.trim(), password);
        if (result.signInRequired) {
          setAuth((previous) => ({ ...previous, mode: "login", email: result.email, notice: "Account created. Please sign in to finish." }));
          return;
        }
        if (result.confirmationRequired) {
          setAuth((previous) => ({ ...previous, mode: "login", notice: "Account created. Check your email and open the confirmation link before signing in." }));
          return;
        }
        user = result.user;
      } else user = await loginCloudUser(email.trim(), password);
      if (!user) throw new Error("The account could not be verified. Please sign in again.");
      const ready = await loadProfile(user);
      setAuth((previous) => ({ ...previous, open: !ready, mode: "account" }));
    } catch (error) {
      if (accountRef.current.user) updateAccount({ status: "error", error: error.message });
      setAuth((previous) => ({ ...previous, error: error.message || "Could not sign in." }));
    } finally {
      busyRef.current = false;
      setAuth((previous) => ({ ...previous, busy: false }));
    }
  }, [flush, loadProfile, pause, updateAccount]);

  const signOut = useCallback(async () => {
    if (busyRef.current) return;
    busyRef.current = true;
    setAuth((previous) => ({ ...previous, busy: true, error: "" }));
    try {
      await flush().catch(() => {});
      pause();
      await logoutCloudUser();
      restoreGuest();
      setAuth((previous) => ({ ...previous, open: false, mode: "login", notice: "", email: "" }));
    } catch (error) {
      updateAccount({ status: "error", error: error.message });
      setAuth((previous) => ({ ...previous, error: "Sign-out failed. You are still signed in. Please try again." }));
    } finally {
      busyRef.current = false;
      setAuth((previous) => ({ ...previous, busy: false }));
    }
  }, [flush, pause, restoreGuest, updateAccount]);

  const retry = useCallback(async (choice) => {
    if (busyRef.current) return;
    busyRef.current = true;
    setAuth((previous) => ({ ...previous, busy: true, error: "" }));
    try {
      const user = await getCloudUser();
      if (!user) { updateAccount({ status: "expired", error: "Your session expired. Sign in again." }); return; }
      if (user.id !== ownerRef.current) { await loadProfile(user); return; }
      if (choice === "device") {
        const remote = await loadCloudState(user.id);
        remoteRef.current = { revision: remote.revision, updatedAt: remote.updatedAt };
        cloudReadyRef.current = true;
        lastSyncedRef.current = null;
        await flush();
      } else await loadProfile(user, choice === "cloud");
    } catch (error) {
      updateAccount({ status: "error", error: error.message });
    } finally {
      busyRef.current = false;
      setAuth((previous) => ({ ...previous, busy: false }));
    }
  }, [flush, loadProfile, updateAccount]);

  const importGuest = useCallback(() => {
    if (!accountRef.current.empty || !cloudReadyRef.current) return;
    const saved = loadSavedState();
    if (saved) {
      setAppState(hydrate(saved));
      updateAccount({ empty: false });
    }
  }, [hydrate, setAppState, updateAccount]);

  useEffect(() => {
    function changed(event) {
      if (event.key !== STORAGE_KEY + ":last-account") return;
      pause();
      updateAccount({ status: "expired", error: "The account changed in another tab. Checking the current session." });
      if (!event.newValue) restoreGuest();
      else retry().catch(() => {});
    }
    window.addEventListener("storage", changed);
    return () => window.removeEventListener("storage", changed);
  }, [pause, restoreGuest, retry, updateAccount]);

  return {
    account, auth, submit, signOut, retry, importGuest,
    blocked: account.status === "loading" || Boolean(account.user && !account.hasProfile),
    open: () => setAuth((previous) => ({ ...previous, open: true, mode: account.user ? "account" : "login", error: "", notice: "" })),
    close: () => { if (!busyRef.current) setAuth((previous) => ({ ...previous, open: false })); },
    changeMode: (mode) => { if (!busyRef.current) setAuth((previous) => ({ ...previous, mode, error: "", notice: "" })); },
  };
}
