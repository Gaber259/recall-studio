export const REVERSE_RECALL_TARGET = 2;
export const TYPED_RECALL_TARGET = 3;
export const TYPED_CARD_GAPS = [10, 20];
export const TYPED_TIME_GAPS_MINUTES = [5, 15];

export function getRecallProgress(card) {
  return {
    version: 1,
    stage: card.cardType === "typing" || card.typedUnlocked ? "typed" : card.directionStats?.reverseUnlocked ? "reverse" : "forward",
    reverseCorrect: 0,
    typedCorrect: 0,
    lastCountedSequence: null,
    lastCountedAt: null,
    nextReviewSequence: null,
    nextReviewAt: null,
    ...(card.recallProgress?.version === 1 ? card.recallProgress : {}),
  };
}

export function isRecallReady(card, sequence = 0, now = new Date()) {
  const progress = getRecallProgress(card);
  if (progress.nextReviewSequence == null && !progress.nextReviewAt) return true;
  return (progress.nextReviewSequence != null && sequence >= progress.nextReviewSequence) ||
    (progress.nextReviewAt && now.getTime() >= new Date(progress.nextReviewAt).getTime());
}

export function advanceRecall(card, { direction, success, sequence, now }) {
  const progress = getRecallProgress(card);
  if (card.cardType === "typing") {
    // Typed corrections are diagnostic; the learner's rating controls recall progress.
    const countedRecall = success && isRecallReady(card, sequence - 1, now);
    const failed = !success;
    const typedCount = failed ? 0 : Math.min(TYPED_RECALL_TARGET, progress.typedCorrect + (countedRecall ? 1 : 0));
    const mastered = typedCount >= TYPED_RECALL_TARGET;
    if (!countedRecall && !failed) return { progress, countedRecall: false, mastered: progress.typedCorrect >= TYPED_RECALL_TARGET };
    const gap = failed ? 3 : TYPED_CARD_GAPS[Math.min(typedCount - 1, 1)];
    const minutes = failed ? 1 : TYPED_TIME_GAPS_MINUTES[Math.min(typedCount - 1, 1)];
    return {
      progress: {
        ...progress,
        stage: mastered ? "mastered" : "typed",
        typedCorrect: typedCount,
        lastCountedSequence: countedRecall ? sequence : null,
        lastCountedAt: countedRecall ? now.toISOString() : null,
        nextReviewSequence: mastered ? null : sequence + gap,
        nextReviewAt: mastered ? null : new Date(now.getTime() + minutes * 60_000).toISOString(),
      },
      countedRecall,
      mastered,
    };
  }
  if (!card.germanWord) return { progress, countedRecall: false, mastered: false };
  const reverseCorrect = direction === "reverse"
    ? success ? Math.min(REVERSE_RECALL_TARGET, progress.reverseCorrect + 1) : 0
    : progress.reverseCorrect;
  const stage = progress.stage === "typed" || reverseCorrect >= REVERSE_RECALL_TARGET
    ? "typed"
    : success || progress.stage === "reverse" ? "reverse" : "forward";
  return { progress: { ...progress, stage, reverseCorrect }, countedRecall: direction === "reverse" && success, mastered: false };
}
