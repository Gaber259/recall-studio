import assert from "node:assert/strict";
import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const output = new URL("../src/data/languageReactorRanks.js", import.meta.url);
const number = (value) => Number(value.replaceAll(",", ""));
const format = (value) => value.toLocaleString("en-US");

export function parseRankList(text) {
  const lines = text.split(/\r?\n/).map((line) => line.trim()).filter(Boolean);
  const groups = [];
  const rows = [];
  let group;
  for (let i = 0; i < lines.length; i += 1) {
    const heading = lines[i].match(/^rank\s+([\d,]+)\s*[-\u2013\u2014]\s*([\d,]+)$/i);
    if (heading) {
      const min = number(heading[1]), max = number(heading[2]);
      assert(min > 0 && min <= max && /^\d+$/.test(lines[i + 1]), "Invalid rank group");
      group = { min, max, count: Number(lines[i + 1]), rows: 0 };
      groups.push(group);
      continue;
    }
    const fields = lines[i].match(/^([^\t]+)\t([\d,]+)(?:\t.*)?$/);
    if (!fields) continue;
    assert(group, "A word must follow a rank heading");
    const rank = number(fields[2]);
    const word = lines[i - 1];
    assert(word && !word.includes("\t"), "Missing word before rank " + rank);
    assert(Number.isSafeInteger(rank) && rank >= group.min && rank <= group.max, "Rank outside its supplied group");
    const context = [];
    let next = i + 1;
    for (; next < lines.length && lines[next] !== "-"; next += 1) {
      assert(!/^rank\s/i.test(lines[next]) && !lines[next].includes("\t"), "Missing row terminator for " + word);
      context.push(lines[next]);
    }
    assert(lines[next] === "-" || next === lines.length, "Incomplete row for " + word);
    rows.push({ word, translation: fields[1], rank,
      category: "Rank " + format(group.min) + "-" + format(group.max), context: context.join("\n") });
    group.rows += 1;
    i = next;
  }
  assert(groups.length, "No rank groups found");
  for (const { min, count, rows } of groups) assert.equal(rows, count, "Word count for rank group " + min);
  return rows;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const filenames = process.argv.slice(2).filter((arg) => arg !== "--check");
  assert(filenames.length, "Usage: node scripts/import-language-reactor-ranks.mjs <list.txt> ... [--check]");
  const rows = [];
  for (const filename of filenames) rows.push(...parseRankList(await fs.readFile(filename, "utf8")));
  assert.equal(new Set(rows.map((row) => row.word.normalize("NFC").toLowerCase())).size, rows.length, "Repeated ranked words");
  const text = "// Ranks and contexts supplied by the user; no ranks are inferred.\nexport default " + JSON.stringify(rows, null, 2) + ";\n";
  if (process.argv.includes("--check")) assert.equal(await fs.readFile(output, "utf8"), text);
  else await fs.writeFile(output, text);
  console.log((process.argv.includes("--check") ? "Verified " : "Imported ") + rows.length + " ranked words");
}
