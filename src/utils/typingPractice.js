import { diffArrays } from "diff";
import { highlightVocabulary } from "./sentenceVocabulary.js";

export function getTypingContent(card) {
  const source = card.vocabularySource || card;
  const englishAnswer = card.typingDirection === "english";
  const answerLanguage = englishAnswer ? "English" : "German";
  const pairedExample = Boolean(source.exampleGerman?.trim() && source.exampleEnglish?.trim());
  const german = pairedExample ? source.exampleGerman : card.expectedAnswer;
  const english = pairedExample ? source.exampleEnglish : card.promptSentence;
  const isWord = !pairedExample && card.typingKind === "word" && card.wordType !== "Sentence";
  const prompt = englishAnswer ? german : english;
  const kind = isWord ? "word" : "sentence";
  const vocabulary = source.wordType === "Sentence" && card.typingKind === "sentence" && !card.vocabularySource ? { ...source, wordType: "" } : source;
  return {
    isWord,
    answerLanguage,
    prompt,
    expectedAnswer: englishAnswer ? english : german,
    promptLabel: "Type the " + answerLanguage + " " + kind,
    promptLanguage: englishAnswer ? "de" : "en",
    promptParts: highlightVocabulary(prompt, vocabulary, englishAnswer ? "de" : "en"),
  };
}

export function removeSpaces(value) {
  return String(value || "").normalize("NFC").replace(/\s+/g, "");
}

export function buildTypingComparison(userAnswer, expectedAnswer) {
  const typed = removeSpaces(userAnswer);
  const expected = removeSpaces(expectedAnswer);
  const graphemes = (value) => typeof Intl.Segmenter === "function"
    ? [...new Intl.Segmenter(undefined, { granularity: "grapheme" }).segment(value)].map((part) => part.segment) : Array.from(value);
  const typedLetters = graphemes(typed);
  const expectedLetters = graphemes(expected);
  const changes = diffArrays(typedLetters, expectedLetters, { timeout: 50, maxEditLength: 512 })
    || [{ removed: true, value: typedLetters }, { added: true, value: expectedLetters }];
  const parts = [];
  const typedParts = [];
  const expectedParts = [];
  let removed = [], added = [];
  function append(typedChar, expectedChar) {
    const correct = typedChar === expectedChar;
    const kind = correct ? "equal" : !typedChar ? "missing" : !expectedChar ? "extra"
      : typedChar.toLowerCase() === expectedChar.toLowerCase() ? "case"
        : typedChar.normalize("NFD").replace(/\p{M}/gu, "") === expectedChar.normalize("NFD").replace(/\p{M}/gu, "") ? "diacritics" : "spelling";
    const part = { typedChar, expectedChar, correct, kind };
    parts.push(part);
    if (typedChar) typedParts.push(part);
    if (expectedChar) expectedParts.push(part);
  }
  function flush() {
    for (let index = 0; index < Math.max(removed.length, added.length); index += 1) append(removed[index] || "", added[index] || "");
    removed = []; added = [];
  }
  for (const change of changes) {
    if (change.removed) removed.push(...change.value);
    else if (change.added) added.push(...change.value);
    else { flush(); change.value.forEach((char) => append(char, char)); }
  }
  flush();
  function restoreSpaces(value, aligned, property) {
    let index = 0;
    return graphemes(String(value || "").normalize("NFC")).map((char) => /^\s+$/u.test(char)
      ? { typedChar: char, expectedChar: char, correct: true, kind: "equal" }
      : { ...aligned[index++], [property]: char });
  }
  const counts = Object.fromEntries(["case", "diacritics", "spelling", "missing", "extra"].map((kind) => [kind, parts.filter((part) => part.kind === kind).length]));
  const feedback = [];
  if (counts.case) feedback.push("Capitalization");
  if (counts.diacritics) feedback.push("Accents / umlauts");
  if (counts.spelling) feedback.push("Spelling");
  if (counts.missing) feedback.push("Missing text");
  if (counts.extra) feedback.push("Extra text");
  const mistakes = parts.filter((part) => !part.correct);
  if (mistakes.length && mistakes.every((part) => !/[\p{L}\p{N}]/u.test(part.typedChar + part.expectedChar))) feedback.splice(0, feedback.length, "Punctuation");
  return {
    correct: typed === expected,
    parts,
    displayParts: restoreSpaces(userAnswer, typedParts, "typedChar"),
    referenceParts: restoreSpaces(expectedAnswer, expectedParts, "expectedChar"),
    feedback,
    typed,
    expected,
  };
}
