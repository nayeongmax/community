export function withLegacyReactions(legacy = [], counts = {}) {
  return { ...Object.fromEntries(legacy.map(id => [id, 1])), ...counts };
}

export function totalReactions(counts) {
  return Object.values(counts).reduce((total, count) => total + count, 0);
}
