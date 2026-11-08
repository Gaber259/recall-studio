import { advanceRecall, getRecallProgress, TYPED_RECALL_TARGET } from "./recallProgress.js";

export const RATING = {
  AGAIN: 1,
  HARD: 2,
  GOOD: 3,
  EASY: 4,
};

export const RATING_LABELS = {
  [RATING.AGAIN]: "Again",
  [RATING.HARD]: "Hard",
  [RATING.GOOD]: "Good",
  [RATING.EASY]: "Easy",
};

export const STATE = {
  NEW: "new",
  LEARNING: "learning",
  REVIEW: "review",
  RELEARNING: "relearning",
};

export const DEFAULT_DESIRED_RETENTION = 0.9;
export const MS_PER_DAY = 24 * 60 * 60 * 1000;
export const MINUTES_PER_DAY = 24 * 60;
export const DECAY = -0.5;
export const FACTOR = Math.pow(0.9, 1 / DECAY) - 1;

const INITIAL_DIFFICULTY = {
  [RATING.AGAIN]: 7.4,
  [RATING.HARD]: 6.4,
  [RATING.GOOD]: 5.2,
  [RATING.EASY]: 4.2,
};

const INITIAL_STABILITY = {
  [RATING.AGAIN]: 0.035,
  [RATING.HARD]: 0.18,
  [RATING.GOOD]: 0.75,
  [RATING.EASY]: 2.7,
};

const LEARNING_DELAYS_MINUTES = {
  [RATING.AGAIN]: 5,
  [RATING.HARD]: 20,
  [RATING.GOOD]: 8 * 60,
  [RATING.EASY]: 0,
};

const RELEARNING_DELAYS_MINUTES = {
  [RATING.AGAIN]: 10,
  [RATING.HARD]: 30,
  [RATING.GOOD]: 6 * 60,
  [RATING.EASY]: 0,
};

export function clamp(value, min, max) {
  return Math.min(max, Math.max(min, value));
}

export function roundTo(value, digits = 2) {
  const factor = 10 ** digits;
  return Math.round(value * factor) / factor;
}

export function addMinutes(date, minutes) {
  return new Date(date.getTime() + minutes * 60 * 1000);
}

export function addDays(date, days) {
  return new Date(date.getTime() + days * MS_PER_DAY);
}

export function getElapsedDays(card, now = new Date()) {
  if (!card.lastReviewDate) return 0;
  const elapsed = (now.getTime() - new Date(card.lastReviewDate).getTime()) / MS_PER_DAY;
  return Math.max(0, elapsed);
}

export function calculateRetrievability(card, now = new Date()) {
  if (!card.stability || card.stability <= 0 || !card.lastReviewDate) {
    return card.state === STATE.NEW ? null : 1;
  }

  const elapsedDays = getElapsedDays(card, now);
  const retrievability = Math.pow(1 + (FACTOR * elapsedDays) / card.stability, DECAY);
  return roundTo(clamp(retrievability, 0.01, 1), 4);
}

export function calculateIntervalDays(stability, desiredRetention = DEFAULT_DESIRED_RETENTION) {
  const retention = clamp(Number(desiredRetention) || DEFAULT_DESIRED_RETENTION, 0.7, 0.98);
  const rawInterval = (stability / FACTOR) * (Math.pow(retention, 1 / DECAY) - 1);
  const bounded = Math.max(1 / MINUTES_PER_DAY, rawInterval);

  if (bounded < 1) return roundTo(bounded, 3);
  if (bounded < 3) return roundTo(bounded, 1);
  return Math.round(bounded);
}

export function formatInterval(intervalDays) {
  if (intervalDays == null) return "None";
  if (intervalDays < 1 / 24) {
    return String(Math.max(1, Math.round(intervalDays * MINUTES_PER_DAY))) + " min";
  }
  if (intervalDays < 1) {
    return String(roundTo(intervalDays * 24, 1)) + " hr";
  }
  if (intervalDays < 2) return String(roundTo(intervalDays, 1)) + " day";
  return String(roundTo(intervalDays, 1)) + " days";
}

export function createSchedulingFields(now = new Date()) {
  const isoNow = now.toISOString();

  return {
    state: STATE.NEW,
    difficulty: null,
    stability: null,
    retrievability: null,
    dueDate: isoNow,
    lastReviewDate: null,
    correctStreak: 0,
    wrongStreak: 0,
    totalCorrect: 0,
    totalWrong: 0,
    reviewCount: 0,
    lapseCount: 0,
    lastRating: null,
    lastInterval: null,
    nextInterval: null,
    learningStep: 0,
    studyDirection: "forward",
    directionStats: null,
    recallProgress: null,
    createdAt: isoNow,
    updatedAt: isoNow,
  };
}

export function initializeCard(card, now = new Date()) {
  return {
    ...card,
    ...createSchedulingFields(now),
  };
}

export function initializeDeck(cards, now = new Date()) {
  return cards.map((card) => initializeCard(card, now));
}

export function mergeDeckWithSavedCards(rawDeck, savedCards, now = new Date()) {
  const savedById = new Map((savedCards || []).map((card) => [card.id, card]));

  return rawDeck.map((rawCard) => {
    const saved = savedById.get(rawCard.id);
    if (!saved) return initializeCard(rawCard, now);

    return {
      ...rawCard,
      ...createSchedulingFields(now),
      ...saved,
      question: rawCard.question,
      answer: rawCard.answer,
      category: rawCard.category,
    };
  });
}

export function isDue(card, now = new Date()) {
  return new Date(card.dueDate).getTime() <= now.getTime();
}

export function isBidirectionalCard(card) {
  return Boolean(card.germanWord && !card.cardType);
}

export function isTypedCard(card) {
  return card.cardType === "typing";
}

export function hasMasteredBothDirections(card) {
  if (!isBidirectionalCard(card)) return false;
  return Boolean(card.directionStats?.forwardEasy && card.directionStats?.reverseEasy);
}

export function isMastered(card) {
  if (isTypedCard(card)) return getRecallProgress(card).typedCorrect >= TYPED_RECALL_TARGET;
  if (isBidirectionalCard(card) && card.imported) return false;
  if (isBidirectionalCard(card)) return hasMasteredBothDirections(card);
  return card.stability >= 21 && card.difficulty <= 6 && card.correctStreak >= 3;
}

function getBaseDifficulty(card, rating) {
  return card.difficulty ?? INITIAL_DIFFICULTY[rating] ?? 5.5;
}

export function updateDifficulty(card, rating, retrievabilityBefore = 1) {
  const difficulty = getBaseDifficulty(card, rating);
  const recallSurprise = retrievabilityBefore == null ? 0 : 1 - retrievabilityBefore;
  const deltas = {
    [RATING.AGAIN]: 1.25 + recallSurprise * 0.55,
    [RATING.HARD]: 0.35 + recallSurprise * 0.15,
    [RATING.GOOD]: -0.12 - recallSurprise * 0.08,
    [RATING.EASY]: -0.55 - recallSurprise * 0.12,
  };

  return roundTo(clamp(difficulty + deltas[rating], 1, 10), 2);
}

function updateRecallStability(card, rating, difficultyAfter, retrievabilityBefore) {
  const stability = Math.max(0.05, card.stability ?? INITIAL_STABILITY[rating]);
  const retrievability = retrievabilityBefore ?? 0.97;
  const difficultyFactor = clamp(1.28 - difficultyAfter / 12, 0.42, 1.12);
  const elapsedBonus = 1 + clamp(1 - retrievability, 0, 0.85) * 1.65;
  const ratingFactor = {
    [RATING.HARD]: 0.46,
    [RATING.GOOD]: 1.0,
    [RATING.EASY]: 1.72,
  }[rating];
  const stabilityDampening = Math.pow(stability + 1, -0.08);
  const growth = difficultyFactor * elapsedBonus * ratingFactor * stabilityDampening;

  return roundTo(Math.max(stability + 0.05, stability * (1 + growth)), 3);
}

function updateLapseStability(card, difficultyAfter, retrievabilityBefore) {
  const stability = Math.max(0.05, card.stability ?? 0.2);
  const recallLoss = 1 + clamp(1 - (retrievabilityBefore ?? 0.5), 0, 0.9);
  const difficultyPressure = clamp(difficultyAfter / 10, 0.2, 1);
  const reset = stability * 0.18 * recallLoss * difficultyPressure;

  return roundTo(clamp(reset, 0.035, 1.2), 3);
}

export function previewReviewIntervals(card, desiredRetention = DEFAULT_DESIRED_RETENTION, now = new Date()) {
  return [RATING.AGAIN, RATING.HARD, RATING.GOOD, RATING.EASY].map((rating) => {
    const outcome = computeSchedulingOutcome(card, rating, desiredRetention, now);
    return {
      rating,
      interval: outcome.intervalAfter,
      dueDate: outcome.dueDate,
      state: outcome.stateAfter,
      difficulty: outcome.difficultyAfter,
      stability: outcome.stabilityAfter,
    };
  });
}

function computeSchedulingOutcome(card, rating, desiredRetention, now) {
  const stateBefore = card.state;
  const elapsedDays = getElapsedDays(card, now);
  const retrievabilityBefore = calculateRetrievability(card, now);
  const difficultyAfter = updateDifficulty(card, rating, retrievabilityBefore ?? 1);
  let stabilityAfter;
  let stateAfter = stateBefore;
  let dueDate;
  let intervalAfter;
  let learningStep = card.learningStep ?? 0;

  if (rating === RATING.AGAIN) {
    stabilityAfter = updateLapseStability(card, difficultyAfter, retrievabilityBefore ?? 0.75);
    stateAfter = stateBefore === STATE.NEW || stateBefore === STATE.LEARNING ? STATE.LEARNING : STATE.RELEARNING;
    learningStep = 0;
    const minutes = stateAfter === STATE.RELEARNING ? RELEARNING_DELAYS_MINUTES[rating] : LEARNING_DELAYS_MINUTES[rating];
    dueDate = addMinutes(now, minutes);
    intervalAfter = roundTo(minutes / MINUTES_PER_DAY, 3);
  } else if (stateBefore === STATE.NEW) {
    stabilityAfter = INITIAL_STABILITY[rating];
    if (rating === RATING.EASY) {
      stateAfter = STATE.REVIEW;
      intervalAfter = Math.max(1, calculateIntervalDays(stabilityAfter, desiredRetention));
      dueDate = addDays(now, intervalAfter);
      learningStep = 0;
    } else {
      stateAfter = STATE.LEARNING;
      learningStep = rating === RATING.GOOD ? 1 : 0;
      const minutes = LEARNING_DELAYS_MINUTES[rating];
      dueDate = addMinutes(now, minutes);
      intervalAfter = roundTo(minutes / MINUTES_PER_DAY, 3);
    }
  } else if (stateBefore === STATE.LEARNING || stateBefore === STATE.RELEARNING) {
    const delays = stateBefore === STATE.RELEARNING ? RELEARNING_DELAYS_MINUTES : LEARNING_DELAYS_MINUTES;
    const baseStability = card.stability ?? INITIAL_STABILITY[rating];
    stabilityAfter =
      rating === RATING.HARD
        ? roundTo(Math.max(baseStability, baseStability * 1.18 + 0.05), 3)
        : updateRecallStability({ ...card, stability: baseStability }, rating, difficultyAfter, retrievabilityBefore ?? 0.98);

    const canGraduate = rating === RATING.EASY || (rating === RATING.GOOD && learningStep >= 1);

    if (canGraduate) {
      stateAfter = STATE.REVIEW;
      learningStep = 0;
      intervalAfter = Math.max(1, calculateIntervalDays(stabilityAfter, desiredRetention));
      dueDate = addDays(now, intervalAfter);
    } else {
      stateAfter = stateBefore;
      learningStep = Math.min(learningStep + 1, 2);
      const minutes = delays[rating];
      dueDate = addMinutes(now, minutes);
      intervalAfter = roundTo(minutes / MINUTES_PER_DAY, 3);
    }
  } else {
    stabilityAfter = updateRecallStability(card, rating, difficultyAfter, retrievabilityBefore ?? 0.9);
    stateAfter = STATE.REVIEW;
    intervalAfter = Math.max(1, calculateIntervalDays(stabilityAfter, desiredRetention));
    dueDate = addDays(now, intervalAfter);
    learningStep = 0;
  }

  return {
    elapsedDays,
    retrievabilityBefore,
    difficultyAfter,
    stabilityAfter: roundTo(stabilityAfter, 3),
    intervalAfter,
    dueDate,
    stateAfter,
    learningStep,
  };
}

export function applyReview(card, rating, options = {}) {
  const requestedRating = rating;
  const now = options.now ?? new Date();
  const desiredRetention = options.desiredRetention ?? DEFAULT_DESIRED_RETENTION;
  const stateBefore = card.state;
  const difficultyBefore = card.difficulty;
  const stabilityBefore = card.stability;
  const intervalBefore = card.nextInterval;
  const success = rating !== RATING.AGAIN;
  const outcome = computeSchedulingOutcome(card, rating, desiredRetention, now);
  const reviewId =
    options.reviewId ??
    "review-" + card.id + "-" + String(now.getTime()) + "-" + Math.random().toString(36).slice(2, 8);

  const currentDirection = options.studyDirection || card.studyDirection || "forward";
  const existingDirectionStats = card.directionStats || (isBidirectionalCard(card)
    ? { forwardEasy: false, reverseUnlocked: false, reverseEasy: false }
    : null);
  const nextDirectionStats = existingDirectionStats
    ? {
        ...existingDirectionStats,
        forwardEasy: currentDirection === "forward" && rating === RATING.EASY ? true : existingDirectionStats.forwardEasy,
        reverseUnlocked:
          existingDirectionStats.reverseUnlocked || rating >= RATING.HARD,
        reverseEasy: currentDirection === "reverse" && rating === RATING.EASY ? true : existingDirectionStats.reverseEasy,
      }
    : null;
  const recall = advanceRecall(card, {
    direction: currentDirection,
    success,
    sequence: options.reviewSequence ?? (card.reviewCount ?? 0) + 1,
    now,
  });
  const nextStudyDirection = recall.progress.stage === "reverse" || recall.progress.stage === "typed" ? "reverse" : "forward";
  const typedUnlocked = Boolean(card.typedUnlocked || (isBidirectionalCard(card) && recall.progress.stage === "typed"));
  const typedMastered = isTypedCard(card) && recall.mastered;
  if (isTypedCard(card) && !typedMastered && recall.progress.nextReviewAt) {
    outcome.stateAfter = success ? STATE.LEARNING : STATE.RELEARNING;
    outcome.dueDate = new Date(recall.progress.nextReviewAt);
    outcome.intervalAfter = (outcome.dueDate.getTime() - now.getTime()) / MS_PER_DAY;
  }

  const updatedCard = {
    ...card,
    state: outcome.stateAfter,
    difficulty: outcome.difficultyAfter,
    stability: outcome.stabilityAfter,
    retrievability: calculateRetrievability(
      {
        ...card,
        stability: outcome.stabilityAfter,
        lastReviewDate: now.toISOString(),
        state: outcome.stateAfter,
      },
      now,
    ),
    dueDate: outcome.dueDate.toISOString(),
    lastReviewDate: now.toISOString(),
    correctStreak: success ? (card.correctStreak ?? 0) + 1 : 0,
    wrongStreak: success ? 0 : (card.wrongStreak ?? 0) + 1,
    totalCorrect: success ? (card.totalCorrect ?? 0) + 1 : card.totalCorrect ?? 0,
    totalWrong: success ? card.totalWrong ?? 0 : (card.totalWrong ?? 0) + 1,
    reviewCount: (card.reviewCount ?? 0) + 1,
    lapseCount:
      rating === RATING.AGAIN && stateBefore === STATE.REVIEW
        ? (card.lapseCount ?? 0) + 1
        : card.lapseCount ?? 0,
    lastRating: rating,
    lastInterval: intervalBefore,
    nextInterval: outcome.intervalAfter,
    learningStep: outcome.learningStep,
    studyDirection: nextStudyDirection,
    directionStats: nextDirectionStats,
    typedUnlocked,
    typedMastered,
    recallProgress: recall.progress,
    updatedAt: now.toISOString(),
  };

  const log = {
    id: reviewId,
    cardId: card.id,
    reviewedAt: now.toISOString(),
    rating,
    requestedRating,
    typedCorrect: options.typedCorrect ?? null,
    typingDirection: isTypedCard(card) ? options.typingDirection ?? card.typingDirection ?? "german" : null,
    countedRecall: recall.countedRecall,
    reviewSequence: options.reviewSequence ?? null,
    elapsedDays: roundTo(outcome.elapsedDays, 4),
    retrievabilityBeforeReview: outcome.retrievabilityBefore,
    difficultyBefore,
    stabilityBefore,
    difficultyAfter: outcome.difficultyAfter,
    stabilityAfter: outcome.stabilityAfter,
    intervalBefore,
    intervalAfter: outcome.intervalAfter,
    stateBefore,
    stateAfter: outcome.stateAfter,
    studyDirection: currentDirection,
  };

  return {
    card: updatedCard,
    log,
    success,
  };
}

export function getCardDisplayState(card, now = new Date()) {
  return {
    ...card,
    retrievability: calculateRetrievability(card, now),
    mastered: isMastered(card),
    due: isDue(card, now),
  };
}
