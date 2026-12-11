const minute = 60_000;

export function simulatedViews(postId, startedAt, now = Date.now()) {
  if (!postId || !Number.isFinite(startedAt)) return null;

  let seed = 2166136261;
  for (const char of postId) seed = Math.imul(seed ^ char.charCodeAt(0), 16777619);
  const randomInt = (min, max) => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return min + Math.floor(seed / 2 ** 32 * (max - min + 1));
  };

  const target = randomInt(300, 800);
  let count = 1;
  let nextAt = startedAt;
  while (count < target) {
    nextAt += randomInt(3, 5) * minute;
    if (now < nextAt) return { count, target, nextAt };
    count = Math.min(target, count + randomInt(1, 15));
  }
  return { count, target, nextAt: null };
}

export function mountPostViews(element, postId, startedAt, actualViews, format = String) {
  let timer;
  function update() {
    clearTimeout(timer);
    const now = Date.now();
    const progress = simulatedViews(postId, startedAt, now);
    element.textContent = format(actualViews + (progress?.count ?? 0));
    if (progress?.nextAt != null) {
      timer = setTimeout(() => {
        if (element.isConnected) update();
      }, progress.nextAt - now);
    }
  }
  update();
  return count => {
    actualViews = count;
    update();
  };
}
