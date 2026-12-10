export const boardPageSize = 15;
export const galleryPageSize = 16;

export function boardViewMode(layout, preference) {
  if(preference==='gallery'||preference==='list')return preference;
  return layout==='gallery'||layout==='trade'?'gallery':'list';
}

export function boardHref(id, local = false) {
  if (!id) return local ? '#' : '/loop.html';
  return local ? '#'+encodeURIComponent(id) : '/boards/'+encodeURIComponent(id);
}

export function boardPathId(pathname) {
  const match = /^\/boards\/([a-z0-9-]+)\/?$/.exec(pathname);
  return match?.[1] || '';
}

export function boardPagination(entries, page, pageSize = boardPageSize) {
  const pages = Math.max(1, Math.ceil(entries.length / pageSize));
  const value = Number(page);
  const current = Number.isSafeInteger(value) ? Math.min(pages, Math.max(1, value)) : 1;
  const start = (current - 1) * pageSize;
  return { current, pages, entries:entries.slice(start, start+pageSize) };
}
