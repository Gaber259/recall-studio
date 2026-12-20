import test from "node:test";
import assert from "node:assert/strict";
import * as XLSX from "xlsx";
import { parseVocabularyFile } from "../src/utils/excelImporter.js";

test("Excel import maps reordered headers and links the word to both typing formats", async () => {
  const row = {
    englishMeaning: "door", exampleEnglish: "The door is open.",
    germanWord: "Tür", article: "die", exampleGerman: "Die Tür ist offen.",
    category: "Home", wordType: "Noun",
  };
  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(workbook, XLSX.utils.json_to_sheet([row]), "Words");
  const bytes = XLSX.write(workbook, { type: "array", bookType: "xlsx" });
  const { validCards } = await parseVocabularyFile(new File([bytes], "Home.xlsx"));
  const word = validCards.find(card => !card.cardType);
  assert.equal(word.germanWord, row.germanWord);
  assert.equal(word.exampleEnglish, row.exampleEnglish);
  assert.equal(word.exampleGerman, row.exampleGerman);
  assert.deepEqual(validCards.filter(card => card.sourceCardId === word.id)
    .map(card => card.typingKind).sort(), ["sentence", "word"]);
});
