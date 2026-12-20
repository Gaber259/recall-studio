import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import test from "node:test";
import rows, { LANGUAGE_REACTOR_DECK_NAME, LANGUAGE_REACTOR_PREFIX } from "../src/data/languageReactorRows.js";
import { createBundledCards } from "./historical-bundle.mjs";
import { mergeBundledCards } from "../src/data/bundledDecks.js";
import { createVocabularyCard, ensureTypedWordCards } from "../src/utils/excelImporter.js";
import { getTypingContent } from "../src/utils/typingPractice.js";
import { mapLanguageReactorRows } from "./import-language-reactor.mjs";

const now = new Date("2026-11-14T12:00:00Z");
const base = createBundledCards(now);
const release = base.filter((card) => card.deckName === LANGUAGE_REACTOR_DECK_NAME);
const legacy = base.filter((card) => !card.id.startsWith(LANGUAGE_REACTOR_PREFIX));

test("the complete export contains 167 words and 35 phrases with unique stable card IDs", () => {
  assert.equal(rows.length, 202);
  assert.equal(rows.filter((row) => row.wordType === "Sentence").length, 35);
  assert.equal(release.length, 571);
  assert.equal(release.filter((card) => !card.cardType).length, 202);
  assert.equal(release.filter((card) => card.typingKind === "word").length, 202);
  assert.equal(release.filter((card) => card.typingKind === "sentence").length, 167);
  assert.equal(new Set(release.map((card) => card.id)).size, release.length);
  assert.deepEqual(createBundledCards(new Date("2027-01-01T00:00:00Z")).map((card) => card.id), base.map((card) => card.id));
  assert.equal(legacy.length, 1044);
  assert.equal(createHash("sha256").update(JSON.stringify(legacy.map((card) => card.id))).digest("hex"),
    "0ecf6077482ac28d6b9b388ec70a10df7c64756972664f88d2197c074122c0e6", "existing deck identities must not change");
});

test("words retain exact definitions and translated subtitle pairs, while phrases have no duplicate example", () => {
  for (const row of rows) {
    const source = release.find((card) => !card.cardType && card.source === row.source);
    assert(source, row.germanWord);
    assert.equal(source.germanWord, row.germanWord);
    assert.equal(source.englishMeaning, row.englishMeaning);
    assert.equal(source.article, "", "missing articles are not invented");
    const children = release.filter((card) => card.sourceCardId === source.id);
    assert.equal(children.length, row.wordType === "Sentence" ? 1 : 2);
    const typed = children.find((card) => card.typingKind === "word");
    assert.equal(source.typedCardId, typed.id);
    const german = getTypingContent({ ...typed, vocabularySource: source });
    assert.equal(german.prompt, row.exampleEnglish || row.englishMeaning);
    assert.equal(german.expectedAnswer, row.exampleGerman || row.germanWord);
    assert.equal(german.isWord, false);
    const english = getTypingContent({ ...typed, vocabularySource: source, typingDirection: "english" });
    assert.equal(english.prompt, german.expectedAnswer);
    assert.equal(english.expectedAnswer, german.prompt);
    assert.equal(source.frequencyRank ? source.category.startsWith("Rank ") : source.category === row.category, true);
  }
});

test("source mapping uses named columns and preserves inflected words and supplied translations", () => {
  const input = { "Item key": "WORD|erleben|de", "Item type": "Word", Subtitle: "Du hast mich erlebt.",
    Translation: "You experienced me.", Word: "erlebt", Lemma: "erleben", "Part of speech": "Verb",
    "Word definition": "experienced, lived through", Source: "Netflix", Language: "de",
    "Translation language": "en", "Video title": "The Office", "Subtitle index": 225,
    "Context human translation": "This is not the translation of the individual subtitle." };
  const mapped = mapLanguageReactorRows([input], "export.xlsx")[0];
  assert.equal(mapped.germanWord, "erlebt");
  assert.equal(mapped.exampleEnglish, input.Translation);
  assert.equal(mapped.englishMeaning, input["Word definition"]);
  assert.equal(mapped.notes, "Dictionary form: erleben");
  assert.deepEqual(mapLanguageReactorRows([Object.fromEntries(Object.entries(input).reverse())], "export.xlsx"), [mapped]);
  const phrase = mapLanguageReactorRows([{ ...input, "Item key": "PHRASE|1|de", "Item type": "Phrase", Word: "", Lemma: "", "Word definition": "" }], "export.xlsx")[0];
  assert.equal(phrase.germanWord, input.Subtitle);
  assert.equal(phrase.englishMeaning, input.Translation);
  assert.equal(phrase.wordType, "Sentence");
  assert.equal(phrase.exampleGerman, "");
  assert.throws(() => mapLanguageReactorRows([input, input], "export.xlsx"), /repeated item key/);
  assert.throws(() => mapLanguageReactorRows([{ ...input, Translation: "" }], "export.xlsx"), /incomplete translation/);
  assert.throws(() => mapLanguageReactorRows([{ ...input, Language: "es" }], "export.xlsx"), /expected German/);
});

test("existing guest and account snapshots gain the bundle without losing reviews, favorites, or imported cards", () => {
  const saved = structuredClone(legacy);
  Object.assign(saved[0], { favorite: true, reviewCount: 7, studyDirection: "reverse", dueDate: "2027-02-03T10:00:00.000Z" });
  saved.push(createVocabularyCard({ deckName: "Personal notes", category: "Custom", germanWord: "Testwort", englishMeaning: "test word" }, now, () => "my-private-word"));
  const merged = mergeBundledCards(base, saved, [], now);
  assert.equal(merged.filter((card) => card.deckName === LANGUAGE_REACTOR_DECK_NAME).length, 571);
  const reviewed = merged.find((card) => card.id === saved[0].id);
  for (const key of ["favorite", "reviewCount", "studyDirection", "dueDate"]) assert.equal(reviewed[key], saved[0][key]);
  assert(merged.some((card) => card.id === "my-private-word"));
  assert.deepEqual(mergeBundledCards(base, merged, [], now), merged, "loading the release twice is idempotent");
});

test("deleted bundled cards stay deleted and sentence prerequisites still follow their source word", () => {
  const source = release.find((card) => !card.cardType && card.wordType !== "Sentence");
  const deleted = [source.id, ...release.filter((card) => card.sourceCardId === source.id).map((card) => card.id)];
  const merged = mergeBundledCards(base, base, deleted, now);
  assert(deleted.every((id) => !merged.some((card) => card.id === id)));
  const linked = ensureTypedWordCards(base, now).find((card) => card.typingKind === "sentence" && card.sourceCardId === source.id);
  assert.equal(linked.typedUnlocked, false);
  const easy = ensureTypedWordCards(base.map((card) => card.id === source.id ? { ...card, lastRating: 4 } : card), now)
    .find((card) => card.id === linked.id);
  assert.equal(easy.typedUnlocked, true);
});
