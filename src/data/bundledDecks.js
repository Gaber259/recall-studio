import preloadedVocabularyRows from "./preloadedVocabularyRows.js";
import { buildImportPreview, getDuplicateKey, ensureTypedWordCards } from "../utils/excelImporter.js";

function stableHash(value) {
  let hash = 2166136261;
  for (let index = 0; index < value.length; index += 1) {
    hash ^= value.charCodeAt(index);
    hash = Math.imul(hash, 16777619);
  }
  return (hash >>> 0).toString(36);
}

function createIdFactory(prefix) {
  const seen = new Map();
  return (row = {}) => {
    const base = prefix + "-" + stableHash(JSON.stringify(row));
    const count = (seen.get(base) || 0) + 1;
    seen.set(base, count);
    return count === 1 ? base : base + "-" + count;
  };
}

export function createBundledCards(now = new Date()) {
  return buildBundle(preloadedVocabularyRows, "preloaded-goethe-a2", now);
}

export function buildBundle(rows, prefix, now) {
  return buildImportPreview(rows, [], {
    now, idFactory: createIdFactory(prefix),
  }).validCards.map(({ duplicateKey, ...card }) => ({ ...card, preloaded: true }));
}

export function mergeBundledCards(baseCards, savedCards, deletedCardIds = [], now = new Date()) {
  const deleted = new Set(deletedCardIds);
  const savedById = new Map(savedCards.map((card) => [card.id, card]));
  const baseIds = new Set(baseCards.map((card) => card.id));
  const usedSavedIds = new Set();
  const merged = baseCards.filter((card) => !deleted.has(card.id)).map((fresh) => {
    const saved = savedById.get(fresh.id) || savedCards.find((card) => (
      !usedSavedIds.has(card.id) && card.deckName === fresh.deckName &&
      getDuplicateKey(card) && getDuplicateKey(card) === getDuplicateKey(fresh)
    ));
    if (!saved) return fresh;
    usedSavedIds.add(saved.id);
    // Keep progress and user edits while refreshing bundled content and links.
    return { ...saved, ...fresh, ...Object.fromEntries(Object.entries(saved).filter(([key]) => !CONTENT_FIELDS.has(key))), id: fresh.id };
  });
  const imported = savedCards.filter((card) => card.imported && !/^(preloaded-german-practice-|preloaded-goethe-a2-|preloaded-lln-|card-\d+$)/.test(card.id || "") && !baseIds.has(card.id) && !usedSavedIds.has(card.id) && !deleted.has(card.id));
  return ensureTypedWordCards([...merged, ...imported], now).filter((card) => !deleted.has(card.id));
}

const CONTENT_FIELDS = new Set([
  "id", "imported", "preloaded", "category", "question", "answer", "germanWord", "article", "plural",
  "englishMeaning", "wordType", "exampleGerman", "exampleEnglish", "pastForm", "perfectForm", "notes", "source",
  "cardType", "typingKind", "typingPromptLabel", "sourceCardId", "typedCardId", "promptSentence", "expectedAnswer",
  "frequencyRank",
]);
