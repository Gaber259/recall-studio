import { stemmer as englishStem } from "@orama/stemmers/english";
import { stemmer as germanStem } from "@orama/stemmers/german";
import verifiedTargets from "../data/sentenceVocabularyTargets.js";

const SEPARABLE_PREFIXES = ["zuruck", "weiter", "wieder", "zusammen", "fest", "nach", "her", "hin", "los", "mit", "vor", "weg", "ab", "an", "auf", "aus", "bei", "ein", "zu"];
const FUNCTION_WORDS = new Set("a an the to of for in on at with as or and be sich jdn jdm jemand jemanden jemandem der die das ein eine einer eines einem einen".split(" "));
const normalize = (value) => value.normalize("NFC").toLowerCase().replace(/\u00fc/g, "u").replace(/\u00e4/g, "a").replace(/\u00f6/g, "o").replace(/\u00df/g, "ss");

function words(text, language) {
  if (typeof Intl.Segmenter === "function") {
    return [...new Intl.Segmenter(language, { granularity: "word" }).segment(text)]
      .filter((part) => part.isWordLike).map((part) => ({ text: part.segment, start: part.index, end: part.index + part.segment.length }));
  }
  return [...text.matchAll(/[\p{L}\p{M}\p{N}]+/gu)].map((match) => ({ text: match[0], start: match.index, end: match.index + match[0].length }));
}

export function highlightVocabulary(sentence, source, language) {
  if (!sentence || !source || source.wordType === "Sentence") return [{ text: sentence || "", highlight: false }];
  const german = language === "de";
  const stem = german ? germanStem : englishStem;
  const isVerb = /(^|[\s/])verb($|[\s/(])/i.test(source.wordType || "");
  const stemWord = (text) => normalize(stem(text.normalize("NFC").toLowerCase()));
  const tokens = words(sentence, language).map((token) => ({ ...token, normalized: normalize(token.text), stem: stemWord(token.text) }));
  const vocabulary = german ? source.germanWord : source.englishMeaning;
  const candidates = String(vocabulary || "").split(/[\/;,]/).map((part) => {
    const phrase = part.replace(/\([^)]*\)/g, " ").trim().replace(!german && isVerb ? /^to\s+/i : /$^/, "");
    return words(phrase, language).map((word) => ({ normalized: normalize(word.text), stem: stemWord(word.text) }));
  }).filter((candidate) => candidate.length);
  const ranges = [];
  const add = (start, end) => ranges.push({ start, end });
  const verified = verifiedTargets.find(([word, locale, text]) => word.normalize("NFC") === source.germanWord?.normalize("NFC") && locale === language && text.normalize("NFC") === sentence.normalize("NFC"));
  if (verified) {
    for (const term of verified[3]) {
      const text = sentence.toLowerCase(), search = term.toLowerCase();
      for (let index = text.indexOf(search); index !== -1; index = text.indexOf(search, index + search.length)) add(index, index + search.length);
    }
  }

  for (const property of ranges.length ? [] : ["normalized", "stem"]) {
    for (const candidate of candidates) {
      for (let index = 0; index <= tokens.length - candidate.length; index += 1) {
        if (candidate.every((word, offset) => word[property] === tokens[index + offset][property])) {
          add(tokens[index].start, tokens[index + candidate.length - 1].end);
        }
      }
    }
    if (ranges.length) break;
  }
  if (!ranges.length) {
    const contentWords = candidates.flat().filter((word) => word.stem.length >= 3 && !FUNCTION_WORDS.has(word.normalized));
    for (const token of tokens) {
      if (contentWords.some((word) => word.stem === token.stem || (german && isVerb && /(?:est|et|st|t)$/.test(token.stem) && word.stem === token.stem.replace(/(?:est|et|st|t)$/, "")))) {
        add(token.start, token.end);
      }
    }
    // Separable verbs can put the particle after the conjugated verb ("rufe ... an").
    if (german && isVerb) {
      for (const word of contentWords) {
        const prefix = SEPARABLE_PREFIXES.find((value) => word.stem.startsWith(value) && word.stem.length - value.length >= 3);
        if (!prefix) continue;
        const root = word.stem.slice(prefix.length);
        for (let index = 0; index < tokens.length; index += 1) {
          const token = tokens[index];
          if (token.stem !== root && token.stem.replace(/(?:est|et|st|t)$/, "") !== root) continue;
          const particle = tokens.slice(index + 1).find((part) => part.normalized === prefix && !/[.!?;]/.test(sentence.slice(token.end, part.start)));
          if (particle) { add(token.start, token.end); add(particle.start, particle.end); }
        }
      }
    }
  }
  const merged = [];
  for (const range of ranges.sort((a, b) => a.start - b.start || b.end - a.end)) {
    const previous = merged.at(-1);
    if (previous && range.start <= previous.end) previous.end = Math.max(previous.end, range.end);
    else merged.push({ ...range });
  }
  const parts = [];
  let position = 0;
  for (const range of merged) {
    if (position < range.start) parts.push({ text: sentence.slice(position, range.start), highlight: false });
    parts.push({ text: sentence.slice(range.start, range.end), highlight: true });
    position = range.end;
  }
  if (position < sentence.length) parts.push({ text: sentence.slice(position), highlight: false });
  return parts.length ? parts : [{ text: sentence, highlight: false }];
}
