import { createSchedulingFields } from "./fsrsScheduler.js";
import { compareCategoryNames, formatWordRank } from "./wordRank.js";

function text(value) {
  return value == null ? "" : String(value);
}

function normalize(value) {
  return text(value).toLocaleLowerCase();
}

export function getCardTitle(card) {
  if (card.germanWord) return [card.article, card.germanWord].filter(Boolean).join(" ");
  return card.question || "Untitled card";
}

export function getMeaningPreview(card) {
  return card.englishMeaning || card.answer || "No meaning added";
}

export function cardMatchesSearch(card, query) {
  const needle = normalize(query).trim();
  if (!needle) return true;
  const haystack = [
    card.germanWord,
    card.article,
    card.englishMeaning,
    card.deckName,
    card.category,
    card.exampleGerman,
    card.exampleEnglish,
    card.notes,
    card.source,
    card.question,
    card.answer,
    card.frequencyRank,
    formatWordRank(card.frequencyRank),
  ].map(normalize).join(" ");
  return haystack.includes(needle);
}

export function groupCardsByCategory(cards, query = "") {
  const groups = new Map();
  cards.filter((card) => cardMatchesSearch(card, query)).forEach((card) => {
    const category = card.category || "Uncategorized";
    const key = JSON.stringify([card.deckName || "Starter Deck", category]);
    if (!groups.has(key)) groups.set(key, { key, deckName: card.deckName || "Starter Deck", category, cards: [] });
    groups.get(key).cards.push(card);
  });

  return Array.from(groups.values())
    .sort((a, b) => a.deckName.localeCompare(b.deckName) || compareCategoryNames(a.category, b.category))
    .map((group) => ({
      ...group,
      cards: group.cards.sort((a, b) => getCardTitle(a).localeCompare(getCardTitle(b))),
      count: group.cards.length,
    }));
}

export function getContentSummary(cards) {
  const groups = groupCardsByCategory(cards);
  return {
    totalCards: cards.length,
    totalCategories: groups.length,
    groups,
  };
}

export function getCardPreview(card) {
  if (!card) return null;
  return {
    title: getCardTitle(card),
    germanWord: card.germanWord || card.question,
    article: card.article || "",
    plural: card.plural || "",
    meaning: getMeaningPreview(card),
    example: card.exampleGerman || card.question,
    frequencyRank: card.frequencyRank,
    state: card.state,
    difficulty: card.difficulty,
    stability: card.stability,
    dueDate: card.dueDate,
  };
}

export function resetCardProgress(card, now = new Date()) {
  return {
    ...card,
    ...createSchedulingFields(now),
    id: card.id,
    deckName: card.deckName || "",
    category: card.category,
    question: card.question,
    answer: card.answer,
    germanWord: card.germanWord || "",
    article: card.article || "",
    plural: card.plural || "",
    englishMeaning: card.englishMeaning || "",
    wordType: card.wordType || "",
    exampleGerman: card.exampleGerman || "",
    exampleEnglish: card.exampleEnglish || "",
    pastForm: card.pastForm || "",
    perfectForm: card.perfectForm || "",
    notes: card.notes || "",
    source: card.source || "",
    imported: Boolean(card.imported),
    importedAt: card.importedAt,
    favorite: Boolean(card.favorite),
    cardType: card.cardType,
    typingKind: card.typingKind,
    typingPromptLabel: card.typingPromptLabel,
    sourceCardId: card.sourceCardId,
    typedCardId: card.typedCardId,
    typedUnlocked: false,
    typedMastered: false,
    promptSentence: card.promptSentence,
    expectedAnswer: card.expectedAnswer,
    studyDirection: card.germanWord && !card.cardType ? "forward" : card.studyDirection || "forward",
    directionStats: card.germanWord && !card.cardType
      ? { forwardEasy: false, reverseUnlocked: false, reverseEasy: false }
      : card.directionStats || null,
  };
}

export function resetProgressForCards(cards, now = new Date()) {
  return cards.map((card) => resetCardProgress(card, now));
}

export function removeImportedCards(cards) {
  return cards.filter((card) => !card.imported);
}

export function removeCardsByIds(cards, cardIds) {
  const ids = new Set(cardIds);
  const sources = new Set(cards.filter((card) => ids.has(card.id) && card.typingKind === "word").map((card) => card.sourceCardId));
  sources.forEach((id) => ids.add(id));
  cards.forEach((card) => {
    if (card.sourceCardId && ids.has(card.sourceCardId)) ids.add(card.id);
  });
  return cards.filter((card) => !ids.has(card.id));
}
