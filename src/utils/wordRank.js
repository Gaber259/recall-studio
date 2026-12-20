export function formatWordRank(rank) {
  return Number.isSafeInteger(rank) && rank > 0 ? "Rank #" + rank.toLocaleString("en-US") : "";
}

function rankBand(category) {
  const match = category.match(/^Rank ([\d,]+)-([\d,]+)(?: Sentences)?$/);
  return match ? [Number(match[1].replaceAll(",", "")), Number(match[2].replaceAll(",", ""))] : null;
}

export function compareCategoryNames(a, b) {
  const first = rankBand(a), second = rankBand(b);
  if (first && second) return first[0] - second[0] || first[1] - second[1] || a.localeCompare(b);
  if (first || second) return first ? -1 : 1;
  return a.localeCompare(b);
}
