import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import fs from "node:fs/promises";
import { fileURLToPath } from "node:url";
import path from "node:path";
import XLSX from "xlsx";

const DECK_NAME = "Language Reactor - 14 Nov 2026";
const PREFIX = "preloaded-lln-2026-11-14";
const OUTPUT = new URL("../src/data/languageReactorRows.js", import.meta.url);
const REQUIRED_HEADERS = ["Item key", "Item type", "Subtitle", "Translation", "Word", "Lemma",
  "Part of speech", "Word definition", "Source", "Language", "Translation language", "Video title", "Subtitle index"];
const WORD_TYPES = { Noun: "Noun", Verb: "Verb", Adj: "Adjective", Adv: "Adverb", Propn: "Proper noun",
  Adp: "Preposition", Sconj: "Subordinating conjunction", Cconj: "Coordinating conjunction", Det: "Determiner", Pron: "Pronoun" };
const text = (value) => String(value ?? "").trim();

export function mapLanguageReactorRows(records, filename) {
  const seen = new Set();
  return records.map((row, index) => {
    const label = "Spreadsheet row " + (index + 2);
    for (const field of REQUIRED_HEADERS) assert(Object.hasOwn(row, field), label + ": missing column " + field);
    assert(["Word", "Phrase"].includes(row["Item type"]), label + ": unsupported item type");
    assert.equal(row.Language, "de", label + ": expected German");
    assert.equal(row["Translation language"], "en", label + ": expected English translations");
    assert(text(row["Item key"]) && !seen.has(row["Item key"]), label + ": missing or repeated item key");
    seen.add(row["Item key"]);
    const phrase = row["Item type"] === "Phrase";
    const germanWord = text(phrase ? row.Subtitle : row.Word);
    const englishMeaning = text(phrase ? row.Translation : row["Word definition"]);
    assert(germanWord && englishMeaning && text(row.Subtitle) && text(row.Translation), label + ": incomplete translation pair");
    return {
      deckName: DECK_NAME,
      category: text(row["Video title"]) || text(row.Source) || "Saved items",
      germanWord,
      englishMeaning,
      wordType: phrase ? "Sentence" : WORD_TYPES[row["Part of speech"]] || text(row["Part of speech"]),
      // Phrases already are full prompts; do not create a duplicate example card.
      exampleGerman: phrase ? "" : text(row.Subtitle),
      exampleEnglish: phrase ? "" : text(row.Translation),
      notes: !phrase && text(row.Lemma) !== germanWord ? "Dictionary form: " + text(row.Lemma) : "",
      source: ["Language Reactor", filename, text(row.Source), text(row["Video title"]),
        row["Subtitle index"] !== "" ? "Subtitle " + text(row["Subtitle index"]) : "", text(row["Item key"])].filter(Boolean).join(" | "),
    };
  });
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const filename = process.argv[2];
  assert(filename, "Usage: node scripts/import-language-reactor.mjs <export.xlsx> [--check]");
  const bytes = await fs.readFile(filename);
  const workbook = XLSX.read(bytes, { type: "buffer" });
  assert(workbook.Sheets["Saved Items"], "The export needs a Saved Items worksheet");
  const records = XLSX.utils.sheet_to_json(workbook.Sheets["Saved Items"], { defval: "" });
  const rows = mapLanguageReactorRows(records, path.basename(filename));
  assert.equal(rows.length, 202, "This bundled release should contain all 202 exported items");
  const sha256 = createHash("sha256").update(bytes).digest("hex");
  const output = "// Generated from the supplied Language Reactor export.\n"
    + "export const LANGUAGE_REACTOR_DECK_NAME = " + JSON.stringify(DECK_NAME) + ";\n"
    + "export const LANGUAGE_REACTOR_PREFIX = " + JSON.stringify(PREFIX) + ";\n"
    + "export const LANGUAGE_REACTOR_SOURCE_SHA256 = " + JSON.stringify(sha256) + ";\n\n"
    + "export default " + JSON.stringify(rows, null, 2) + ";\n";
  if (process.argv.includes("--check")) assert.equal(await fs.readFile(OUTPUT, "utf8"), output, "Bundled rows must match the spreadsheet");
  else await fs.writeFile(OUTPUT, output);
  console.log((process.argv.includes("--check") ? "Verified " : "Generated ") + rows.length + " items in " + DECK_NAME);
}
