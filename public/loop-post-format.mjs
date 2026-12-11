import { articleLinks } from './loop-post-content.mjs';

export const postSizes = [12, 14, 16, 18, 20, 24, 28, 32];
export const postHighlights = ['#fff1a8', '#ffdce5', '#d6edff', '#dcf3d9'];
export const postAlignments = ['left', 'center', 'right'];

export const maxPostAttachments = 12;
export const postAttachmentId = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/;

export function photoWidth(value) {
  return Number.isInteger(value) && value >= 80 && value <= 1200 ? value : undefined;
}

export function normalizePostFormat(value) {
  if (!Array.isArray(value) || value.length > 301) return undefined;
  let size = 0, runs = 0;
  const blocks = [], media = new Set();
  for (const block of value) {
    if (block?.media !== undefined) {
      if (typeof block.media !== 'string' || (!['photo','video'].includes(block.media) && !postAttachmentId.test(block.media)) || media.has(block.media) || media.size>=maxPostAttachments) return undefined;
      media.add(block.media);
      const align=postAlignments.includes(block.align)?block.align:'left';
      blocks.push({media:block.media,...(align!=='left'&&{align})});
      continue;
    }
    if (!Array.isArray(block?.runs)) return undefined;
    const content = [];
    for (const run of block.runs) {
      if (typeof run?.text !== 'string' || (size += run.text.length) > 3000 || ++runs > 600) return undefined;
      const marks = {};
      if (run.bold === true) marks.bold = true;
      if (run.italic === true) marks.italic = true;
      if (run.underline === true) marks.underline = true;
      if (postSizes.includes(run.size)) marks.size = run.size;
      if (postHighlights.includes(run.background)) marks.background = run.background;
      content.push({ ...marks, text: run.text });
    }
    blocks.push({ align: postAlignments.includes(block.align) ? block.align : 'left', runs: content });
  }
  return blocks;
}

export function formattedText(blocks) {
  return blocks.filter(block=>!block.media).map(block => block.runs.map(run => run.text).join('')).join('\n');
}

const escape = value => value.replace(/[&<>"']/g, c => ({ '&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;' }[c]));

export function postFormatMarkup(format, links = true, mediaMarkup = () => '') {
  return (normalizePostFormat(format) || []).map(block => {
    if (block.media) return mediaMarkup(block.media,block.align||'left');
    const content = block.runs.map(({text,bold,italic,underline,size,background}) => {
      const style = [
        bold && 'font-weight:700', italic && 'font-style:italic', underline && 'text-decoration:underline',
        size && 'font-size:'+size+'px', background && 'background-color:'+background,
      ].filter(Boolean).join(';');
      const parts = links ? articleLinks(text) : [{ text }];
      const rendered = parts.map(part => part.href
        ? '<a href="'+escape(part.href)+'" target="_blank" rel="ugc noopener noreferrer">'+escape(part.text)+'</a>'
        : escape(part.text)).join('');
      return style ? '<span style="'+style+'">'+rendered+'</span>' : rendered;
    }).join('');
    return '<div class="published post-rich-block" style="text-align:'+block.align+'" data-text-align="'+block.align+'">'+(content||'<br>')+'</div>';
  }).join('');
}
