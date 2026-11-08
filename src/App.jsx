import { AnimatePresence, motion } from "framer-motion";
import { BookOpen, BrainCircuit, CheckCircle2, Moon, Plus, Settings, Star, Sun, X } from "lucide-react";
import { useCallback, useEffect, useLayoutEffect, useMemo, useState } from "react";
import CategoryFilter from "./components/CategoryFilter.jsx";
import ContentModal from "./components/ContentModal.jsx";
import Controls from "./components/Controls.jsx";
import FavoritesPage from "./components/FavoritesPage.jsx";
import Flashcard from "./components/Flashcard.jsx";
import { buildTypingComparison, getTypingContent } from "./utils/typingPractice.js";
import useDialogFocus from "./utils/useDialogFocus.js";
import ImportWordsModal from "./components/ImportWordsModal.jsx";
import ProgressBar from "./components/ProgressBar.jsx";
import ReviewButtons from "./components/ReviewButtons.jsx";
import SettingsPanel from "./components/SettingsPanel.jsx";
import SideActions from "./components/SideActions.jsx";
import StatsPanel from "./components/StatsPanel.jsx";
import flashcards from "./data/initialDeck.js";
import { createBundledCards, mergeBundledCards } from "./data/bundledDecks.js";
import { removeCardsByIds, resetProgressForCards } from "./utils/contentManager.js";
import useCloudAccount from "./utils/useCloudAccount.js";
import { applyVocabularyImport, ensureTypedWordCards } from "./utils/excelImporter.js";
import {
  DEFAULT_DESIRED_RETENTION,
  RATING,
  STATE,
  applyReview,
  calculateRetrievability,
  getCardDisplayState,
  initializeDeck,
  isMastered,
  formatInterval,
  MS_PER_DAY,
} from "./utils/fsrsScheduler.js";
import { isRecallReady } from "./utils/recallProgress.js";
import { clearSavedState, loadSavedState } from "./utils/localStorage.js";
import {
  ALL_CATEGORIES,
  STUDY_MODE,
  buildQueue,
  countDueCards,
  getDeckScopeTree,
  getScopedCards,
  getStudyUnitProgress,
  insertReviewedCard,
  makeCategoryScope,
  makeDeckScope,
  normalizeScopeValue,
  parseDeckScope,
  reconcileQueue,
  shuffleQueue,
  skipCurrent,
} from "./utils/queueManager.js";

const DEFAULT_SETTINGS = {
  desiredRetention: DEFAULT_DESIRED_RETENTION,
  includeNewCards: true,
  newCardsPerSession: 20,
  sessionMasteryGoal: 20,
  studyMode: STUDY_MODE.NORMAL,
  darkMode: false,
  sentenceFirstSide: "german",
};

function createSession(now) {
  return {
    answeredCount: 0,
    currentStreak: 0,
    masteredCardIds: [],
    startedAt: now.toISOString(),
  };
}

function queueSettings(state, settings = state.settings) {
  return { ...settings, reviewSequence: state.reviewSequence ?? 0 };
}

function createBaseCards(now) {
  const starterCards = initializeDeck(flashcards, now).map((card) => ({ ...card, imported: false, preloaded: false, favorite: false }));
  return [...starterCards, ...createBundledCards(now)];
}

function createInitialState(now = new Date()) {
  const cards = createBaseCards(now);
  const selectedCategory = ALL_CATEGORIES;
  const settings = { ...DEFAULT_SETTINGS };

  return {
    version: 3,
    reviewSequence: 0,
    cards,
    reviewLogs: [],
    queue: buildQueue(cards, selectedCategory, now, settings),
    selectedCategory,
    settings,
    session: createSession(now),
    lastAnswered: null,
    undoStack: [],
    deletedCardIds: [],
  };
}

function hydratePersistedState(saved, now = new Date()) {
  const savedCards = Array.isArray(saved.cards) ? saved.cards : [];
  const baseCards = createBaseCards(now);
  const deletedCardIds = Array.isArray(saved.deletedCardIds) ? saved.deletedCardIds : [];
  const cards = mergeBundledCards(baseCards, savedCards, deletedCardIds, now);
  const settings = { ...DEFAULT_SETTINGS, ...(saved.settings || {}) };
  const reviewSequence = Math.max(saved.reviewSequence || 0, saved.reviewLogs?.length || 0,
    ...cards.map((card) => card.recallProgress?.lastCountedSequence || 0));
  const selectedCategory = normalizeScopeValue(cards, saved.selectedCategory);
  const queue = reconcileQueue(saved.queue || [], cards, selectedCategory, now, { ...settings, reviewSequence });
  const cardIds = new Set(cards.map((card) => card.id));

  return {
    version: 3,
    reviewSequence,
    cards,
    reviewLogs: Array.isArray(saved.reviewLogs) ? saved.reviewLogs.filter((log) => cardIds.has(log.cardId)) : [],
    queue,
    selectedCategory,
    settings,
    session: hydrateSession(saved.session, cards, now),
    lastAnswered: saved.lastAnswered || null,
    undoStack: [],
    deletedCardIds,
  };
}

function hydrateState() {
  const now = new Date();
  const saved = loadSavedState();
  if (!saved) return createInitialState(now);
  return hydratePersistedState(saved, now);
}

function makeSnapshot(state) {
  return JSON.parse(
    JSON.stringify({
      version: state.version,
      reviewSequence: state.reviewSequence ?? 0,
      cards: state.cards,
      reviewLogs: state.reviewLogs,
      queue: state.queue,
      selectedCategory: state.selectedCategory,
      settings: state.settings,
      session: state.session,
      lastAnswered: state.lastAnswered,
      undoStack: [],
      deletedCardIds: state.deletedCardIds || [],
    }),
  );
}

function sameLocalDay(a, b) {
  const first = new Date(a);
  const second = new Date(b);
  return (
    first.getFullYear() === second.getFullYear() &&
    first.getMonth() === second.getMonth() &&
    first.getDate() === second.getDate()
  );
}

function average(values) {
  const valid = values.filter((value) => typeof value === "number" && !Number.isNaN(value));
  if (!valid.length) return null;
  return valid.reduce((sum, value) => sum + value, 0) / valid.length;
}

function computeStats(state, now) {
  const scopedCards = getScopedCards(state.cards, state.selectedCategory, state.settings);
  const scopedIds = new Set(scopedCards.map((card) => card.id));
  const scopedLogs = state.reviewLogs.filter((log) => scopedIds.has(log.cardId));
  const correct = scopedCards.reduce((sum, card) => sum + (card.totalCorrect || 0), 0);
  const wrong = scopedCards.reduce((sum, card) => sum + (card.totalWrong || 0), 0);
  const totalAttempts = correct + wrong;
  const mastery = getStudyUnitProgress(state.cards, state.selectedCategory);
  const masteredCards = mastery.mastered;
  const reviewsToday = scopedLogs.filter((log) => sameLocalDay(log.reviewedAt, now)).length;
  const retrievabilities = scopedCards.map((card) => calculateRetrievability(card, now));

  return {
    totalReviews: scopedLogs.length,
    totalCorrect: correct,
    totalWrong: wrong,
    accuracy: totalAttempts ? Math.round((correct / totalAttempts) * 100) : 100,
    masteredCards,
    masteryPercentage: mastery.percent,
    dueCards: countDueCards(state.cards, state.selectedCategory, now, state.settings),
    newCards: scopedCards.filter((card) => card.state === STATE.NEW).length,
    learningCards: scopedCards.filter((card) => card.state === STATE.LEARNING).length,
    reviewCards: scopedCards.filter((card) => card.state === STATE.REVIEW).length,
    relearningCards: scopedCards.filter((card) => card.state === STATE.RELEARNING).length,
    averageDifficulty: average(scopedCards.map((card) => card.difficulty)),
    averageStability: average(scopedCards.map((card) => card.stability)),
    averageRetrievability: average(retrievabilities),
    lapses: scopedCards.reduce((sum, card) => sum + (card.lapseCount || 0), 0),
    reviewsToday,
    currentStreak: state.session.currentStreak,
    sessionMastered: Array.isArray(state.session.masteredCardIds) ? state.session.masteredCardIds.length : 0,
    sessionGoal: state.settings.sessionMasteryGoal ?? 20,
  };
}

function shouldIgnoreKeyboard(event) {
  const target = event.target;
  const tagName = target?.tagName?.toLowerCase();
  return target?.isContentEditable || ["input", "textarea", "select"].includes(tagName);
}

function hydrateSession(savedSession, cards, now) {
  const validMasteredIds = new Set(cards
    .filter((card) => card.imported && isMastered(card))
    .map((card) => card.id));
  const savedMasteredIds = Array.isArray(savedSession?.masteredCardIds) ? savedSession.masteredCardIds : [];

  return {
    ...createSession(now),
    ...(savedSession || {}),
    masteredCardIds: savedMasteredIds.filter((id) => validMasteredIds.has(id)),
  };
}

function cardsRepairChanged(previousCards, repairedCards) {
  if (previousCards.length !== repairedCards.length) return true;
  return previousCards.some((card, index) => {
    const repaired = repairedCards[index];
    return (
      card.id !== repaired.id ||
      card.typedCardId !== repaired.typedCardId ||
      card.typedUnlocked !== repaired.typedUnlocked ||
      card.typedMastered !== repaired.typedMastered ||
      card.sourceCardId !== repaired.sourceCardId
    );
  });
}

function EmptyQueue({ masteredCount, sessionGoal, sessionComplete, onNextDeck, pendingReview, now }) {
  return (
    <motion.section
      className="empty-queue"
      initial={{ opacity: 0, y: 16 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, y: -16 }}
    >
      <CheckCircle2 size={40} aria-hidden="true" />
      <h2>{sessionComplete ? "Session goal reached" : pendingReview ? "Spaced review pending" : "No cards available"}</h2>
      <p>
        {sessionComplete
          ? masteredCount + " of " + sessionGoal + " cards mastered in this session."
          : pendingReview ? "Next review in " + formatInterval(Math.max(0, (new Date(pendingReview).getTime() - now.getTime()) / MS_PER_DAY)) + "."
          : "Try another category or card mode."}
      </p>
      <button type="button" onClick={onNextDeck}>Next deck!</button>
    </motion.section>
  );
}

function StudyModeToggle({ value, onChange }) {
  const modes = [
    { value: STUDY_MODE.NORMAL, label: "Normal" },
    { value: STUDY_MODE.ORAL, label: "Oral" },
    { value: STUDY_MODE.TYPED, label: "Typed" },
  ];

  return (
    <section className="study-mode-panel" aria-label="Card type mode">
      {modes.map((mode) => (
        <button
          key={mode.value}
          type="button"
          className={value === mode.value ? "active" : ""}
          aria-pressed={value === mode.value}
          onClick={() => onChange(mode.value)}
        >
          {mode.label}
        </button>
      ))}
    </section>
  );
}

function SettingsModal({
  open,
  settings,
  scopeTree,
  selectedCategory,
  favoriteCount,
  onClose,
  onChange,
  onCategoryChange,
  onContentOpen,
  onFavoritesOpen,
}) {
  return (
    <AnimatePresence>
      {open && (
        <motion.div className="modal-backdrop" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
          <motion.section
            className="reset-modal settings-modal"
            role="dialog"
            aria-modal="true"
            aria-label="Settings"
            initial={{ opacity: 0, y: 22, scale: 0.97 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 16, scale: 0.98 }}
            transition={{ duration: 0.2 }}
          >
            <button className="modal-close" type="button" onClick={onClose} title="Close">
              <X size={18} aria-hidden="true" />
            </button>
            <div className="modal-title-block">
              <span>Preferences</span>
              <h2>Settings</h2>
              <p>Adjust the study session, open the library, or jump to favorites.</p>
            </div>
            <CategoryFilter
              scopeTree={scopeTree}
              selectedCategory={selectedCategory}
              onChange={(category) => {
                onCategoryChange(category);
                onClose();
              }}
            />
            <SettingsPanel settings={settings} onChange={onChange} defaultExpanded title="Study settings" />
            <div className="settings-modal-actions">
              <button type="button" onClick={onContentOpen}>
                <BookOpen size={17} aria-hidden="true" />
                <span>Content</span>
              </button>
              <button type="button" onClick={onFavoritesOpen}>
                <Star size={17} aria-hidden="true" />
                <span>Favorites</span>
                <strong>{favoriteCount}</strong>
              </button>
            </div>
          </motion.section>
        </motion.div>
      )}
    </AnimatePresence>
  );
}

function AuthModal({ open, mode, busy, error, notice, initialEmail, account, onClose, onSubmit, onModeChange, onSignOut, onRetry, onImportGuest }) {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirmation, setConfirmation] = useState("");
  const [formError, setFormError] = useState("");
  const isSignup = mode === "signup";
  const isAccount = mode === "account";
  const isForgot = mode === "forgot";
  const newPassword = isSignup || mode === "reset" || mode === "invite";
  const title = { signup: "Create account", login: "Log in", forgot: "Reset password", reset: "Set new password", invite: "Accept invitation", account: "Account" }[mode];

  useEffect(() => { if (initialEmail) setEmail(initialEmail); }, [initialEmail]);

  useEffect(() => {
    setPassword("");
    setConfirmation("");
    setFormError("");
  }, [open, mode]);

  return (
    <AnimatePresence>
      {open && (
        <motion.div className="modal-backdrop" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
          <motion.section
            className="reset-modal auth-modal"
            role="dialog"
            aria-modal="true"
            aria-label={title}
            initial={{ opacity: 0, y: 22, scale: 0.97 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 16, scale: 0.98 }}
            transition={{ duration: 0.2 }}
          >
            <button className="modal-close" type="button" onClick={onClose} title="Close" disabled={busy}>
              <X size={18} aria-hidden="true" />
            </button>
            <div className="modal-title-block">
              <span>Cloud save</span>
              <h2>{title}</h2>
              {isAccount && <p className="account-email">{account.user?.email}</p>}
            </div>
            {notice && <p className="auth-notice" role="status">{notice}</p>}
            {(formError || error) && <p className="auth-error" role="alert">{formError || error}</p>}
            {isAccount ? (
              <div className="account-actions">
                <p className="account-sync-status">{{ synced: "Progress synced", saving: "Saving progress...", loading: "Loading progress...", error: "Sync paused", expired: "Sign in again to sync", conflict: "Choose the progress to keep" }[account.status]}</p>
                {account.status === "conflict" ? <>
                  <button type="button" disabled={busy} onClick={() => onRetry("cloud")}>Load cloud progress</button>
                  <button type="button" disabled={busy} onClick={() => onRetry("device")}>Use this device's progress</button>
                </> : ["error", "expired"].includes(account.status) && <>
                  <button type="button" disabled={busy} onClick={() => onRetry()}>Retry sync</button>
                  <button type="button" disabled={busy} onClick={() => onModeChange("login")}>Sign in again</button>
                </>}
                {account.empty && account.status === "synced" && <button type="button" disabled={busy} onClick={onImportGuest}>Import guest progress</button>}
                <button type="button" disabled={busy || account.status === "loading"} onClick={onSignOut}>{busy ? "Please wait..." : "Sign out"}</button>
              </div>
            ) : <><form
              className="auth-form"
              onSubmit={(event) => {
                event.preventDefault();
                if (newPassword && password !== confirmation) { setFormError("The passwords do not match."); return; }
                setFormError("");
                onSubmit({ email, password, mode });
              }}
            >
              {["login", "signup", "forgot"].includes(mode) && <label>
                <span>Email</span>
                <input
                  type="email"
                  value={email}
                  onChange={(event) => setEmail(event.target.value)}
                  autoComplete="email"
                  disabled={busy}
                  required
                />
              </label>}
              {!isForgot && <label>
                <span>{mode === "reset" || mode === "invite" ? "New password" : "Password"}</span>
                <input
                  type="password"
                  value={password}
                  onChange={(event) => setPassword(event.target.value)}
                  autoComplete={newPassword ? "new-password" : "current-password"}
                  minLength={newPassword ? 8 : 1}
                  disabled={busy}
                  required
                />
              </label>}
              {newPassword && <label>
                <span>Confirm password</span>
                <input type="password" value={confirmation} onChange={(event) => setConfirmation(event.target.value)} autoComplete="new-password" minLength={8} disabled={busy} required />
              </label>}
              <button type="submit" disabled={busy}>{busy ? "Please wait..." : isForgot ? "Send reset link" : title}</button>
            </form>
            {mode === "login" && <button type="button" className="auth-mode-toggle" disabled={busy} onClick={() => onModeChange("forgot")}>Forgot password?</button>}
            <button
              type="button"
              className="auth-mode-toggle"
              disabled={busy}
              onClick={() => onModeChange(mode === "login" ? "signup" : "login")}
            >
              {mode === "login" ? "Need an account? Create one" : "Back to log in"}
            </button></>}
          </motion.section>
        </motion.div>
      )}
    </AnimatePresence>
  );
}

export default function App() {
  const [appState, setAppState] = useState(hydrateState);
  const [isFlipped, setIsFlipped] = useState(false);
  const [exampleExpanded, setExampleExpanded] = useState(false);
  const [feedback, setFeedback] = useState(null);
  const [resetOpen, setResetOpen] = useState(false);
  const [importOpen, setImportOpen] = useState(false);
  const [contentOpen, setContentOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [viewMode, setViewMode] = useState("study");
  const [typedAnswer, setTypedAnswer] = useState("");
  const [typedResult, setTypedResult] = useState(null);
  const cloud = useCloudAccount({ appState, setAppState, hydrate: hydratePersistedState, initialState: createInitialState, snapshot: makeSnapshot });
  const cloudUser = cloud.account.user;
  const cloudStatus = cloud.account.status;
  const authOpen = cloud.auth.open;
  const authBusy = cloud.auth.busy;
  const [clock, setClock] = useState(Date.now());

  useDialogFocus(
    authOpen ? ".auth-modal" : settingsOpen ? ".settings-modal" : contentOpen ? ".library-modal" : importOpen ? ".import-modal" : resetOpen ? ".reset-choice-modal" : null,
    () => {
      if (authOpen && !authBusy) cloud.close();
      else if (settingsOpen) setSettingsOpen(false);
      else if (contentOpen) setContentOpen(false);
      else if (importOpen) setImportOpen(false);
      else if (resetOpen) setResetOpen(false);
    },
  );

  const now = useMemo(() => new Date(), [appState, clock]);
  const scopeTree = useMemo(() => getDeckScopeTree(appState.cards), [appState.cards]);
  const favoriteCount = scopeTree.favorites.progress.total;
  const sessionGoal = appState.settings.sessionMasteryGoal ?? 20;
  const sessionMasteredCount = Array.isArray(appState.session.masteredCardIds) ? appState.session.masteredCardIds.length : 0;
  const sessionComplete = sessionMasteredCount >= sessionGoal;
  const currentRawCard = sessionComplete || cloud.blocked ? null : appState.cards.find((card) => card.id === appState.queue[0]);
  const currentCard = useMemo(() => currentRawCard ? getCardDisplayState({
    ...currentRawCard,
    vocabularySource: currentRawCard.cardType === "typing" && currentRawCard.sourceCardId
      ? appState.cards.find((card) => card.id === currentRawCard.sourceCardId) : undefined,
    studyDirection: currentRawCard.wordType === "Sentence" && currentRawCard.reviewCount === 0 && !currentRawCard.cardType
      ? appState.settings.sentenceFirstSide === "english" ? "reverse" : "forward"
      : currentRawCard.studyDirection,
  }, now) : null, [currentRawCard, appState.cards, appState.settings.sentenceFirstSide, now]);
  const isTypingCard = currentCard?.cardType === "typing";
  const stats = useMemo(() => computeStats(appState, now), [appState, now]);
  const pendingReview = useMemo(() => {
    if (currentRawCard || sessionComplete) return null;
    return getScopedCards(appState.cards, appState.selectedCategory, appState.settings)
      .filter((card) => !isMastered(card) && !isRecallReady(card, appState.reviewSequence, now))
      .map((card) => card.recallProgress?.nextReviewAt).filter(Boolean).sort()[0] || null;
  }, [appState, currentRawCard, now, sessionComplete]);

  useEffect(() => {
    if (!pendingReview) return undefined;
    const timer = window.setInterval(() => {
      const reviewTime = new Date();
      setClock(reviewTime.getTime());
      setAppState((previous) => {
        if (previous.queue.length) return previous;
        const queue = buildQueue(previous.cards, previous.selectedCategory, reviewTime, queueSettings(previous));
        return queue.length ? { ...previous, queue } : previous;
      });
    }, 1000);
    return () => window.clearInterval(timer);
  }, [pendingReview]);
  const cloudStatusLabel = cloudUser ? ({ saving: "Saving...", loading: "Loading...", error: "Sync paused", expired: "Sign in again", conflict: "Sync conflict" }[cloudStatus] || "Synced") : "Sign in";

  useEffect(() => {
    const theme = appState.settings.darkMode ? "dark" : "light";
    document.documentElement.dataset.theme = theme;
    document.documentElement.style.colorScheme = theme;
  }, [appState.settings.darkMode]);

  useEffect(() => {
    const repairTime = new Date();
    setAppState((previous) => {
      const cards = ensureTypedWordCards(previous.cards, repairTime);
      if (!cardsRepairChanged(previous.cards, cards)) return previous;
      const validIds = new Set(cards.map((card) => card.id));
      return {
        ...previous,
        cards,
        reviewLogs: previous.reviewLogs.filter((log) => validIds.has(log.cardId)),
        queue: reconcileQueue(previous.queue.filter((id) => validIds.has(id)), cards, previous.selectedCategory, repairTime, queueSettings(previous)),
        session: hydrateSession(previous.session, cards, repairTime),
      };
    });
  }, []);

  const clearFeedbackSoon = useCallback(() => {
    window.setTimeout(() => setFeedback(null), 420);
  }, []);

  useLayoutEffect(() => {
    setTypedAnswer("");
    setTypedResult(null);
    setIsFlipped(false);
    setExampleExpanded(false);
  }, [currentCard?.id, currentCard?.studyDirection, currentCard?.typingDirection, cloudUser?.id, appState.settings.studyMode]);

  useLayoutEffect(() => {
    setViewMode("study");
    setContentOpen(false);
    setImportOpen(false);
    setSettingsOpen(false);
    setResetOpen(false);
  }, [cloudUser?.id]);

  const handleFlip = useCallback(() => {
    if (!currentCard || currentCard.cardType === "typing") return;
    const englishSide = (currentCard.studyDirection === "reverse") !== isFlipped;
    const example = currentCard.germanWord && (englishSide ? currentCard.exampleEnglish : currentCard.exampleGerman);
    if (example && !exampleExpanded) {
      setExampleExpanded(true);
      return;
    }
    setIsFlipped((value) => !value);
  }, [currentCard, exampleExpanded, isFlipped]);

  const handleCheckTyping = useCallback(() => {
    if (!currentCard || currentCard.cardType !== "typing") return;
    setTypedResult(buildTypingComparison(typedAnswer, getTypingContent(currentCard).expectedAnswer));
  }, [currentCard, typedAnswer]);

  const handleSwitchDirection = useCallback(() => {
    if (!currentCard) return;
    if (currentCard.cardType === "typing") {
      const typingDirection = currentCard.typingDirection === "english" ? "german" : "english";
      setAppState((previous) => ({
        ...previous,
        cards: previous.cards.map((card) => card.id === currentCard.id ? { ...card, typingDirection } : card),
      }));
      return;
    }
    if (currentCard.cardType) return;
    const direction = currentCard.studyDirection === "reverse" ? "forward" : "reverse";
    setAppState((previous) => ({
      ...previous,
      settings: currentCard.wordType === "Sentence"
        ? { ...previous.settings, sentenceFirstSide: direction === "reverse" ? "english" : "german" }
        : previous.settings,
      cards: previous.cards.map((card) => card.id === currentCard.id ? { ...card, studyDirection: direction } : card),
    }));
    setIsFlipped(false);
  }, [currentCard]);

  const handleGrade = useCallback(
    (rating) => {
      if (isTypingCard ? !typedResult : !isFlipped) return;
      const reviewTime = new Date();

      setAppState((previous) => {
        const currentId = previous.queue[0];
        const card = previous.cards.find((item) => item.id === currentId);
        if (!card) return previous;

        const snapshot = makeSnapshot(previous);
        const reviewSequence = (previous.reviewSequence ?? 0) + 1;
        const result = applyReview(card, rating, {
          now: reviewTime,
          desiredRetention: previous.settings.desiredRetention,
          studyDirection: currentCard?.studyDirection || "forward",
          typedCorrect: typedResult?.correct,
          typingDirection: isTypingCard ? currentCard?.typingDirection || "german" : undefined,
          reviewSequence,
        });
        const easySentenceSourceId = result.log.rating === RATING.EASY
          ? (result.card.typingKind === "word" ? result.card.sourceCardId : result.card.id)
          : null;
        const reviewedCards = previous.cards.map((item) => {
          if (item.id === card.id) return result.card;
          if (result.card.typedUnlocked && result.card.typedCardId && item.id === result.card.typedCardId) {
            return {
              ...item,
              typedUnlocked: true,
              dueDate: reviewTime.toISOString(),
              updatedAt: reviewTime.toISOString(),
            };
          }
          if (easySentenceSourceId && item.cardType === "typing" && item.typingKind === "sentence" && item.sourceCardId === easySentenceSourceId) {
            return {
              ...item,
              typedUnlocked: true,
              dueDate: reviewTime.toISOString(),
              updatedAt: reviewTime.toISOString(),
            };
          }
          return item;
        });
        const cards = ensureTypedWordCards(reviewedCards, reviewTime);
        const reviewedCard = cards.find((item) => item.id === result.card.id) || result.card;
        const queueWithoutCurrent = previous.queue.filter((id, index) => index !== 0 && id !== card.id);
        const reviewSettings = { ...previous.settings, reviewSequence };
        const reconciledQueue = reconcileQueue(queueWithoutCurrent, cards, previous.selectedCategory, reviewTime, reviewSettings);
        const reviewedIsNewlyMastered = !isMastered(card) && isMastered(reviewedCard) && reviewedCard.imported;
        const masteredCardIds = Array.isArray(previous.session.masteredCardIds)
          ? previous.session.masteredCardIds.filter((id) => isMastered(cards.find((item) => item.id === id) || {}))
          : [];
        const nextMasteredCardIds = reviewedIsNewlyMastered && !masteredCardIds.includes(result.card.id)
          ? [...masteredCardIds, result.card.id]
          : masteredCardIds;
        const nextSession = {
          ...previous.session,
          answeredCount: previous.session.answeredCount + 1,
          currentStreak: result.success ? previous.session.currentStreak + 1 : 0,
          masteredCardIds: nextMasteredCardIds,
        };
        const reachedSessionGoal = nextMasteredCardIds.length >= (previous.settings.sessionMasteryGoal ?? 20);
        const queue = reachedSessionGoal ? [] : insertReviewedCard(
          reconciledQueue,
          reviewedCard,
          result.log.rating,
          cards,
          previous.selectedCategory,
          reviewTime,
          reviewSettings,
        );

        return {
          ...previous,
          reviewSequence,
          cards,
          reviewLogs: [...previous.reviewLogs, result.log],
          queue,
          session: nextSession,
          lastAnswered: {
            cardId: card.id,
            question: card.question,
            rating: result.log.rating,
            log: result.log,
            card: reviewedCard,
          },
          undoStack: [...previous.undoStack, snapshot].slice(-3),
        };
      });

      setIsFlipped(false);
      setExampleExpanded(false);
      setTypedAnswer("");
      setTypedResult(null);
      setFeedback(rating === RATING.AGAIN ? "fail" : "success");
      clearFeedbackSoon();
    },
    [clearFeedbackSoon, currentCard, isFlipped, isTypingCard, typedResult],
  );

  const handleUndo = useCallback(() => {
    setAppState((previous) => {
      const snapshot = previous.undoStack.at(-1);
      if (!snapshot) return previous;
      return { ...snapshot, undoStack: previous.undoStack.slice(0, -1) };
    });
    setIsFlipped(false);
    setFeedback("undo");
    setExampleExpanded(false);
    setTypedAnswer("");
    setTypedResult(null);
    clearFeedbackSoon();
  }, [clearFeedbackSoon]);

  const handleSkip = useCallback(() => {
    setAppState((previous) => ({
      ...previous,
      queue: skipCurrent(previous.queue),
    }));
    setIsFlipped(false);
    setExampleExpanded(false);
    setTypedAnswer("");
    setTypedResult(null);
  }, []);

  const handleShuffle = useCallback(() => {
    setAppState((previous) => ({
      ...previous,
      queue: shuffleQueue(previous.queue),
    }));
    setIsFlipped(false);
    setExampleExpanded(false);
    setTypedAnswer("");
    setTypedResult(null);
  }, []);

  const handleCategoryChange = useCallback((category) => {
    const updateTime = new Date();
    setViewMode("study");
    setAppState((previous) => ({
      ...previous,
      selectedCategory: category,
      queue: buildQueue(previous.cards, category, updateTime, queueSettings(previous)),
      session: createSession(updateTime),
    }));
    setIsFlipped(false);
    setTypedAnswer("");
    setTypedResult(null);
  }, []);

  const handleNextDeck = useCallback(() => {
    const updateTime = new Date();
    setViewMode("study");
    setAppState((previous) => {
      const candidateCategories = getDeckScopeTree(previous.cards)
        .decks.flatMap((deck) => [deck.value, ...deck.categories.map((category) => category.value)]);
      const startIndex = candidateCategories.indexOf(previous.selectedCategory);
      const orderedCategories = startIndex >= 0
        ? [...candidateCategories.slice(startIndex + 1), ...candidateCategories.slice(0, startIndex + 1)]
        : candidateCategories;
      const nextCategory = orderedCategories.find((category) => (
        category !== previous.selectedCategory &&
        buildQueue(previous.cards, category, updateTime, queueSettings(previous)).length > 0
      )) || ALL_CATEGORIES;
      return {
        ...previous,
        selectedCategory: nextCategory,
        queue: buildQueue(previous.cards, nextCategory, updateTime, queueSettings(previous)),
        session: createSession(updateTime),
      };
    });
  }, []);

  const handleStudyModeChange = useCallback((studyMode) => {
    const updateTime = new Date();
    setViewMode("study");
    setAppState((previous) => {
      const settings = { ...previous.settings, studyMode };
      return {
        ...previous,
        settings,
        queue: buildQueue(previous.cards, previous.selectedCategory, updateTime, queueSettings(previous, settings)),
      };
    });
    setIsFlipped(false);
    setTypedAnswer("");
    setTypedResult(null);
  }, []);

  const handleSettingsChange = useCallback((partialSettings) => {
    const updateTime = new Date();
    setAppState((previous) => {
      const settings = {
        ...previous.settings,
        ...partialSettings,
        desiredRetention: Math.min(0.97, Math.max(0.75, partialSettings.desiredRetention ?? previous.settings.desiredRetention)),
        newCardsPerSession: Math.min(
          100,
          Math.max(1, Math.round(partialSettings.newCardsPerSession ?? previous.settings.newCardsPerSession)),
        ),
        sessionMasteryGoal: Math.min(
          100,
          Math.max(1, Math.round(partialSettings.sessionMasteryGoal ?? previous.settings.sessionMasteryGoal ?? 20)),
        ),
      };
      return {
        ...previous,
        settings,
        queue: reconcileQueue(previous.queue, previous.cards, previous.selectedCategory, updateTime, queueSettings(previous, settings)),
      };
    });
  }, []);

  const handleThemeToggle = useCallback(() => {
    setAppState((previous) => ({
      ...previous,
      settings: {
        ...previous.settings,
        darkMode: !previous.settings.darkMode,
      },
    }));
  }, []);

  const handleOpenImport = useCallback(() => {
    setSettingsOpen(false);
    setImportOpen(true);
  }, []);

  const handleOpenContent = useCallback(() => {
    setSettingsOpen(false);
    setContentOpen(true);
  }, []);

  const handleOpenFavorites = useCallback(() => {
    setSettingsOpen(false);
    setViewMode("favorites");
  }, []);

  const handleImport = useCallback((preview, duplicateAction) => {
    const importTime = new Date();
    const immediateResult = applyVocabularyImport(appState.cards, preview, duplicateAction);
    setAppState((previous) => {
      const importResult = previous.cards === appState.cards
        ? immediateResult
        : applyVocabularyImport(previous.cards, preview, duplicateAction);
      if (importResult.cancelled) return previous;
      const cards = ensureTypedWordCards(importResult.cards, importTime);
      const validIds = new Set(cards.map((card) => card.id));
      return {
        ...previous,
        cards,
        reviewLogs: previous.reviewLogs.filter((log) => validIds.has(log.cardId)),
        queue: reconcileQueue(previous.queue, cards, previous.selectedCategory, importTime, queueSettings(previous)),
      };
    });
    setFeedback("success");
    clearFeedbackSoon();
    return immediateResult;
  }, [appState.cards, clearFeedbackSoon]);

  const handleToggleFavorite = useCallback((cardId) => {
    const updateTime = new Date();
    setAppState((previous) => {
      const cards = previous.cards.map((card) => (
        card.id === cardId ? { ...card, favorite: !card.favorite, updatedAt: updateTime.toISOString() } : card
      ));
      return {
        ...previous,
        cards,
        queue: reconcileQueue(previous.queue, cards, previous.selectedCategory, updateTime, queueSettings(previous)),
      };
    });
  }, []);

  const handleRenameDeck = useCallback((oldDeckName, nextDeckName) => {
    const updateTime = new Date();
    const cleanName = nextDeckName.trim();
    if (!oldDeckName || !cleanName || oldDeckName === cleanName) return;

    setAppState((previous) => {
      const cards = previous.cards.map((card) => (
        card.imported && (card.deckName || "Imported Deck") === oldDeckName
          ? { ...card, deckName: cleanName, updatedAt: updateTime.toISOString() }
          : card
      ));
      const scope = parseDeckScope(previous.selectedCategory);
      let selectedCategory = previous.selectedCategory;
      if (scope.type === "deck" && scope.deckName === oldDeckName) {
        selectedCategory = makeDeckScope(cleanName);
      } else if (scope.type === "category" && scope.deckName === oldDeckName) {
        selectedCategory = makeCategoryScope(cleanName, scope.category);
      } else {
        selectedCategory = normalizeScopeValue(cards, selectedCategory);
      }

      return {
        ...previous,
        cards,
        queue: reconcileQueue(previous.queue, cards, selectedCategory, updateTime, queueSettings(previous)),
        selectedCategory,
      };
    });
    setFeedback("success");
    clearFeedbackSoon();
  }, [clearFeedbackSoon]);

  const handleDeleteContentCards = useCallback((cardIds) => {
    const deleteTime = new Date();
    setAppState((previous) => {
      const cards = removeCardsByIds(previous.cards, cardIds);
      const validIds = new Set(cards.map((card) => card.id));
      const selectedCategory = normalizeScopeValue(cards, previous.selectedCategory);
      return {
        ...previous,
        cards,
        deletedCardIds: [...new Set([...(previous.deletedCardIds || []), ...previous.cards.filter((card) => !validIds.has(card.id)).map((card) => card.id)])],
        reviewLogs: previous.reviewLogs.filter((log) => validIds.has(log.cardId)),
        queue: reconcileQueue(previous.queue.filter((id) => validIds.has(id)), cards, selectedCategory, deleteTime, queueSettings(previous)),
        selectedCategory,
        lastAnswered: previous.lastAnswered && validIds.has(previous.lastAnswered.cardId) ? previous.lastAnswered : null,
        undoStack: [],
      };
    });
    setIsFlipped(false);
    setTypedAnswer("");
    setTypedResult(null);
    setFeedback("undo");
    clearFeedbackSoon();
  }, [clearFeedbackSoon]);

  const handleResetProgressOnly = useCallback(() => {
    const resetTime = new Date();
    setAppState((previous) => {
      const cards = resetProgressForCards(previous.cards, resetTime);
      const selectedCategory = normalizeScopeValue(cards, previous.selectedCategory);
      return {
        ...previous,
        cards,
        reviewLogs: [],
        queue: buildQueue(cards, selectedCategory, resetTime, previous.settings),
        selectedCategory,
        session: createSession(resetTime),
        lastAnswered: null,
        undoStack: [],
      };
    });
    setIsFlipped(false);
    setResetOpen(false);
    setFeedback("undo");
    clearFeedbackSoon();
  }, [clearFeedbackSoon]);

  const handleDeleteImportedAndReset = useCallback(() => {
    if (!cloudUser) clearSavedState();
    const nextState = createInitialState(new Date());
    setAppState({
      ...nextState,
      cards: nextState.cards.filter((card) => !card.imported || card.preloaded),
    });
    setIsFlipped(false);
    setResetOpen(false);
    setFeedback("undo");
    clearFeedbackSoon();
  }, [clearFeedbackSoon, cloudUser]);

  useEffect(() => {
    function onKeyDown(event) {
      if (cloud.blocked || event.defaultPrevented || event.repeat || viewMode !== "study" || authOpen || importOpen || contentOpen || resetOpen || settingsOpen || shouldIgnoreKeyboard(event)) return;
      const key = event.key.toLowerCase();

      if (event.code === "Space" || key === " ") {
        if (event.target?.closest?.("button, summary, a")) return;
        event.preventDefault();
        handleFlip();
      }
      if (["1", "2", "3", "4"].includes(key)) {
        handleGrade(Number(key));
      }
      if (key === "u") {
        handleUndo();
      }
      if (key === "s") {
        handleSkip();
      }
    }

    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [authOpen, cloud.blocked, contentOpen, handleFlip, handleGrade, handleSkip, handleUndo, importOpen, resetOpen, settingsOpen, viewMode]);

  return (
    <main className={"app-shell view-" + viewMode + (cloud.blocked ? " account-loading" : "")}>
      <AnimatePresence>
        {feedback && (
          <motion.div
            className={"feedback-layer feedback-" + feedback}
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.18 }}
          />
        )}
      </AnimatePresence>

      <header className="app-header">
        <div className="brand-mark" aria-hidden="true">
          <BrainCircuit size={25} />
        </div>
        <div>
          <p>Recall Studio</p>
          <h1>Exam Flashcards</h1>
        </div>
        <div className="header-status">
          <span>{stats.dueCards} due now</span>
          <strong>{stats.masteryPercentage}% mastery</strong>
          <button
            type="button"
            className={"cloud-account-button" + (cloudUser ? " signed-in" : "") + (["error", "expired", "conflict"].includes(cloudStatus) ? " sync-error" : "")}
            onClick={cloud.open}
            title={cloudUser ? "Open account" : "Log in to cloud sync"}
          >
            <span>{cloudUser?.email || cloudStatusLabel}</span>
            {cloudUser && <small>{cloudStatusLabel}</small>}
          </button>
          <button
            type="button"
            className="header-icon-button add-content-button"
            onClick={handleOpenImport}
            title="Add new content"
            aria-label="Add new content"
          >
            <Plus size={18} aria-hidden="true" />
          </button>
          <button
            type="button"
            className="header-icon-button"
            onClick={() => setSettingsOpen(true)}
            title="Open settings"
            aria-label="Open settings"
          >
            <Settings size={18} aria-hidden="true" />
          </button>
          <button
            type="button"
            className="theme-toggle-button"
            onClick={handleThemeToggle}
            title={appState.settings.darkMode ? "Switch to light mode" : "Switch to dark mode"}
            aria-label={appState.settings.darkMode ? "Switch to light mode" : "Switch to dark mode"}
          >
            {appState.settings.darkMode ? <Sun size={17} aria-hidden="true" /> : <Moon size={17} aria-hidden="true" />}
          </button>
        </div>
      </header>

      <section className="app-grid">
        <aside className="left-rail">
          <CategoryFilter
            scopeTree={scopeTree}
            selectedCategory={appState.selectedCategory}
            onChange={handleCategoryChange}
          />
          <button type="button" className="favorites-under-categories" onClick={() => setViewMode("favorites")}>
            <Star size={17} aria-hidden="true" />
            <span>Favorites</span>
            <strong>{favoriteCount}</strong>
          </button>
          <SettingsPanel settings={appState.settings} onChange={handleSettingsChange} />
          <SideActions
            onImportOpen={handleOpenImport}
            onContentOpen={handleOpenContent}
          />
        </aside>

        {viewMode === "favorites" ? (
          <FavoritesPage cards={appState.cards} onBackToStudy={() => setViewMode("study")} />
        ) : (
          <section className="study-stage" aria-live="polite">
            <StudyModeToggle value={appState.settings.studyMode || STUDY_MODE.NORMAL} onChange={handleStudyModeChange} />
            <ProgressBar
              answered={appState.session.answeredCount}
              remaining={appState.queue.length}
              masteredPercent={stats.masteryPercentage}
              masteredCount={sessionMasteredCount}
              sessionGoal={sessionGoal}
            />
              {currentCard ? (
                <div key={currentCard.id} className="card-stack">
                  <Flashcard
                    card={currentCard}
                    isFlipped={isFlipped}
                    onFlip={handleFlip}
                    exampleExpanded={exampleExpanded}
                    onToggleExample={() => setExampleExpanded((value) => !value)}
                    feedback={feedback}
                    typedAnswer={typedAnswer}
                    onTypedAnswerChange={setTypedAnswer}
                    typedResult={typedResult}
                    onCheckTyping={handleCheckTyping}
                    onToggleFavorite={handleToggleFavorite}
                    onSwitchDirection={handleSwitchDirection}
                  />
                </div>
              ) : cloud.blocked ? (
                <section className="empty-queue account-loading-panel">
                  <h2>{cloudStatus === "loading" ? "Loading account progress..." : "Account progress unavailable"}</h2>
                  <button type="button" onClick={cloud.open}>Open account</button>
                </section>
              ) : (
                <EmptyQueue
                  key="empty"
                  masteredCount={sessionMasteredCount}
                  sessionGoal={sessionGoal}
                  sessionComplete={sessionComplete}
                  onNextDeck={handleNextDeck}
                  pendingReview={pendingReview}
                  now={now}
                />
              )}
            <ReviewButtons onGrade={handleGrade} disabled={!currentCard || (isTypingCard ? !typedResult : !isFlipped)} />
            <Controls
              onUndo={handleUndo}
              onSkip={handleSkip}
              onShuffle={handleShuffle}
              onReset={() => { if (!cloud.blocked) setResetOpen(true); }}
              canUndo={!cloud.blocked && appState.undoStack.length > 0}
              hasQueue={!cloud.blocked && appState.queue.length > 0}
            />
          </section>
        )}

        <StatsPanel stats={stats} currentCard={currentCard} lastAnswered={appState.lastAnswered} />
      </section>

      <ImportWordsModal key={cloudUser?.id || "guest"} open={importOpen && !cloud.blocked} cards={appState.cards} onClose={() => setImportOpen(false)} onImport={handleImport} />
      <ContentModal
        key={cloudUser?.id || "guest"}
        open={contentOpen && !cloud.blocked}
        cards={appState.cards}
        onClose={() => setContentOpen(false)}
        onDeleteCards={handleDeleteContentCards}
        onRenameDeck={handleRenameDeck}
      />
      <SettingsModal
        key={cloudUser?.id || "guest"}
        open={settingsOpen && !cloud.blocked}
        settings={appState.settings}
        scopeTree={scopeTree}
        selectedCategory={appState.selectedCategory}
        favoriteCount={favoriteCount}
        onClose={() => setSettingsOpen(false)}
        onChange={handleSettingsChange}
        onCategoryChange={handleCategoryChange}
        onContentOpen={handleOpenContent}
        onFavoritesOpen={handleOpenFavorites}
      />
      <AuthModal
        open={authOpen}
        mode={cloud.auth.mode}
        busy={authBusy}
        error={cloud.auth.error || (cloud.auth.mode === "account" ? cloud.account.error : "")}
        notice={cloud.auth.notice}
        initialEmail={cloud.auth.email}
        account={cloud.account}
        onClose={cloud.close}
        onSubmit={cloud.submit}
        onModeChange={cloud.changeMode}
        onSignOut={cloud.signOut}
        onRetry={cloud.retry}
        onImportGuest={cloud.importGuest}
      />

      <AnimatePresence>
        {resetOpen && (
          <motion.div className="modal-backdrop" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
            <motion.section
              className="reset-modal reset-choice-modal"
              role="dialog"
              aria-modal="true"
              aria-label="Reset deck"
              initial={{ opacity: 0, y: 22, scale: 0.97 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: 16, scale: 0.98 }}
              transition={{ duration: 0.2 }}
            >
              <button className="modal-close" type="button" onClick={() => setResetOpen(false)} title="Close">
                <X size={18} aria-hidden="true" />
              </button>
              <h2>Reset deck?</h2>
              <p>Do you want to reset only study progress, or delete all imported words too?</p>
              <div className="reset-choice-actions">
                <button type="button" onClick={handleResetProgressOnly}>Reset progress only</button>
                <button className="confirm-reset" type="button" onClick={handleDeleteImportedAndReset}>Delete imported words and reset everything</button>
                <button type="button" onClick={() => setResetOpen(false)}>Cancel</button>
              </div>
            </motion.section>
          </motion.div>
        )}
      </AnimatePresence>
    </main>
  );
}
