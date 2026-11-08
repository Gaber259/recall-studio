import { RATING, createSchedulingFields } from "./fsrsScheduler.js";
import { getRecallProgress, TYPED_RECALL_TARGET } from "./recallProgress.js";

export const VOCABULARY_HEADERS = [
  "deckName",
  "category",
  "germanWord",
  "article",
  "plural",
  "englishMeaning",
  "wordType",
  "exampleGerman",
  "exampleEnglish",
  "pastForm",
  "perfectForm",
  "notes",
  "source",
];

export const DUPLICATE_ACTION = {
  SKIP: "skip",
  REPLACE: "replace",
  IMPORT_ANYWAY: "import-anyway",
  CANCEL: "cancel",
};

export const TEMPLATE_CSV = VOCABULARY_HEADERS.join(",") +
  "\nGoethe A2,School,Prufung,die,die Prufungen,exam / test,Noun,Ich habe morgen eine Prufung.,I have an exam tomorrow.,,,,Goethe A2 list";

const HEADER_ALIASES = {
  deck: "deckName",
  deckname: "deckName",
  decktitle: "deckName",
  category: "category",
  germanword: "germanWord",
  german: "germanWord",
  word: "germanWord",
  artikel: "article",
  article: "article",
  plural: "plural",
  englishmeaning: "englishMeaning",
  english: "englishMeaning",
  meaningenglish: "englishMeaning",
  wordtype: "wordType",
  type: "wordType",
  examplegerman: "exampleGerman",
  germanexample: "exampleGerman",
  exampleenglish: "exampleEnglish",
  englishexample: "exampleEnglish",
  pastform: "pastForm",
  past: "pastForm",
  perfectform: "perfectForm",
  perfect: "perfectForm",
  notes: "notes",
  note: "notes",
  source: "source",
  origin: "source",
};

function cleanValue(value) {
  if (value == null) return "";
  return String(value).trim();
}

function normalizeHeader(header) {
  return cleanValue(header).toLowerCase().replace(/[^a-z0-9]/g, "");
}

function canonicalHeader(header) {
  return HEADER_ALIASES[normalizeHeader(header)] || null;
}

function normalizeDuplicatePart(value) {
  return cleanValue(value).toLocaleLowerCase().replace(/\s+/g, " ");
}

export function getDuplicateKey(cardOrRow) {
  if (cardOrRow.cardType === "typing") {
    const expected = normalizeDuplicatePart(cardOrRow.expectedAnswer);
    const prompt = normalizeDuplicatePart(cardOrRow.promptSentence);
    return expected ? "typing|" + expected + "|" + prompt : "";
  }
  const word = normalizeDuplicatePart(cardOrRow.germanWord);
  if (!word) return "";
  return normalizeDuplicatePart(cardOrRow.article) + "|" + word;
}

export function createTemplateDownloadUrl() {
  return "data:text/csv;charset=utf-8," + encodeURIComponent(TEMPLATE_CSV);
}

export function parseCsvText(text) {
  const rows = [];
  let row = [];
  let value = "";
  let inQuotes = false;

  for (let index = 0; index < text.length; index += 1) {
    const char = text[index];
    const next = text[index + 1];

    if (char === '"' && inQuotes && next === '"') {
      value += '"';
      index += 1;
    } else if (char === '"') {
      inQuotes = !inQuotes;
    } else if (char === "," && !inQuotes) {
      row.push(value);
      value = "";
    } else if ((char === "\n" || char === "\r") && !inQuotes) {
      if (char === "\r" && next === "\n") index += 1;
      row.push(value);
      if (row.some((cell) => cleanValue(cell))) rows.push(row);
      row = [];
      value = "";
    } else {
      value += char;
    }
  }

  row.push(value);
  if (row.some((cell) => cleanValue(cell))) rows.push(row);
  return rows;
}

export function tableToObjects(table) {
  if (!table.length) return [];
  const headers = table[0].map(canonicalHeader);
  return table.slice(1).map((row) => {
    const output = {};
    row.forEach((value, index) => {
      const key = headers[index];
      if (key) output[key] = cleanValue(value);
    });
    return output;
  });
}

function objectRowsToCanonicalRows(rows) {
  return rows.map((row) => {
    const output = {};
    Object.entries(row).forEach(([header, value]) => {
      const key = canonicalHeader(header);
      if (key) output[key] = cleanValue(value);
    });
    return output;
  });
}

export function normalizeVocabularyRow(row = {}) {
  const normalized = {};
  VOCABULARY_HEADERS.forEach((key) => {
    normalized[key] = cleanValue(row[key]);
  });
  normalized.category = normalized.category || "Imported Words";
  normalized.deckName = normalized.deckName || "Imported Deck";
  return normalized;
}

export function validateVocabularyRow(row) {
  const normalized = normalizeVocabularyRow(row);
  const errors = [];
  if (!normalized.germanWord) errors.push("Missing germanWord");
  if (!normalized.englishMeaning) {
    errors.push("Missing englishMeaning");
  }
  return { valid: errors.length === 0, errors, row: normalized };
}

export function generateGermanSide(row) {
  const title = [row.article, row.germanWord].filter(Boolean).join(" ") || row.germanWord;
  const lines = [title];
  if (row.plural) lines.push("Plural: " + row.plural);
  if (row.wordType) lines.push("Type: " + row.wordType);
  if (row.pastForm) lines.push("Past: " + row.pastForm);
  if (row.perfectForm) lines.push("Perfect: " + row.perfectForm);
  if (row.exampleGerman) lines.push("Example:\n" + row.exampleGerman);
  return lines.join("\n\n");
}

export function generateMeaningSide(row) {
  const lines = [];
  if (row.englishMeaning) lines.push("English: " + row.englishMeaning);
  if (row.notes) lines.push("Notes: " + row.notes);
  if (row.exampleEnglish) lines.push("Example:\n" + row.exampleEnglish);
  return lines.join("\n\n");
}

export function createVocabularyCard(row, now = new Date(), idFactory = generateUniqueId) {
  const normalized = normalizeVocabularyRow(row);
  return {
    id: idFactory(normalized),
    category: normalized.category,
    question: generateGermanSide(normalized),
    answer: generateMeaningSide(normalized),
    ...normalized,
    imported: true,
    importedAt: now.toISOString(),
    favorite: false,
    ...createSchedulingFields(now),
    studyDirection: "forward",
    directionStats: { forwardEasy: false, reverseUnlocked: false, reverseEasy: false },
    typedCardId: null,
    typedUnlocked: false,
    typedMastered: false,
  };
}

export function createTypingWordCard(row, sourceCardId, now = new Date(), idFactory = generateUniqueId) {
  const normalized = normalizeVocabularyRow(row);
  const promptSentence = normalized.englishMeaning;
  const expectedAnswer = [normalized.article, normalized.germanWord].filter(Boolean).join(" ") || normalized.germanWord;

  return {
    id: idFactory({ ...normalized, germanWord: "typed-" + expectedAnswer, cardType: "typing" }),
    ...normalized,
    category: normalized.category,
    question: promptSentence,
    answer: expectedAnswer,
    cardType: "typing",
    typingKind: "word",
    sourceCardId,
    promptSentence,
    expectedAnswer,
    typingPromptLabel: normalized.wordType === "Sentence" ? "Type the German sentence" : "Type the German word",
    imported: true,
    importedAt: now.toISOString(),
    favorite: false,
    typedUnlocked: false,
    typedMastered: false,
    ...createSchedulingFields(now),
  };
}

function sentenceBaseCategory(card) {
  return String(card.category || "").replace(/\s+Sentences$/i, "");
}

function sourceHasEasyReview(card) {
  return Boolean(
    card?.directionStats?.forwardEasy ||
      card?.directionStats?.reverseEasy ||
      card?.lastRating === RATING.EASY
  );
}

function findSentenceSourceCard(sentenceCard, sourceCards) {
  return sourceCards.find((sourceCard) => (
    sourceCard.deckName === sentenceCard.deckName &&
    sourceCard.category === sentenceBaseCategory(sentenceCard) &&
    sourceCard.germanWord === sentenceCard.germanWord &&
    (sourceCard.article || "") === (sentenceCard.article || "") &&
    (!sentenceCard.exampleGerman || sourceCard.exampleGerman === sentenceCard.exampleGerman) &&
    (!sentenceCard.exampleEnglish || sourceCard.exampleEnglish === sentenceCard.exampleEnglish)
  )) || null;
}

export function ensureTypedWordCards(cards, now = new Date()) {
  const isoNow = now.toISOString();
  const existingIds = new Set(cards.map((card) => card.id));
  const typingBySourceId = new Map();
  const typingByDuplicateKey = new Map();
  const additions = [];

  cards.forEach((card) => {
    if (card.cardType === "typing" && card.typingKind === "word") {
      if (card.sourceCardId) typingBySourceId.set(card.sourceCardId, card);
      typingByDuplicateKey.set(card.sourceCardId + "|" + getDuplicateKey(card), card);
    }
  });

  const repairedCards = cards.map((card) => {
    if (!card.imported || !card.germanWord || card.cardType) return card;
    const recallProgress = getRecallProgress(card);
    const shouldUnlockTyped = recallProgress.stage === "typed";

    let typedCard = card.typedCardId ? cards.find((item) => item.id === card.typedCardId) : null;
    if (typedCard?.sourceCardId !== card.id || typedCard?.typingKind !== "word") typedCard = null;
    if (!typedCard) typedCard = typingBySourceId.get(card.id) || null;

    if (!typedCard) {
      const candidateId = existingIds.has(card.id + "-typed")
        ? card.id + "-typed-" + String(existingIds.size + additions.length + 1)
        : card.id + "-typed";
      const candidate = createTypingWordCard(card, card.id, now, () => candidateId);
      const duplicate = typingByDuplicateKey.get(card.id + "|" + getDuplicateKey(candidate));
      typedCard = duplicate || candidate;

      if (!duplicate) {
        existingIds.add(candidate.id);
        typingBySourceId.set(card.id, candidate);
        typingByDuplicateKey.set(card.id + "|" + getDuplicateKey(candidate), candidate);
        additions.push(candidate);
      }
    }

    return {
      ...card,
      typedCardId: typedCard.id,
      typedUnlocked: shouldUnlockTyped,
      typedMastered: false,
      recallProgress,
    };
  });

  const sourceById = new Map(repairedCards
    .filter((card) => card.imported && card.germanWord && !card.cardType)
    .map((card) => [card.id, card]));

  const sourceCards = Array.from(sourceById.values());

  return [...repairedCards, ...additions].map((card) => {
    if (card.cardType !== "typing") return card;
    const recallProgress = getRecallProgress(card);
    card = { ...card, recallProgress, typedMastered: recallProgress.typedCorrect >= TYPED_RECALL_TARGET };

    if (card.typingKind === "word" && card.sourceCardId) {
      const sourceCard = sourceById.get(card.sourceCardId);
      if (!sourceCard) return card;
      const typedUnlocked = Boolean(card.typedUnlocked || sourceCard.typedUnlocked);
      return {
        ...card,
        sourceCardId: sourceCard.id,
        typedUnlocked,
        dueDate: typedUnlocked && !card.typedUnlocked ? isoNow : card.dueDate,
        updatedAt: typedUnlocked && !card.typedUnlocked ? isoNow : card.updatedAt,
      };
    }

    if (card.typingKind === "sentence") {
      const sourceCard = card.sourceCardId ? sourceById.get(card.sourceCardId) : findSentenceSourceCard(card, sourceCards);
      const sourceTypedCard = sourceCard ? typingBySourceId.get(sourceCard.id) : null;
      const typedUnlocked = Boolean(
        sourceCard &&
          (sourceHasEasyReview(sourceCard) || sourceTypedCard?.typedMastered || sourceTypedCard?.lastRating === RATING.EASY)
      );
      return {
        ...card,
        sourceCardId: sourceCard?.id || card.sourceCardId || null,
        typedUnlocked,
        dueDate: typedUnlocked && !card.typedUnlocked ? isoNow : card.dueDate,
        updatedAt: typedUnlocked !== Boolean(card.typedUnlocked) ? isoNow : card.updatedAt,
      };
    }

    return card;
  });
}

export function createTypingSentenceCard(row, sourceCardId = null, now = new Date(), idFactory = generateUniqueId) {
  const normalized = normalizeVocabularyRow(row);
  if (!normalized.exampleGerman || !normalized.exampleEnglish) return null;
  const promptSentence = normalized.exampleEnglish;
  const expectedAnswer = normalized.exampleGerman;

  return {
    id: idFactory({ ...normalized, germanWord: "sentence-" + expectedAnswer, cardType: "typing" }),
    ...normalized,
    category: normalized.category + " Sentences",
    question: promptSentence,
    answer: expectedAnswer,
    cardType: "typing",
    typingKind: "sentence",
    sourceCardId,
    promptSentence,
    expectedAnswer,
    typingPromptLabel: "Type the German sentence",
    imported: true,
    importedAt: now.toISOString(),
    favorite: false,
    typedUnlocked: false,
    typedMastered: false,
    ...createSchedulingFields(now),
  };
}

export function generateUniqueId(row = {}) {
  const word = normalizeDuplicatePart(row.germanWord || "word").replace(/[^a-z0-9\u0600-\u06ff]+/gi, "-").replace(/^-|-$/g, "");
  return "imported-" + (word || "word") + "-" + Date.now().toString(36) + "-" + Math.random().toString(36).slice(2, 8);
}

function defaultDeckNameFromFile(file) {
  const baseName = file?.name ? file.name.replace(/\.(xlsx|xls|csv)$/i, "") : "";
  return cleanValue(baseName) || "Imported Deck";
}

function applyDefaultDeckName(rows, deckName) {
  return rows.map((row) => ({
    ...row,
    deckName: row.deckName || deckName,
  }));
}

export function findDuplicateMap(existingCards) {
  const duplicates = new Map();
  existingCards.forEach((card) => {
    const key = getDuplicateKey(card);
    if (key) duplicates.set(key, card);
  });
  return duplicates;
}

export function buildImportPreview(rows, existingCards = [], options = {}) {
  const now = options.now || new Date();
  const duplicateMap = findDuplicateMap(existingCards);
  const validCards = [];
  const invalidRows = [];
  const duplicates = [];

  rows.forEach((rawRow, index) => {
    const result = validateVocabularyRow(rawRow);
    if (!result.valid) {
      invalidRows.push({ rowNumber: index + 2, errors: result.errors, row: result.row });
      return;
    }

    const vocabularyCard = createVocabularyCard(result.row, now, options.idFactory);
    const typingWordCard = createTypingWordCard(result.row, vocabularyCard.id, now, options.idFactory);
    const linkedVocabularyCard = { ...vocabularyCard, typedCardId: typingWordCard.id };
    const candidateCards = [
      linkedVocabularyCard,
      typingWordCard,
      createTypingSentenceCard(result.row, vocabularyCard.id, now, options.idFactory),
    ].filter(Boolean);

    candidateCards.forEach((card) => {
      const duplicateKey = getDuplicateKey(card);
      if (duplicateMap.has(duplicateKey)) {
        duplicates.push({ card, existingCard: duplicateMap.get(duplicateKey), duplicateKey });
      }
      validCards.push({ ...card, duplicateKey });
    });
  });

  const categoriesFound = new Set(validCards.map((card) => card.category));
  return {
    cardsFound: rows.length,
    validCount: validCards.length,
    invalidCount: invalidRows.length,
    duplicateCount: duplicates.length,
    categoriesFound: categoriesFound.size,
    validCards,
    invalidRows,
    duplicates,
    previewRows: validCards.slice(0, 5).map((card) => ({
      deckName: card.deckName,
      germanWord: card.germanWord,
      article: card.article,
      meaning: card.englishMeaning,
      category: card.category,
    })),
  };
}

export function applyVocabularyImport(existingCards, preview, duplicateAction = DUPLICATE_ACTION.SKIP) {
  if (!preview || duplicateAction === DUPLICATE_ACTION.CANCEL) {
    return { cards: existingCards, importedCount: 0, skippedCount: 0, replacedCount: 0, cancelled: true };
  }

  const duplicateKeys = new Set(preview.duplicates.map((item) => item.duplicateKey));
  const replacementKeys = duplicateAction === DUPLICATE_ACTION.REPLACE ? duplicateKeys : new Set();
  const cardsWithoutReplaced = existingCards.filter((card) => !replacementKeys.has(getDuplicateKey(card)));
  const cardsToImport = preview.validCards.filter((card) => {
    if (!duplicateKeys.has(card.duplicateKey)) return true;
    return duplicateAction === DUPLICATE_ACTION.REPLACE || duplicateAction === DUPLICATE_ACTION.IMPORT_ANYWAY;
  });

  return {
    cards: [...cardsWithoutReplaced, ...cardsToImport],
    importedCount: cardsToImport.length,
    skippedCount: duplicateAction === DUPLICATE_ACTION.SKIP ? preview.duplicateCount : 0,
    replacedCount: duplicateAction === DUPLICATE_ACTION.REPLACE ? preview.duplicateCount : 0,
    cancelled: false,
  };
}

async function readFileAsText(file) {
  return await file.text();
}

async function readFileAsArrayBuffer(file) {
  return await file.arrayBuffer();
}

export async function parseVocabularyFile(file, existingCards = [], options = {}) {
  if (!file) throw new Error("Please choose a file first.");
  const name = file.name.toLowerCase();
  const defaultDeckName = options.defaultDeckName || defaultDeckNameFromFile(file);
  let rows = [];

  if (name.endsWith(".csv")) {
    rows = tableToObjects(parseCsvText(await readFileAsText(file)));
  } else if (name.endsWith(".xlsx") || name.endsWith(".xls")) {
    const XLSX = options.xlsx || (await import("xlsx"));
    const workbook = XLSX.read(await readFileAsArrayBuffer(file), { type: "array" });
    const sheetName = workbook.SheetNames[0];
    if (!sheetName) throw new Error("The workbook does not contain a sheet.");
    rows = objectRowsToCanonicalRows(XLSX.utils.sheet_to_json(workbook.Sheets[sheetName], { defval: "" }));
  } else {
    throw new Error("Unsupported file type. Please attach .xlsx, .xls, or .csv.");
  }

  rows = applyDefaultDeckName(rows, defaultDeckName);
  return buildImportPreview(rows, existingCards, options);
}
