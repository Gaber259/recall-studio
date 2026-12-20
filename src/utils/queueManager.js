import { RATING, calculateRetrievability, isDue, isMastered, STATE } from "./fsrsScheduler.js";
import { isRecallReady } from "./recallProgress.js";
import { compareCategoryNames } from "./wordRank.js";

const ALL_CATEGORIES = "All Categories";
const FAVORITES_CATEGORY = "Favorites";
const MASTERY_TARGET_PERCENT = 70;
const DEFAULT_SESSION_QUEUE_LIMIT = 300;
const DECK_SCOPE_PREFIX = "deck:";
const CATEGORY_SCOPE_PREFIX = "category:";
const STUDY_MODE = {
  NORMAL: "normal",
  ORAL: "oral",
  TYPED: "typed",
};

const REINSERT_DISTANCE = {
  [RATING.AGAIN]: 1,
  [RATING.HARD]: 3,
  [RATING.GOOD]: 7,
  [RATING.EASY]: 12,
};

export function getCategoryNames(cards) {
  const categories = new Set(cards.map((card) => card.category).filter(Boolean));
  categories.add(FAVORITES_CATEGORY);
  return [
    ALL_CATEGORIES,
    ...Array.from(categories).sort(compareCategoryNames),
  ];
}

function scopePart(value) {
  return encodeURIComponent(value || "");
}

function unscopePart(value) {
  return decodeURIComponent(value || "");
}

export function getCardDeckName(card) {
  if (card.deckName) return card.deckName;
  return card.imported ? "Imported Deck" : "Starter Deck";
}

export function makeDeckScope(deckName) {
  return DECK_SCOPE_PREFIX + scopePart(deckName);
}

export function makeCategoryScope(deckName, category) {
  return CATEGORY_SCOPE_PREFIX + scopePart(deckName) + ":" + scopePart(category);
}

export function parseDeckScope(scopeValue) {
  if (scopeValue === ALL_CATEGORIES) return { type: "all" };
  if (scopeValue === FAVORITES_CATEGORY) return { type: "favorites" };
  if (scopeValue?.startsWith(DECK_SCOPE_PREFIX)) {
    return { type: "deck", deckName: unscopePart(scopeValue.slice(DECK_SCOPE_PREFIX.length)) };
  }
  if (scopeValue?.startsWith(CATEGORY_SCOPE_PREFIX)) {
    const payload = scopeValue.slice(CATEGORY_SCOPE_PREFIX.length);
    const [deckName, category] = payload.split(":").map(unscopePart);
    return { type: "category", deckName, category };
  }
  return { type: "legacy-category", category: scopeValue };
}

export function cardMatchesCategory(card, selectedCategory) {
  if (selectedCategory === ALL_CATEGORIES) return true;
  if (selectedCategory === FAVORITES_CATEGORY) return Boolean(card.favorite);
  const scope = parseDeckScope(selectedCategory);
  if (scope.type === "deck") return getCardDeckName(card) === scope.deckName;
  if (scope.type === "category") {
    return getCardDeckName(card) === scope.deckName && card.category === scope.category;
  }
  return card.category === selectedCategory;
}

export function cardMatchesStudyMode(card, studyMode = STUDY_MODE.NORMAL, directSentence = false) {
  const isTyping = card.cardType === "typing";
  const isLockedWordTyping = isTyping && card.typingKind === "word" && !card.typedUnlocked;
  const isLockedSentenceTyping = isTyping && card.typingKind === "sentence" && !card.typedUnlocked;

  if (studyMode === STUDY_MODE.ORAL) return !isTyping;
  if (isLockedSentenceTyping && !directSentence) return false;
  if (studyMode === STUDY_MODE.TYPED) return isTyping;
  if (isLockedWordTyping) return false;
  if (!isTyping && card.imported && card.typedCardId && card.typedUnlocked) return false;
  return true;
}

function preferImportedCards(scopedCards) {
  return scopedCards.some((card) => card.imported);
}

export function getScopedCards(cards, selectedCategory = ALL_CATEGORIES, settings = {}) {
  const categoryCards = cards.filter((card) => cardMatchesCategory(card, selectedCategory));
  const realStudyCards = preferImportedCards(categoryCards)
    ? categoryCards.filter((card) => card.imported)
    : categoryCards;
  // Explicit sentence practice bypasses the mixed-deck gate without changing saved unlocks.
  const directSentence = parseDeckScope(selectedCategory).type.endsWith("category")
    && realStudyCards.every(card => card.typingKind === "sentence");
  return realStudyCards.filter((card) => cardMatchesStudyMode(card, settings.studyMode || STUDY_MODE.NORMAL, directSentence));
}

export function getMasteryPercentage(cards, selectedCategory = ALL_CATEGORIES, settings = {}) {
  const scopedCards = getScopedCards(cards, selectedCategory, settings);
  if (!scopedCards.length) return 0;
  const masteredCount = scopedCards.filter(isMastered).length;
  return Math.round((masteredCount / scopedCards.length) * 100);
}

export function hasReachedMasteryTarget(cards, selectedCategory = ALL_CATEGORIES, targetPercent = MASTERY_TARGET_PERCENT) {
  return getMasteryPercentage(cards, selectedCategory) >= targetPercent;
}

export function getUrgency(card, now = new Date()) {
  const dueAt = new Date(card.dueDate).getTime();
  const overdueDays = Math.max(0, (now.getTime() - dueAt) / (24 * 60 * 60 * 1000));
  const statePriority = {
    [STATE.RELEARNING]: 5,
    [STATE.LEARNING]: 4,
    [STATE.REVIEW]: 3,
    [STATE.NEW]: 1,
  }[card.state];
  const retrievability = calculateRetrievability(card, now);
  const memoryPressure = retrievability == null ? 0 : 1 - retrievability;

  return statePriority + overdueDays * 2 + memoryPressure;
}

export function getDueCards(cards, selectedCategory = ALL_CATEGORIES, now = new Date(), settings = {}) {
  const includeNewCards = settings.includeNewCards !== false;
  const newCardsPerSession = settings.sessionMasteryGoal ?? settings.newCardsPerSession ?? 20;
  const eligible = getScopedCards(cards, selectedCategory, settings).filter((card) => isDue(card, now) && isRecallReady(card, settings.reviewSequence, now));
  const dueMemoryCards = eligible
    .filter((card) => card.state !== STATE.NEW)
    .sort((a, b) => getUrgency(b, now) - getUrgency(a, now));
  const newCards = includeNewCards
    ? eligible
        .filter((card) => card.state === STATE.NEW)
        .sort((a, b) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime())
        .slice(0, newCardsPerSession)
    : [];

  return [...dueMemoryCards, ...newCards];
}

function sortPracticeCandidates(a, b, now) {
  const masteryA = isMastered(a) ? 1 : 0;
  const masteryB = isMastered(b) ? 1 : 0;
  if (masteryA !== masteryB) return masteryA - masteryB;
  const activeA = a.reviewCount > 0 || a.typedUnlocked ? 1 : 0;
  const activeB = b.reviewCount > 0 || b.typedUnlocked ? 1 : 0;
  if (activeA !== activeB) return activeB - activeA;
  const reviewDelta = (a.reviewCount ?? 0) - (b.reviewCount ?? 0);
  if (reviewDelta !== 0) return reviewDelta;
  const urgencyDelta = getUrgency(b, now) - getUrgency(a, now);
  if (urgencyDelta !== 0) return urgencyDelta;
  return new Date(a.createdAt || a.updatedAt || 0).getTime() - new Date(b.createdAt || b.updatedAt || 0).getTime();
}

export function getPracticeCards(cards, selectedCategory = ALL_CATEGORIES, now = new Date(), settings = {}) {
  const limit = Math.min(
    settings.sessionQueueLimit ?? DEFAULT_SESSION_QUEUE_LIMIT,
    settings.sessionMasteryGoal ?? settings.newCardsPerSession ?? 20,
  );
  return getScopedCards(cards, selectedCategory, settings)
    .filter((card) => !isMastered(card) && isRecallReady(card, settings.reviewSequence, now) &&
      (settings.includeNewCards !== false || card.state !== STATE.NEW || card.typedUnlocked))
    .sort((a, b) => sortPracticeCandidates(a, b, now))
    .slice(0, limit);
}

export function buildQueue(cards, selectedCategory = ALL_CATEGORIES, now = new Date(), settings = {}) {
  const dueCards = getDueCards(cards, selectedCategory, now, settings);
  const dueIds = dueCards.map((card) => card.id);
  const dueSet = new Set(dueIds);
  const practiceIds = getPracticeCards(cards, selectedCategory, now, settings)
    .map((card) => card.id)
    .filter((id) => !dueSet.has(id));

  return [...dueIds, ...practiceIds];
}

export function reconcileQueue(queue, cards, selectedCategory = ALL_CATEGORIES, now = new Date(), settings = {}) {
  const candidateIds = buildQueue(cards, selectedCategory, now, settings);
  const candidateSet = new Set(candidateIds);
  const existing = (queue || []).filter((id) => candidateSet.has(id));
  const additions = candidateIds.filter((id) => !existing.includes(id));

  return [...existing, ...additions];
}

export function insertReviewedCard(queue, card, rating, cards, selectedCategory = ALL_CATEGORIES, now = new Date(), settings = {}) {
  const eligible = card && (card.typingKind === "sentence" && !card.typedUnlocked
    ? getScopedCards(cards, selectedCategory, settings).some(item => item.id === card.id)
    : cardMatchesCategory(card, selectedCategory) && cardMatchesStudyMode(card, settings.studyMode));
  if (!eligible) {
    return queue || [];
  }

  const stillNeedsPractice = !isMastered(card);
  const isAlreadyDue = isDue(card, now);

  if (!stillNeedsPractice && !isAlreadyDue) return queue || [];

  const withoutCard = (queue || []).filter((id) => id !== card.id);
  if (!isRecallReady(card, settings.reviewSequence, now)) return withoutCard;
  const distance = REINSERT_DISTANCE[rating] ?? 6;
  const insertAt = Math.min(distance, withoutCard.length);
  return [...withoutCard.slice(0, insertAt), card.id, ...withoutCard.slice(insertAt)];
}

export function shuffleQueue(queue) {
  const shuffled = [...queue];
  for (let index = shuffled.length - 1; index > 0; index -= 1) {
    const swapIndex = Math.floor(Math.random() * (index + 1));
    [shuffled[index], shuffled[swapIndex]] = [shuffled[swapIndex], shuffled[index]];
  }

  return shuffled;
}

export function skipCurrent(queue) {
  if (!queue || queue.length <= 1) return queue || [];
  const [current, ...rest] = queue;
  const insertAt = Math.min(3, rest.length);

  return [...rest.slice(0, insertAt), current, ...rest.slice(insertAt)];
}

export function countDueCards(cards, selectedCategory = ALL_CATEGORIES, now = new Date(), settings = {}) {
  return getDueCards(cards, selectedCategory, now, settings).length;
}

function getProgressCards(cards, selectedCategory = ALL_CATEGORIES) {
  const categoryCards = cards.filter((card) => cardMatchesCategory(card, selectedCategory));
  return preferImportedCards(categoryCards) ? categoryCards.filter((card) => card.imported) : categoryCards;
}

export function getStudyUnitProgress(cards, selectedCategory = ALL_CATEGORIES) {
  const progressCards = getProgressCards(cards, selectedCategory);
  const allById = new Map(cards.map((card) => [card.id, card]));
  const scopedIds = new Set(progressCards.map((card) => card.id));
  const units = [];
  const seen = new Set();

  progressCards.forEach((card) => {
    if (card.cardType === "typing" && card.typingKind === "word" && card.sourceCardId && scopedIds.has(card.sourceCardId)) {
      return;
    }

    if (card.imported && card.germanWord && !card.cardType) {
      const typedCard = card.typedCardId ? allById.get(card.typedCardId) : null;
      const unitId = "word:" + card.id;
      if (seen.has(unitId)) return;
      seen.add(unitId);
      units.push({ id: unitId, mastered: typedCard ? isMastered(typedCard) : isMastered(card) });
      return;
    }

    const unitId = card.cardType === "typing" && card.sourceCardId
      ? "typed:" + card.sourceCardId
      : "card:" + card.id;
    if (seen.has(unitId)) return;
    seen.add(unitId);
    units.push({ id: unitId, mastered: isMastered(card) });
  });

  const total = units.length;
  const mastered = units.filter((unit) => unit.mastered).length;
  return {
    total,
    mastered,
    percent: total ? Math.round((mastered / total) * 100) : 0,
  };
}

export function getScopeValues(cards) {
  const values = [ALL_CATEGORIES, FAVORITES_CATEGORY];
  const importedCards = cards.filter((card) => card.imported);
  const scopeCards = importedCards.length ? importedCards : cards;
  const deckNames = Array.from(new Set(scopeCards.map(getCardDeckName))).sort((a, b) => a.localeCompare(b));

  deckNames.forEach((deckName) => {
    values.push(makeDeckScope(deckName));
    Array.from(new Set(scopeCards
      .filter((card) => getCardDeckName(card) === deckName)
      .map((card) => card.category)
      .filter(Boolean)))
      .sort(compareCategoryNames)
      .forEach((category) => values.push(makeCategoryScope(deckName, category)));
  });

  return values;
}

export function normalizeScopeValue(cards, scopeValue) {
  const values = getScopeValues(cards);
  if (values.includes(scopeValue)) return scopeValue;
  if (!scopeValue || scopeValue === ALL_CATEGORIES) return ALL_CATEGORIES;

  const matchingCard = cards.find((card) => card.category === scopeValue);
  if (matchingCard) {
    return makeCategoryScope(getCardDeckName(matchingCard), matchingCard.category);
  }

  return ALL_CATEGORIES;
}

export function getDeckScopeTree(cards) {
  const importedCards = cards.filter((card) => card.imported);
  const scopeCards = importedCards.length ? importedCards : cards;
  const deckNames = Array.from(new Set(scopeCards.map(getCardDeckName))).sort((a, b) => a.localeCompare(b));

  return {
    full: {
      value: ALL_CATEGORIES,
      label: "Full deck",
      progress: getStudyUnitProgress(cards, ALL_CATEGORIES),
    },
    favorites: {
      value: FAVORITES_CATEGORY,
      label: FAVORITES_CATEGORY,
      progress: getStudyUnitProgress(cards, FAVORITES_CATEGORY),
    },
    decks: deckNames.map((deckName) => {
      const deckValue = makeDeckScope(deckName);
      const deckCards = scopeCards.filter((card) => getCardDeckName(card) === deckName);
      const categories = Array.from(new Set(deckCards.map((card) => card.category).filter(Boolean)))
        .sort(compareCategoryNames)
        .map((category) => {
          const value = makeCategoryScope(deckName, category);
          return {
            value,
            label: category,
            progress: getStudyUnitProgress(cards, value),
          };
        });

      return {
        value: deckValue,
        label: deckName,
        progress: getStudyUnitProgress(cards, deckValue),
        categories,
      };
    }),
  };
}

export { ALL_CATEGORIES, FAVORITES_CATEGORY, MASTERY_TARGET_PERCENT, STUDY_MODE };
