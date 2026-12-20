import practiceRows, { PRACTICE_DECK_NAME } from "../src/data/germanPracticeRows.js";
import languageReactorRows, { LANGUAGE_REACTOR_PREFIX } from "../src/data/languageReactorRows.js";
import languageReactorRanks from "../src/data/languageReactorRanks.js";
import { createBundledCards as createActiveCards, buildBundle } from "../src/data/bundledDecks.js";

// Replay the original release without shipping retired decks to the browser.
export function createBundledCards(now) {
  const practice = practiceRows.map(row => ({ ...row, deckName: PRACTICE_DECK_NAME, source: "German practice sheet (A2-B1)" }));
  return applyLanguageReactorRanks([
    ...createActiveCards(now),
    ...buildBundle(practice, "preloaded-german-practice", now),
    ...buildBundle(languageReactorRows, LANGUAGE_REACTOR_PREFIX, now),
  ]);
}

function applyLanguageReactorRanks(cards) {
  const normalize = (word) => String(word || "").normalize("NFC").toLowerCase().trim().replace(/^sich\s+/, "");
  const byWord = new Map(languageReactorRanks.map((row) => [normalize(row.word), row]));
  const byId = new Map(cards.map((card) => [card.id, card]));
  return cards.map((card) => {
    if (!card.id.startsWith(LANGUAGE_REACTOR_PREFIX)) return card;
    const source = card.sourceCardId ? byId.get(card.sourceCardId) : card;
    if (!source || source.wordType === "Sentence") return card;
    const lemma = source.source?.match(/WORD\|([^|]+)\|de$/)?.[1];
    const supplied = byWord.get(normalize(lemma)) || byWord.get(normalize(source.germanWord));
    // Apply rank metadata after ID generation so existing reviews and links survive recategorization.
    return { ...card, frequencyRank: supplied?.rank ?? null,
      ...(supplied ? { category: supplied.category + (card.typingKind === "sentence" ? " Sentences" : "") } : {}) };
  });
}
