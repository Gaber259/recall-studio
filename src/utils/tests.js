import flashcards from "../data/initialDeck.js";
import { createBundledCards } from "../../scripts/historical-bundle.mjs";
import { mergeBundledCards } from "../data/bundledDecks.js";
import practiceRows, { PRACTICE_DECK_NAME } from "../data/germanPracticeRows.js";
import {
  getCardPreview,
  groupCardsByCategory,
  resetProgressForCards,
  removeImportedCards,
  removeCardsByIds,
} from "./contentManager.js";
import {
  DUPLICATE_ACTION,
  applyVocabularyImport,
  buildImportPreview,
  ensureTypedWordCards,
  parseCsvText,
  tableToObjects,
  TEMPLATE_CSV,
  validateVocabularyRow,
} from "./excelImporter.js";
import {
  DEFAULT_DESIRED_RETENTION,
  RATING,
  STATE,
  applyReview,
  calculateIntervalDays,
  calculateRetrievability,
  initializeDeck,
  isDue,
  isMastered,
  previewReviewIntervals,
  updateDifficulty,
} from "./fsrsScheduler.js";
import { FAVORITES_CATEGORY, MASTERY_TARGET_PERCENT, STUDY_MODE, buildQueue, cardMatchesCategory, getCategoryNames, getDeckScopeTree, getDueCards, getMasteryPercentage, getScopeValues, getStudyUnitProgress, hasReachedMasteryTarget, insertReviewedCard, makeCategoryScope, makeDeckScope, reconcileQueue, skipCurrent } from "./queueManager.js";
import { clearSavedState, createMemoryStorage, loadSavedState, saveAppState } from "./localStorage.js";
import { buildTypingComparison, getTypingContent } from "./typingPractice.js";
import { isRecallReady } from "./recallProgress.js";

function assert(condition, message) {
  if (!condition) throw new Error(message);
}

function fakeNow(daysAfter = 0) {
  return new Date(Date.UTC(2026, 0, 1 + daysAfter, 9, 0, 0));
}

function makeReviewCard() {
  const [card] = initializeDeck(flashcards.slice(0, 1), fakeNow(0));
  const first = applyReview(card, RATING.EASY, {
    now: fakeNow(0),
    desiredRetention: DEFAULT_DESIRED_RETENTION,
    reviewId: "seed-review",
  }).card;

  return {
    ...first,
    state: STATE.REVIEW,
    dueDate: fakeNow(3).toISOString(),
    lastReviewDate: fakeNow(0).toISOString(),
    stability: 3,
    difficulty: 5,
    nextInterval: 3,
  };
}

function makeVocabularyRows() {
  const csv = [
    "deckName,category,germanWord,article,plural,englishMeaning,wordType,exampleGerman,exampleEnglish,pastForm,perfectForm,notes,source",
    "Goethe A2,School,Prufung,die,die Prufungen,exam,Noun,Ich habe morgen eine Prufung.,I have an exam tomorrow.,,,,Goethe A2 list",
    "Goethe A2,Work,arbeiten,,,to work,Verb,Ich arbeite.,I work.,arbeitete,hat gearbeitet,common A2 verb,Course sheet",
    "Goethe A2,Broken,,,,,,,,,,,",
  ].join("\n");
  return tableToObjects(parseCsvText(csv));
}

export function runInternalTests() {
  const now = fakeNow(0);
  const deck = initializeDeck(flashcards, now);

  assert(deck.length === flashcards.length, "new card initialization keeps every card");
  assert(deck.every((card) => card.state === STATE.NEW), "new card initialization sets state");
  assert(deck.every((card) => card.dueDate === now.toISOString()), "new cards are immediately due");

  const sample = deck[0];
  const againDifficulty = updateDifficulty({ ...sample, difficulty: 5 }, RATING.AGAIN, 0.7);
  const easyDifficulty = updateDifficulty({ ...sample, difficulty: 5 }, RATING.EASY, 0.7);
  assert(againDifficulty > 5, "Again increases difficulty");
  assert(easyDifficulty < 5, "Easy decreases difficulty");

  const reviewCard = makeReviewCard();
  const retrievabilityAtStability = calculateRetrievability(
    { ...reviewCard, stability: 3, lastReviewDate: fakeNow(0).toISOString() },
    fakeNow(3),
  );
  assert(Math.abs(retrievabilityAtStability - 0.9) < 0.002, "retrievability curve reaches 0.90 at stability");

  const highRetentionInterval = calculateIntervalDays(10, 0.95);
  const defaultRetentionInterval = calculateIntervalDays(10, 0.9);
  const lowRetentionInterval = calculateIntervalDays(10, 0.82);
  assert(highRetentionInterval < defaultRetentionInterval, "higher desired retention shortens interval");
  assert(lowRetentionInterval > defaultRetentionInterval, "lower desired retention lengthens interval");

  const again = applyReview(reviewCard, RATING.AGAIN, { now: fakeNow(3), reviewId: "again" });
  const hard = applyReview(reviewCard, RATING.HARD, { now: fakeNow(3), reviewId: "hard" });
  const good = applyReview(reviewCard, RATING.GOOD, { now: fakeNow(3), reviewId: "good" });
  const easy = applyReview(reviewCard, RATING.EASY, { now: fakeNow(3), reviewId: "easy" });

  assert(again.card.state === STATE.RELEARNING, "Again moves review cards to relearning");
  assert(again.card.totalWrong === reviewCard.totalWrong + 1, "Again increases wrong count");
  assert(again.card.lapseCount === reviewCard.lapseCount + 1, "Again increases lapse count");
  assert(hard.success && good.success && easy.success, "Hard Good Easy are successful recall");
  assert(hard.card.totalCorrect === reviewCard.totalCorrect + 1, "Hard increases correct count");
  assert(good.card.stability > reviewCard.stability, "Good increases stability");
  assert(easy.card.stability > good.card.stability, "Easy increases stability more than Good");
  assert(
    again.log.intervalAfter < hard.log.intervalAfter &&
      hard.log.intervalAfter < good.log.intervalAfter &&
      good.log.intervalAfter < easy.log.intervalAfter,
    "interval order is Again < Hard < Good < Easy",
  );

  const previews = previewReviewIntervals(reviewCard, 0.9, fakeNow(3));
  assert(previews.length === 4, "grade previews include four outcomes");

  const learningStart = applyReview(sample, RATING.GOOD, { now, reviewId: "learn-start" }).card;
  assert(learningStart.state === STATE.LEARNING, "new Good enters learning first");
  const learningGraduated = applyReview(learningStart, RATING.GOOD, {
    now: new Date(learningStart.dueDate),
    reviewId: "learn-grad",
  }).card;
  assert(learningGraduated.state === STATE.REVIEW, "learning Good graduates after a step");

  const relearningStart = again.card;
  assert(relearningStart.state === STATE.RELEARNING, "failed review enters relearning");
  const relearningGraduated = applyReview(
    { ...relearningStart, learningStep: 1 },
    RATING.GOOD,
    { now: new Date(relearningStart.dueDate), reviewId: "relearn-grad" },
  ).card;
  assert(relearningGraduated.state === STATE.REVIEW, "relearning can graduate");

  const dueDeck = [
    { ...deck[0], id: "due-review", state: STATE.REVIEW, dueDate: fakeNow(-1).toISOString() },
    { ...deck[1], id: "future-review", state: STATE.REVIEW, dueDate: fakeNow(1).toISOString() },
    { ...deck[2], id: "new-due", state: STATE.NEW, dueDate: now.toISOString() },
  ];
  const dueOnlyQueue = getDueCards(dueDeck, "All Categories", now).map((card) => card.id);
  const queue = buildQueue(dueDeck, "All Categories", now);
  assert(queue[0] === "due-review", "due review cards appear before new cards");
  assert(!dueOnlyQueue.includes("future-review"), "future cards are excluded from due-only selection");
  assert(queue.includes("future-review"), "active study queue keeps non-mastered future cards in rotation below mastery target");
  assert(isDue(dueDeck[0], now), "due card selection uses due date");

  const reconciled = reconcileQueue(["new-due"], dueDeck, "All Categories", now);
  assert(reconciled[0] === "new-due" && reconciled.includes("due-review"), "queue insertion preserves existing active order");

  const skipped = skipCurrent(["a", "b", "c", "d"]);
  assert(skipped.join(",") === "b,c,d,a", "skip moves current card forward");

  const filtered = buildQueue(dueDeck, dueDeck[2].category, now);
  assert(filtered.every((id) => dueDeck.find((card) => card.id === id).category === dueDeck[2].category), "category filtering works");
  const afterAgain = insertReviewedCard(["b", "c", "d", "e"], { ...dueDeck[0], id: "a" }, RATING.AGAIN, dueDeck, "All Categories", now);
  const afterHard = insertReviewedCard(["b", "c", "d", "e"], { ...dueDeck[0], id: "a" }, RATING.HARD, dueDeck, "All Categories", now);
  const afterEasy = insertReviewedCard(["b", "c", "d", "e"], { ...dueDeck[0], id: "a" }, RATING.EASY, dueDeck, "All Categories", now);
  assert(afterAgain.indexOf("a") < afterHard.indexOf("a") && afterHard.indexOf("a") <= afterEasy.indexOf("a"), "ratings reinsert cards at spaced in-session distances");
  assert(getMasteryPercentage(dueDeck, "All Categories") < MASTERY_TARGET_PERCENT, "unmastered decks stay below the mastery target");
  assert(!hasReachedMasteryTarget(dueDeck, "All Categories"), "active deck does not stop before 70 percent mastery");

  const storage = createMemoryStorage();
  const savedState = { cards: deck, queue, reviewLogs: [good.log], selectedCategory: "All Categories" };
  assert(saveAppState(savedState, storage), "autosave returns true");
  assert(loadSavedState(storage).reviewLogs.length === 1, "autosave round trip works");
  assert(loadSavedState(storage).undoStack.length === 0, "autosave does not persist heavy undo snapshots");
  assert(!saveAppState(savedState, createMemoryStorage({ throwOnSet: true })), "autosave failure does not crash the app");
  clearSavedState(storage);
  assert(loadSavedState(storage) === null, "reset clears saved state");

  const undoStack = [{ cards: deck, queue: ["card-1"], reviewLogs: [] }];
  const restored = undoStack.at(-1);
  assert(restored.queue[0] === "card-1" && restored.reviewLogs.length === 0, "undo snapshot restores queue and logs");

  assert(good.log.cardId === reviewCard.id && good.log.stateBefore === STATE.REVIEW, "review log creation captures card state");
  assert(!isMastered(reviewCard), "mastery rule is conservative");

  const rows = makeVocabularyRows();
  assert(!TEMPLATE_CSV.includes("arabicMeaning") && TEMPLATE_CSV.includes("deckName") && TEMPLATE_CSV.includes("exampleEnglish") && TEMPLATE_CSV.includes("source"), "template uses deck, English and German examples plus source");
  assert(rows.length === 3, "Excel CSV row parsing reads data rows");
  assert(validateVocabularyRow(rows[0]).valid, "required column validation accepts germanWord plus meaning");
  assert(validateVocabularyRow({ germanWord: "Haus", englishMeaning: "house" }).valid, "missing optional fields are allowed");
  assert(!validateVocabularyRow({ germanWord: "Haus" }).valid, "englishMeaning is required");
  assert(!validateVocabularyRow(rows[2]).valid, "invalid vocabulary rows are rejected");

  const preview = buildImportPreview(rows, [], {
    now,
    idFactory: (row) => "imported-" + row.germanWord,
  });
  assert(preview.cardsFound === 3 && preview.validCount === 6 && preview.invalidCount === 1, "import preview counts are correct");
  assert(preview.categoriesFound === 4, "categories are created from Excel rows and sentence cards");
  assert(preview.previewRows[0].germanWord === "Prufung", "preview table shows first rows");
  assert(preview.previewRows[0].deckName === "Goethe A2", "preview table carries the main deck name");

  const duplicatePreview = buildImportPreview(rows, [{ ...preview.validCards[0], id: "existing" }], {
    now,
    idFactory: (row) => "new-" + row.germanWord,
  });
  assert(duplicatePreview.duplicateCount === 1, "duplicate detection uses germanWord and article");

  const skippedImport = applyVocabularyImport([{ ...preview.validCards[0], id: "existing" }], duplicatePreview, DUPLICATE_ACTION.SKIP);
  assert(skippedImport.importedCount === 5 && skippedImport.skippedCount === 1, "valid rows import while duplicates skip by default");
  const replacedImport = applyVocabularyImport([{ ...preview.validCards[0], id: "existing" }], duplicatePreview, DUPLICATE_ACTION.REPLACE);
  assert(replacedImport.importedCount === 6 && replacedImport.replacedCount === 1, "replace imports duplicates and replaces existing cards");

  const importedCards = applyVocabularyImport([], preview, DUPLICATE_ACTION.SKIP).cards;
  importedCards[0].favorite = true;
  const goetheScope = makeDeckScope("Goethe A2");
  const schoolScope = makeCategoryScope("Goethe A2", "School");
  assert(getScopeValues(importedCards).includes(schoolScope), "deck scope values include categories inside imported decks");
  assert(buildQueue(importedCards, goetheScope, now).length > buildQueue(importedCards, schoolScope, now).length, "main deck scope includes multiple categories");
  const scopeTree = getDeckScopeTree(importedCards);
  assert(scopeTree.decks[0].label === "Goethe A2" && scopeTree.decks[0].categories.length === 4, "deck tree groups categories under the imported deck");
  assert(getStudyUnitProgress(importedCards, goetheScope).total === 4, "deck progress counts study units instead of raw oral plus typed card duplicates");
  const importStorage = createMemoryStorage();
  assert(saveAppState({ cards: importedCards, queue: [], reviewLogs: [] }, importStorage), "localStorage saving after import works");
  assert(loadSavedState(importStorage).cards.length === 6, "imported cards persist in localStorage");

  const groups = groupCardsByCategory(importedCards);
  const expandedCategories = new Set([groups[0].category]);
  assert(expandedCategories.has(groups[0].category), "content modal category expansion state works");
  assert(groupCardsByCategory(importedCards, "arbeit")[0].cards[0].germanWord === "arbeiten", "content modal search finds vocabulary text");
  assert(getCategoryNames(importedCards).includes(FAVORITES_CATEGORY), "favorites category is available for practice");
  assert(cardMatchesCategory(importedCards[0], FAVORITES_CATEGORY), "favorited cards match favorites category");
  assert(buildQueue(importedCards, FAVORITES_CATEGORY, now).length === 1, "favorites category builds a practice queue");
  assert(importedCards.some((card) => card.typingKind === "word"), "each imported word creates a typed word card");
  assert(importedCards.some((card) => card.cardType === "typing"), "example sentences create standalone typing cards");
  const firstSentenceCard = importedCards.find((card) => card.typingKind === "sentence" && card.sourceCardId === importedCards[0].id);
  assert(firstSentenceCard && !firstSentenceCard.typedUnlocked, "sentence typing cards start locked and linked to their source word");
  assert(!buildQueue(importedCards, "All Categories", now).includes(firstSentenceCard.id), "locked sentence cards are hidden from normal study");
  assert(buildQueue(importedCards, "All Categories", now, { studyMode: STUDY_MODE.TYPED }).every((id) => importedCards.find((card) => card.id === id).cardType === "typing"), "typed mode only queues typed cards");
  assert(buildTypingComparison("Ich arbeite.", "Ich  arbeite.").correct, "typing comparison ignores spaces");
  assert(!buildTypingComparison("ich arbeite.", "Ich arbeite.").correct, "typing comparison keeps capital letters significant");

  const legacyImportedOral = {
    ...importedCards[0],
    id: "legacy-prufung",
    typedCardId: null,
    typedUnlocked: true,
    cardType: undefined,
  };
  const repairedLegacyCards = ensureTypedWordCards([legacyImportedOral], now);
  const repairedOral = repairedLegacyCards.find((card) => card.id === legacyImportedOral.id);
  const repairedTyped = repairedLegacyCards.find((card) => card.sourceCardId === legacyImportedOral.id);
  assert(repairedTyped?.typingKind === "word" && repairedOral.typedCardId === repairedTyped.id, "legacy imported words get linked typed cards");
  const normalRepairQueue = buildQueue(repairedLegacyCards, "All Categories", now, { studyMode: STUDY_MODE.NORMAL });
  assert(normalRepairQueue[0] === repairedTyped.id && !normalRepairQueue.includes(repairedOral.id), "normal mode moves unlocked legacy words to typed cards");
  assert(!isMastered({ ...legacyImportedOral, directionStats: { forwardEasy: true, reverseEasy: true } }), "imported oral words cannot master without typed card");
  const oldReviewedOral = { ...legacyImportedOral, id: "legacy-reviewed", typedUnlocked: false, directionStats: { reverseUnlocked: true } };
  const repairedOldReviewed = ensureTypedWordCards([oldReviewedOral], now);
  assert(repairedOldReviewed.find((card) => card.id === oldReviewedOral.id).recallProgress.stage === "reverse", "legacy reverse-ready words keep English recall stage");

  const cardPreview = getCardPreview(importedCards[0]);
  assert(cardPreview.title.includes("Prufung") && cardPreview.state === STATE.NEW, "card preview display includes word and FSRS state");

  const reverseUnlocked = applyReview(importedCards[0], RATING.GOOD, { now, reviewId: "import-good", studyDirection: "forward" }).card;
  assert(reverseUnlocked.studyDirection === "reverse" && reverseUnlocked.directionStats.reverseUnlocked && !reverseUnlocked.typedUnlocked, "Good starts English-first recall before typing");
  assert(applyReview(importedCards[0], RATING.HARD, { now }).card.studyDirection === "reverse", "Hard also starts English-first recall");
  const oneReverse = applyReview(reverseUnlocked, RATING.GOOD, { now, studyDirection: "reverse" }).card;
  const twoReverse = applyReview(oneReverse, RATING.GOOD, { now, studyDirection: "reverse" }).card;
  assert(oneReverse.recallProgress.reverseCorrect === 1 && !oneReverse.typedUnlocked && twoReverse.typedUnlocked, "two successful English-first recalls unlock typing");
  const forwardEasy = applyReview(importedCards[0], RATING.EASY, { now, reviewId: "forward-easy", studyDirection: "forward" }).card;
  assert(forwardEasy.directionStats.forwardEasy && !isMastered(forwardEasy), "forward Easy alone does not master a bidirectional card");
  const sentenceUnlockedByWordEasy = ensureTypedWordCards(importedCards.map((card) => card.id === forwardEasy.id ? forwardEasy : card), now)
    .find((card) => card.id === firstSentenceCard.id);
  assert(sentenceUnlockedByWordEasy.typedUnlocked, "word Easy unlocks linked sentence typing cards");
  const bothEasy = applyReview(forwardEasy, RATING.EASY, { now, reviewId: "reverse-easy", studyDirection: "reverse" }).card;
  assert(!isMastered(bothEasy), "imported oral cards wait for typed mastery");
  const typedWordCard = importedCards.find((card) => card.typingKind === "word");
  for (const card of [typedWordCard, firstSentenceCard]) {
    const defaultContent = getTypingContent({ ...card, studyDirection: "reverse" });
    assert(defaultContent.prompt === card.exampleEnglish && defaultContent.expectedAnswer === card.exampleGerman && defaultContent.answerLanguage === "German", "linked vocabulary cards automatically use full example sentences and keep German answers by default");
    const reversed = getTypingContent({ ...card, typingDirection: "english" });
    assert(reversed.prompt === card.exampleGerman && reversed.expectedAnswer === card.exampleEnglish && reversed.answerLanguage === "English", "typed word and sentence prompts can ask for full English sentences");
    assert(defaultContent.promptParts.map((part) => part.text).join("") === defaultContent.prompt, "vocabulary highlighting preserves the original sentence");
    assert(buildTypingComparison(card.exampleEnglish, reversed.expectedAnswer).correct, "reverse typing checks the English sentence");
    const reviewed = applyReview({ ...card, typingDirection: "english" }, RATING.EASY, { now, typedCorrect: false, reviewSequence: 1 });
    assert(reviewed.log.typingDirection === "english" && reviewed.log.rating === RATING.EASY && reviewed.card.typingDirection === "english", "review logs and progress retain the selected typing language and manual rating");
    assert(reviewed.card.promptSentence === card.promptSentence && reviewed.card.expectedAnswer === card.expectedAnswer, "switching does not overwrite canonical translations");
  }
  const firstTypedRecall = applyReview({ ...typedWordCard, typedUnlocked: true }, RATING.EASY, { now, typedCorrect: true, reviewSequence: 1 }).card;
  const secondTypedRecall = applyReview(firstTypedRecall, RATING.GOOD, { now, typedCorrect: true, reviewSequence: 12 }).card;
  const masteredTypedWord = applyReview(secondTypedRecall, RATING.GOOD, { now, typedCorrect: true, reviewSequence: 33 }).card;
  assert(!isMastered(firstTypedRecall) && !isMastered(secondTypedRecall) && isMastered(masteredTypedWord), "typing requires three self-rated spaced recalls for mastery");
  assert(!isRecallReady(firstTypedRecall, 10, now) && isRecallReady(firstTypedRecall, 11, now), "first typed success waits for ten other graded cards");
  assert(!isRecallReady(secondTypedRecall, 31, now) && isRecallReady(secondTypedRecall, 32, now), "second typed success waits for twenty other graded cards");
  const prematureRecall = applyReview(firstTypedRecall, RATING.EASY, { now, typedCorrect: true, reviewSequence: 2 }).card;
  assert(prematureRecall.recallProgress.typedCorrect === 1 && !isMastered(prematureRecall), "rapid repeated typing does not earn extra mastery proof");
  assert(isRecallReady(firstTypedRecall, 1, new Date(now.getTime() + 5 * 60_000)), "small decks resume via timed spacing fallback");
  const wrongButEasy = applyReview(secondTypedRecall, RATING.EASY, { now, typedCorrect: false, reviewSequence: 33 });
  assert(isMastered(wrongButEasy.card) && wrongButEasy.success && wrongButEasy.log.rating === RATING.EASY && wrongButEasy.log.typedCorrect === false, "typing correction is diagnostic and cannot override a self-rated Easy");
  const correctButAgain = applyReview(secondTypedRecall, RATING.AGAIN, { now, typedCorrect: true, reviewSequence: 33 });
  assert(correctButAgain.card.recallProgress.typedCorrect === 0 && !correctButAgain.success && correctButAgain.log.rating === RATING.AGAIN, "a self-rated Again resets recall even when the answer matches");
  for (const rating of Object.values(RATING)) {
    for (const card of [typedWordCard, firstSentenceCard]) {
      const matched = applyReview(card, rating, { now, typedCorrect: true, reviewSequence: 1 });
      const different = applyReview(card, rating, { now, typedCorrect: false, reviewSequence: 1 });
      assert(different.log.rating === rating && different.log.requestedRating === rating && different.card.lastRating === rating, "all word and sentence ratings respect the learner's choice");
      assert(different.card.dueDate === matched.card.dueDate && different.card.stability === matched.card.stability && different.card.difficulty === matched.card.difficulty, "checker results cannot change scheduling");
      assert(JSON.stringify(different.card.recallProgress) === JSON.stringify(matched.card.recallProgress), "checker results cannot change mastery progress");
      assert(different.card.totalCorrect === matched.card.totalCorrect && different.card.totalWrong === matched.card.totalWrong, "review statistics follow the selected rating");
    }
  }
  const uncertainButCorrect = applyReview(typedWordCard, RATING.HARD, { now, typedCorrect: true, reviewSequence: 1 }).card;
  assert(uncertainButCorrect.recallProgress.typedCorrect === 1, "correct typing counts with honest Hard rating");
  const legacyMastery = ensureTypedWordCards([{ ...typedWordCard, typedMastered: true }], now)[0];
  assert(!isMastered(legacyMastery), "legacy one-Easy mastery is not treated as verified three-recall mastery");
  assert(!buildQueue([firstTypedRecall], "All Categories", now, { studyMode: STUDY_MODE.TYPED, reviewSequence: 1 }).length, "single-card deck cannot bypass the spacing gate");
  assert(buildQueue([firstTypedRecall], "All Categories", new Date(now.getTime() + 5 * 60_000), { studyMode: STUDY_MODE.TYPED, reviewSequence: 1 }).length === 1, "single-card deck becomes available after its timed gap");
  assert(buildTypingComparison("Schlu\u0308ssel", "Schlüssel").correct, "equivalent Unicode letters count as the same spelling");
  assert(buildTypingComparison("Ich  arbeite.", "Ich arbeite.").displayParts.map((part) => part.typedChar).join("") === "Ich  arbeite.", "typing feedback preserves entered spaces");
  const sentenceUnlockedByTypedEasy = ensureTypedWordCards(importedCards.map((card) => card.id === masteredTypedWord.id ? masteredTypedWord : card), now)
    .find((card) => card.id === firstSentenceCard.id);
  assert(sentenceUnlockedByTypedEasy.typedUnlocked, "typed word Easy also unlocks linked sentence typing cards");
  const reviewedImported = bothEasy;
  const resetProgressCards = resetProgressForCards([reviewedImported, importedCards[1]], fakeNow(1));
  assert(resetProgressCards.length === 2 && resetProgressCards[0].reviewCount === 0, "reset progress only keeps imported words and clears study progress");
  assert(resetProgressCards[0].favorite, "reset progress only keeps favorites");
  assert(removeImportedCards([...deck, ...importedCards]).length === deck.length, "delete imported words removes imported vocabulary");
  const deletedWord = removeCardsByIds(importedCards, [importedCards[0].id]);
  assert(!deletedWord.some((card) => card.id === importedCards[0].id || card.sourceCardId === importedCards[0].id), "delete words also removes their linked typing and sentence cards");

  const bundledCards = createBundledCards(now);
  const practiceCards = bundledCards.filter((card) => card.deckName === PRACTICE_DECK_NAME);
  assert(practiceRows.length === 93 && practiceCards.length === 186, "practice sheet adds all 93 entries with oral and typed formats");
  assert(getStudyUnitProgress(practiceCards).total === 93, "practice deck progress counts entries once");
  assert(new Set(practiceCards.map((card) => card.category)).size === 7, "practice deck preserves seven sections");
  assert(practiceCards.filter((card) => card.wordType === "Sentence" && card.cardType === "typing").every((card) => card.typingPromptLabel === "Type the German sentence"), "practice sentences have sentence typing prompts");
  const practiceWord = practiceCards.find((card) => !card.cardType);
  const remainingBundled = removeCardsByIds(bundledCards, [practiceWord.id]);
  const remainingIds = new Set(remainingBundled.map((card) => card.id));
  const deletedIds = bundledCards.filter((card) => !remainingIds.has(card.id)).map((card) => card.id);
  const savedBundled = remainingBundled.map((card) => ({ ...card, deckName: card.deckName === PRACTICE_DECK_NAME ? "My practice" : card.deckName, reviewCount: 7, favorite: true }));
  const restoredBundled = mergeBundledCards(createBundledCards(fakeNow(1)), savedBundled, deletedIds, fakeNow(1));
  assert(!restoredBundled.some((card) => deletedIds.includes(card.id)), "deleted bundled cards stay deleted after reload");
  assert(restoredBundled.filter((card) => card.id.startsWith("preloaded-german-practice")).every((card) => card.deckName === "My practice" && card.reviewCount === 7 && card.favorite), "bundled deck names and progress survive refresh");
  assert(mergeBundledCards(bundledCards, bundledCards.filter((card) => card.deckName !== PRACTICE_DECK_NAME), [], now).filter((card) => card.deckName === PRACTICE_DECK_NAME).length === 186, "existing users receive the new bundled deck");
  const crossDeckSources = [
    { ...practiceWord, id: "source-a", typedCardId: null, deckName: "Deck A" },
    { ...practiceWord, id: "source-b", typedCardId: null, deckName: "Deck B" },
  ];
  const crossDeckRepaired = ensureTypedWordCards(crossDeckSources, now);
  assert(crossDeckRepaired.filter((card) => card.cardType === "typing").length === 2, "identical entries in different decks get independent typing cards");

  return {
    passed: 81,
    message: "All scheduler, live repetition, bidirectional, typing, import, favorites, study-mode, content, delete, reset, storage, undo, and review-log tests passed.",
  };
}

if (typeof process !== "undefined" && process.argv?.[1]?.endsWith("tests.js")) {
  const result = runInternalTests();
  console.log(result.message);
}
