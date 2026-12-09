export const boardPageSize = 20;

export function boardHref(id, local = false) {
  if (!id) return local ? '#' : '/loop.html';
  return local ? '#'+encodeURIComponent(id) : '/boards/'+encodeURIComponent(id);
}

export function boardPathId(pathname) {
  const match = /^\/boards\/([a-z0-9-]+)\/?$/.exec(pathname);
  return match?.[1] || '';
}

export function boardPagination(entries, page) {
  const pages = Math.max(1, Math.ceil(entries.length / boardPageSize));
  const value = Number(page);
  const current = Number.isSafeInteger(value) ? Math.min(pages, Math.max(1, value)) : 1;
  const start = (current - 1) * boardPageSize;
  return { current, pages, entries:entries.slice(start, start+boardPageSize) };
}
