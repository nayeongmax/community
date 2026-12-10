export const maxHashtags = 8;
export const maxHashtagLength = 24;

const topicTags = {
  'parent-talk': ['육아수다', '육아일상'],
  'parent-tips': ['육아정보', '육아팁'],
  'parent-edu': ['교육·놀이', '집콕놀이'],
  'parent-reviews': ['육아용품', '육아용품후기'],
  'parent-groupbuy': ['공구', '육아용품'],
  'work-talk': ['부업', '부업수다'],
  'work-remote': ['재택근무', '프리랜서'],
  'work-content': ['AI·콘텐츠', '콘텐츠제작'],
  'work-reviews': ['부업후기', '부업'],
};

export function readHashtags(input) {
  const source = typeof input === 'string' ? input : Array.isArray(input) ? input.filter(value => typeof value === 'string').join(' ') : '';
  const seen = new Set();
  const tags = [];
  let invalid = false;
  for (const tag of source.normalize('NFC').split(/[\s,#]+/u).filter(Boolean)) {
    if (!/^[\p{L}\p{N}][\p{L}\p{N}\p{M}_·-]*$/u.test(tag) || [...tag].length > maxHashtagLength) {
      invalid = true;
      continue;
    }
    const key = tag.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    tags.push(tag);
  }
  return { tags, invalid, tooMany: tags.length > maxHashtags };
}

export function displayHashtags(tags, topic) {
  return Array.isArray(tags) ? readHashtags(tags).tags.slice(0, maxHashtags) : topicTags[topic] || [];
}

const sentenceSegmenter = new Intl.Segmenter('ko', { granularity: 'sentence' });

export function articleLinks(text) {
  const parts = [];
  let offset = 0;
  for (const match of text.matchAll(/https?:\/\/[^\s<>"'\x60]+/gi)) {
    let label = match[0].replace(/[.,!?;:…。，！？、]+$/u, '');
    while (/[)\]}]$/.test(label)) {
      const close = label.at(-1);
      const open = {')':'(',']':'[','}':'{'}[close];
      if (label.split(close).length <= label.split(open).length) break;
      label = label.slice(0, -1);
    }
    try {
      const url = new URL(label);
      if (url.username || url.password) continue;
      parts.push({ text: text.slice(offset, match.index) }, { text: label, href: url.href });
      offset = match.index + label.length;
    } catch {}
  }
  parts.push({ text: text.slice(offset) });
  return parts;
}

export function articleParagraphs(body) {
  const source = body.trim().replace(/\r\n?/g, '\n');
  if (!source) return [];
  if (source.includes('\n')) return source.split(/\n[ \t]*\n+/).map(paragraph => paragraph.trim()).filter(Boolean);
  if (articleLinks(source).some(part => part.href)) return [source];
  return Array.from(sentenceSegmenter.segment(source), item => item.segment.trim()).filter(Boolean);
}

export function postNickname(value) {
  if (typeof value !== 'string') return '';
  const name = value.normalize('NFC').trim();
  return name.length <= 24 && !/[\p{Cc}\p{Cf}\p{Zl}\p{Zp}]/u.test(name) ? name : '';
}
const wonFormatter = new Intl.NumberFormat('ko-KR');

export function validTradePrice(value) {
  return Number.isSafeInteger(value) && value >= 0 && value <= 9999999999;
}

export function tradePriceLabel(value) {
  return validTradePrice(value) ? wonFormatter.format(value)+'원' : '';
}
