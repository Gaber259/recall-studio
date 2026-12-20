import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import test from "node:test";
import ranks from "../src/data/languageReactorRanks.js";
import rows, { LANGUAGE_REACTOR_DECK_NAME, LANGUAGE_REACTOR_PREFIX } from "../src/data/languageReactorRows.js";
import { createBundledCards } from "./historical-bundle.mjs";
import { mergeBundledCards } from "../src/data/bundledDecks.js";
import { getDeckScopeTree } from "../src/utils/queueManager.js";
import { cardMatchesSearch, getCardPreview, resetCardProgress } from "../src/utils/contentManager.js";
import { compareCategoryNames, formatWordRank } from "../src/utils/wordRank.js";
import { parseRankList } from "./import-language-reactor-ranks.mjs";

const now = new Date("2026-11-14T12:00:00Z");
const cards = createBundledCards(now);
const words = cards.filter((card) => card.id.startsWith(LANGUAGE_REACTOR_PREFIX) && !card.cardType);
const expectedBands = ["Rank 101-200", "Rank 201-300", "Rank 301-500", "Rank 501-700", "Rank 701-1,000",
  "Rank 1,001-1,500", "Rank 1,501-2,000", "Rank 2,001-2,500"];

test("all 98 supplied ranks are attached once, including inflected and reflexive saved words", () => {
  assert.equal(ranks.length, 98);
  assert.equal(words.filter((card) => card.frequencyRank).length, 98);
  assert.equal(cards.filter((card) => card.frequencyRank).length, 294);
  assert.deepEqual(expectedBands.map((band) => words.filter((card) => card.category === band).length), [7, 5, 10, 11, 17, 20, 14, 14]);
  for (const row of ranks) {
    const source = words.filter((card) => card.frequencyRank === row.rank);
    assert.equal(source.length, 1, row.word);
    assert.equal(source[0].category, row.category);
    for (const child of cards.filter((card) => card.sourceCardId === source[0].id)) {
      assert.equal(child.frequencyRank, row.rank);
      assert.equal(child.category, row.category + (child.typingKind === "sentence" ? " Sentences" : ""));
    }
  }
  for (const [form, rank] of [["erlebt", 659], ["Gleiche", 143], ["Reine", 196], ["gefreut", 646], ["kümmere", 807]]) {
    assert.equal(words.find((card) => card.germanWord === form)?.frequencyRank, rank, form);
  }
  for (const card of words.filter((card) => !card.frequencyRank)) {
    assert.equal(card.category, rows.find((row) => row.source === card.source).category);
  }
});

test("categorization leaves all 1615 existing card IDs intact and preserves exact source text", () => {
  assert.equal(cards.length, 1615);
  assert.equal(createHash("sha256").update(JSON.stringify(cards.map((card) => card.id))).digest("hex"),
    "ad3fd7b1f28be2fc0946b6ecd8bef2a30c36882fab0d54c4d0d0b926ef1a03bd");
  for (const word of words) {
    const original = rows.find((row) => row.source === word.source);
    for (const key of ["germanWord", "englishMeaning", "exampleGerman", "exampleEnglish"]) assert.equal(word[key], original[key]);
  }
});

test("existing unranked snapshots receive rank categories without losing progress or deleted IDs", () => {
  const originalBySource = new Map(rows.map((row) => [row.source, row]));
  const saved = cards.map(({ frequencyRank, ...card }) => {
    const original = originalBySource.get(card.source);
    return original ? { ...card, category: original.category + (card.typingKind === "sentence" ? " Sentences" : "") } : card;
  });
  const marker = saved.find((card) => card.germanWord === "erlebt" && !card.cardType);
  Object.assign(marker, { favorite: true, reviewCount: 9, dueDate: "2027-04-01T12:00:00.000Z", frequencyRank: 999999 });
  const deleted = words.find((card) => card.germanWord === "gar");
  const removed = [deleted.id, ...cards.filter((card) => card.sourceCardId === deleted.id).map((card) => card.id)];
  const merged = mergeBundledCards(cards, saved, removed, now);
  const updated = merged.find((card) => card.id === marker.id);
  assert.equal(updated.frequencyRank, 659, "the supplied rank replaces stale content metadata");
  assert.equal(updated.category, "Rank 501-700");
  for (const key of ["favorite", "reviewCount", "dueDate"]) assert.equal(updated[key], marker[key]);
  assert(removed.every((id) => !merged.some((card) => card.id === id)));
  assert.deepEqual(mergeBundledCards(cards, merged, removed, now), merged);
  assert.equal(resetCardProgress(updated, now).frequencyRank, 659);
});

test("rank bands are ordered numerically and exact ranks are searchable and available to previews", () => {
  assert.deepEqual([...expectedBands].reverse().sort(compareCategoryNames), expectedBands);
  const categories = getDeckScopeTree(cards).decks.find((deck) => deck.label === LANGUAGE_REACTOR_DECK_NAME).categories.map((category) => category.label);
  assert.deepEqual(categories.slice(0, 16), expectedBands.flatMap((band) => [band, band + " Sentences"]));
  const example = words.find((card) => card.frequencyRank === 1447);
  assert.equal(formatWordRank(example.frequencyRank), "Rank #1,447");
  assert(cardMatchesSearch(example, "1447"));
  assert(cardMatchesSearch(example, "1,447"));
  assert.equal(getCardPreview(example).frequencyRank, 1447);
  assert.equal(formatWordRank(null), "");
  assert.equal(formatWordRank(0), "");
});

test("pasted lists accept empty contexts, comma-separated ranks, and a complete last row without a dash", () => {
  const input = "rank 1,001 \u2013 1,500\n2\nWord\tTranslation\trank\tContext\tStage\tSource\nA\t\t\nangeblich\nallegedly, supposedly\t1,447\t\nEin Beispiel.\n-\nErgebnis\nresult\t1,020\t\t";
  const parsed = parseRankList(input);
  assert.equal(parsed.length, 2);
  assert.equal(parsed[0].rank, 1447);
  assert.equal(parsed[1].context, "");
  assert.equal(parsed[1].category, "Rank 1,001-1,500");
  assert.throws(() => parseRankList(input.replace("1,447", "9,999")), /outside/);
  assert.throws(() => parseRankList(input.replace("\n2\n", "\n3\n")), /Word count/);
});
