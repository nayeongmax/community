import { sampleModerationKey } from './loop-operator.mjs';
import { createHash, timingSafeEqual } from 'node:crypto';
import { discussionCookie, discussionVisitor, ownsComment, postLikeCounts, readDiscussion } from './loop-discussion.mjs';
import { withLegacyReactions } from '../public/loop-reaction-counts.mjs';

const uuid = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i;
const digest = value => createHash('sha256').update(value).digest('hex');
const token = /^[a-f0-9]{64}$/;
const json = (data, status = 200) => Response.json(data, { status, headers: { 'Cache-Control': 'no-store' } });
const validId = (id, boards) => typeof id === 'string' && (uuid.test(id) || id.startsWith('sample:') && Object.hasOwn(boards, id.slice(7)));

function readActivity(state, visitor, ownPost, id, memberId) {
  const comments = state.comments.filter(comment => !comment.deleted);
  const own = new Set(comments.filter(comment => ownsComment(comment,visitor,memberId)).map(comment => comment.id));
  const result = { comments: [], likes: [], notifications: [] };
  function notify(kind, key, createdAt, message, body = '') {
    if (createdAt) result.notifications.push({ kind, id: digest(id+'|'+kind+'|'+key+'|'+createdAt).slice(0,32), createdAt, message, body });
  }
  const likedBy = Object.keys(postLikeCounts(state));
  const likeDate = actor => state.likeDates?.[actor] || state.voteDates?.[actor] || 0;
  if (likedBy.includes(visitor)) {
    result.likes.push({ id: id+':like', message: '게시글 공감', createdAt: likeDate(visitor) });
  }
  if (ownPost) {
    for (const actor of likedBy) {
      if (actor !== visitor) notify('like', actor, likeDate(actor), '내 게시글에 공감이 달렸어요');
    }
  }
  for (const comment of comments) {
    const heartedBy = Object.keys(withLegacyReactions(comment.hearts,comment.heartCounts));
    if (own.has(comment.id)) {
      result.comments.push({ id: comment.id, message: comment.parent?'답글':'댓글', body: comment.body, createdAt: comment.createdAt });
      for (const actor of heartedBy) {
        if (actor !== visitor) notify('like', comment.id+'|'+actor, comment.heartDates?.[actor], '내 댓글에 공감이 달렸어요', comment.body);
      }
    } else if (comment.owner) {
      if (own.has(comment.parent)) notify('reply', comment.id, comment.createdAt, comment.author+'님이 내 댓글에 답글을 남겼어요', comment.body);
      else if (ownPost) notify('comment', comment.id, comment.createdAt, comment.author+'님이 내 게시글에 댓글을 남겼어요', comment.body);
    }
    if (heartedBy.includes(visitor)) result.likes.push({
      id: comment.id+':like', message: '댓글 공감', body: comment.body, createdAt: comment.heartDates?.[visitor] || 0,
    });
  }
  return result;
}

export async function handleAccountActivity(store, boards, request, readable = record => record && !['hidden','deleted','withdrawn','members'].includes(record.status), visibleBoard = () => true, memberId) {
  if (request.method === 'GET') {
    const response = json({});
    const cookie = discussionCookie(request);
    if (cookie) response.headers.set('Set-Cookie', cookie);
    return response;
  }
  if (request.method !== 'POST') return json({ message: '지원하지 않는 요청입니다.' }, 405);
  const visitor = discussionVisitor(request);
  if (!visitor || request.headers.get('origin') !== new URL(request.url).origin) return json({ message: '활동을 불러올 수 없습니다.' }, 403);
  if (!request.headers.get('content-type')?.startsWith('application/json')) return json({ message: '요청 형식을 확인해 주세요.' }, 415);
  const raw = await request.text();
  if (raw.length > 256000) return json({ message: '요청이 너무 큽니다.' }, 413);
  let input;
  try { input = JSON.parse(raw); } catch { return json({ message: '요청 형식을 확인해 주세요.' }, 400); }
  const proofs = new Map();
  for (const claim of Array.isArray(input?.posts)?input.posts:[]) {
    if (typeof claim?.id === 'string' && uuid.test(claim.id) && typeof claim.token === 'string' && token.test(claim.token)) proofs.set(claim.id, claim.token);
  }
  const ids = new Set(proofs.keys());
  for (const id of Array.isArray(input?.targets)?input.targets:[]) if (validId(id,boards)) ids.add(id);
  if (input?.discover === true) {
    for await (const page of store.list({ prefix:'discussion/', paginate:true })) {
      for (const item of page.blobs) {
        const id = item.key.startsWith('discussion/') ? item.key.slice(11) : '';
        if (validId(id,boards)) ids.add(id);
      }
    }
  }
  const sampleStatuses=await store.get(sampleModerationKey,{type:'json'})||{};
  const batches = [...ids];
  const responses = [];
  for (let offset=0; offset<batches.length; offset+=20) {
    const batch = await Promise.all(batches.slice(offset,offset+20).map(async id => {
      const sample = id.startsWith('sample:');
      if(sample&&(sampleStatuses[id.slice(7)]||!visibleBoard(id.slice(7))))return null;
      const state = await readDiscussion(store,id);
      const proof = proofs.get(id);
      const post = proof && await store.get(id,{type:'json'});
      const ownPost = Boolean(post?.editHash && token.test(post.editHash) && timingSafeEqual(Buffer.from(post.editHash),Buffer.from(digest(proof))));
      const activity = readActivity(state,visitor,ownPost,id,memberId);
      if (!Object.values(activity).some(items=>items.length)) return null;
      const record = sample?null:post||await store.get(id,{type:'json'});
      if (!sample&&(!record||record.status==='hidden'||!await readable(record))) return null;
      return {
        id, title: sample?boards[id.slice(7)]:record.title,
        href: sample?'/loop.html#'+id.slice(7)+'/post/sample':'/live-posts/'+id,
        ...activity,
      };
    }));
    responses.push(...batch.filter(Boolean));
  }
  return json({ entries:responses });
}
