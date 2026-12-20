import { RATING } from "./fsrsScheduler.js";
import { TYPED_RECALL_TARGET } from "./recallProgress.js";

export function learningStats(cards, logs, period, now = new Date()) {
  const weekly = period === "week";
  const count = weekly ? 8 : 6;
  const start = new Date(now.getFullYear(), now.getMonth(), 1);
  if (weekly) start.setDate(now.getDate() - (now.getDay() + 6) % 7);
  const buckets = Array.from({ length: count }, (_, i) => {
    const date = new Date(start);
    const offset = i + 1 - count;
    if (weekly) date.setDate(start.getDate() + offset * 7);
    else date.setMonth(start.getMonth() + offset);
    return {
      date, words: 0, reviews: 0,
      label: date.toLocaleDateString("en-GB", weekly ? { day: "numeric", month: "short" } : { month: "short" }),
    };
  });

  const byId = new Map(cards.map(card => [card.id, card]));
  const recalls = new Map();
  const learned = new Set();
  const days = new Set();
  const ratings = [0, 0, 0, 0];
  let first;
  // Replay earlier history too: a fourth successful review is not a new word.
  for (const log of logs) {
    const card = byId.get(log.cardId);
    const at = new Date(log.reviewedAt);
    if (!card || !Number.isFinite(+at) || at > now) continue;
    if (!first || at < first) first = at;
    const bucket = buckets.findLast(item => item.date <= at);
    if (bucket) {
      bucket.reviews++;
      days.add(at.toDateString());
      if (log.rating >= 1 && log.rating <= 4) ratings[log.rating - 1]++;
    }
    if (card.typingKind !== "word" || card.wordType === "Sentence") continue;
    const id = card.sourceCardId || card.id;
    if (learned.has(id)) continue;
    if (log.rating === RATING.AGAIN) recalls.set(id, 0);
    else if (log.countedRecall) {
      const n = (recalls.get(id) || 0) + 1;
      recalls.set(id, n);
      if (n === TYPED_RECALL_TARGET) {
        learned.add(id);
        if (bucket) bucket.words++;
      }
    }
  }
  const complete = buckets.filter(b => b.date >= first && b.date < start);
  const average = complete.length ? complete.reduce((sum, b) => sum + b.words, 0) / complete.length : null;
  return { buckets, average, ratings, days: days.size, complete: complete.length };
}
