import test from "node:test";
import assert from "node:assert/strict";
import { buildTypingComparison, getTypingContent } from "../src/utils/typingPractice.js";
import { highlightVocabulary } from "../src/utils/sentenceVocabulary.js";
import rows from "../src/data/preloadedVocabularyRows.js";

const word = {
  germanWord: "Buch", article: "das", englishMeaning: "book", wordType: "Noun", typingKind: "word", cardType: "typing",
  promptSentence: "book", expectedAnswer: "das Buch", exampleGerman: "Ich lese ein Buch.", exampleEnglish: "I am reading a book.",
};
const highlighted = (parts) => parts.filter((part) => part.highlight).map((part) => part.text);

test("word-linked typing uses full translated examples in either direction", () => {
  const content = getTypingContent(word);
  assert.equal(content.prompt, word.exampleEnglish);
  assert.equal(content.expectedAnswer, word.exampleGerman);
  assert.equal(content.isWord, false);
  assert.deepEqual(highlighted(content.promptParts), ["book"]);
  const reverse = getTypingContent({ ...word, typingDirection: "english" });
  assert.equal(reverse.prompt, word.exampleGerman);
  assert.equal(reverse.expectedAnswer, word.exampleEnglish);
  assert.deepEqual(highlighted(reverse.promptParts), ["Buch"]);
  assert.equal(word.expectedAnswer, "das Buch", "raw word data is not rewritten");
});

test("linked database vocabulary takes precedence over stale copied examples", () => {
  const source = { ...word, exampleGerman: "Das Buch liegt hier.", exampleEnglish: "The book is here." };
  assert.equal(getTypingContent({ ...word, vocabularySource: source }).expectedAnswer, source.exampleGerman);
});

test("unpaired imports keep their original prompt and standalone sentences do not invent a focus word", () => {
  const fallback = getTypingContent({ ...word, exampleEnglish: "" });
  assert.equal(fallback.expectedAnswer, "das Buch");
  assert.equal(fallback.prompt, "book");
  const sentence = getTypingContent({ ...word, wordType: "Sentence", exampleGerman: "", exampleEnglish: "", expectedAnswer: "Ich lese.", promptSentence: "I am reading." });
  assert.deepEqual(highlighted(sentence.promptParts), []);
});

test("every supplied Goethe example has a vocabulary highlight without changing the sentence", () => {
  for (const row of rows) for (const language of ["en", "de"]) {
    const text = language === "en" ? row.exampleEnglish : row.exampleGerman;
    const parts = highlightVocabulary(text, row, language);
    assert.equal(parts.map((part) => part.text).join(""), text);
    assert(highlighted(parts).length > 0, row.germanWord + " / " + language);
  }
});

test("highlighting handles inflections, phrases, separable verbs, and boundaries conservatively", () => {
  assert.deepEqual(highlighted(highlightVocabulary("She is working today.", { germanWord: "arbeiten", englishMeaning: "to work", wordType: "Verb" }, "en")), ["working"]);
  assert.deepEqual(highlighted(highlightVocabulary("Ich rufe dich morgen an.", { germanWord: "anrufen", wordType: "Verb" }, "de")), ["rufe", "an"]);
  assert.deepEqual(highlighted(highlightVocabulary("A bookstore is nearby.", word, "en")), []);
  assert.deepEqual(highlighted(highlightVocabulary("We will cancel it.", { germanWord: "absagen", englishMeaning: "to cancel", wordType: "Verb" }, "en")), ["cancel"]);
  assert.deepEqual(highlighted(highlightVocabulary("They walk to and fro.", { germanWord: "hin und her", englishMeaning: "to and fro", wordType: "Adverb" }, "en")), ["to and fro"]);
  assert.deepEqual(highlighted(highlightVocabulary("Nach den Pr\u00fcfungen.", { germanWord: "Pru\u0308fung", wordType: "Noun" }, "de")), ["Pr\u00fcfungen"]);
});

test("missing letters stay local instead of shifting all later letters", () => {
  const result = buildTypingComparison("Ich lese ein Bch.", "Ich lese ein Buch.");
  assert.equal(result.correct, false);
  assert.equal(result.parts.filter((part) => !part.correct).length, 1);
  assert.equal(result.parts.find((part) => !part.correct).kind, "missing");
  assert.equal(result.parts.find((part) => !part.correct).expectedChar, "u");
  assert(result.parts.at(-1).correct);
  assert(result.feedback.includes("Missing text"));
});

test("extra letters, whole missing words, and replacements get aligned feedback", () => {
  const extra = buildTypingComparison("Ich lese ein Buuch.", "Ich lese ein Buch.");
  assert.equal(extra.parts.filter((part) => !part.correct).length, 1);
  assert(extra.feedback.includes("Extra text"));
  const missing = buildTypingComparison("Ich ein Buch.", "Ich lese ein Buch.");
  assert(missing.feedback.includes("Missing text"));
  assert(missing.displayParts.slice(-5).every((part) => part.correct));
  const replacement = buildTypingComparison("Ich lese ein Bock.", "Ich lese ein Buch.");
  assert(replacement.feedback.includes("Spelling"));
  assert.equal(replacement.parts.filter((part) => !part.correct).length, 2);
});

test("capitalization and umlauts remain meaningful but receive specific feedback", () => {
  assert.deepEqual(buildTypingComparison("das buch", "Das Buch").feedback, ["Capitalization"]);
  assert.deepEqual(buildTypingComparison("schon", "sch\u00f6n").feedback, ["Accents / umlauts"]);
  assert.deepEqual(buildTypingComparison("Ich lese", "Ich lese.").feedback, ["Punctuation"]);
  assert.equal(buildTypingComparison("Strasse", "Stra\u00dfe").correct, false);
});

test("spaces and canonically equivalent Unicode are accepted without altering displayed text", () => {
  const result = buildTypingComparison("Ich  lese\t einBuch. ", "Ich lese ein Buch.");
  assert.equal(result.correct, true);
  assert.equal(result.displayParts.map((part) => part.typedChar).join(""), "Ich  lese\t einBuch. ");
  assert.equal(result.referenceParts.map((part) => part.expectedChar).join(""), "Ich lese ein Buch.");
  assert.equal(buildTypingComparison("Schlu\u0308ssel", "Schl\u00fcssel").correct, true);
});

test("comparison handles graphemes, empty answers, and bounded worst-case input", () => {
  assert.equal(buildTypingComparison("\u{1F469}\u200d\u{1F4BB}", "\u{1F469}\u200d\u{1F4BB}").parts.length, 1);
  assert(buildTypingComparison("", "Hallo").feedback.includes("Missing text"));
  assert.equal(buildTypingComparison("x".repeat(2000), "y".repeat(2000)).correct, false);
});
