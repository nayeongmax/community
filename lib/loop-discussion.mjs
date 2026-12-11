import { createHash, randomBytes, randomUUID, scrypt, timingSafeEqual } from 'node:crypto';
import { postNickname } from '../public/loop-post-content.mjs';
import { totalReactions, withLegacyReactions } from '../public/loop-reaction-counts.mjs';

import { promisify } from 'node:util';

const derivePassword = promisify(scrypt);
const passwordAllowed = value => typeof value === 'string' && value.length <= 128 && value.trim().length >= 4;

const cookieName = 'loop-discussion-visitor';
const visitorCookie = /(?:^|;\s*)loop-discussion-visitor=([a-f0-9]{64})(?:;|$)/;
const emptyDiscussion = (comments = []) => ({ views: 0, votes: {}, comments });
const keyFor = id => 'discussion/'+id;
const json = (value, status = 200) => Response.json(value, {
  status, headers: { 'Cache-Control': 'no-store' },
});
const error = (message, status) => json({ message }, status);

function visitorToken(request) {
  return request.headers.get('cookie')?.match(visitorCookie)?.[1];
}

function visitorId(token) {
  return token ? createHash('sha256').update(token).digest('hex') : '';
}
export function discussionVisitor(request) {
  return visitorId(visitorToken(request));
}

export function discussionCookie(request) {
  if (visitorToken(request)) return null;
  const secure = new URL(request.url).protocol === 'https:' ? '; Secure' : '';
  return cookieName+'='+randomBytes(32).toString('hex')+'; Path=/; Max-Age=31536000; HttpOnly; SameSite=Lax'+secure;
}

export function postLikeCounts(state) {
  const previous = Object.keys(state.votes).filter(id => state.votes[id] === 'like');
  return withLegacyReactions(previous,state.likeCounts);
}

export function discussionSummary(state) {
  const votes = Object.values(state.votes);
  return {
    views: state.views,
    likes: totalReactions(postLikeCounts(state)),
    dislikes: votes.filter(vote => vote === 'dislike').length,
    commentCount: state.comments.filter(comment => !comment.deleted).length,
  };
}

export function ownsComment(comment, visitor, memberId) {
  return comment.memberId ? comment.memberId === memberId : comment.owner === visitor;
}

function publicDiscussion(state, visitor, member) {
  return {
    ...discussionSummary(state),
    memberComment: Boolean(member?.id),
    liked: Boolean(postLikeCounts(state)[visitor]),
    vote: state.votes[visitor] || null,
    comments: state.comments.map(comment => {
      const { id, parent, author, body, createdAt, hearts, heartCounts, password, deleted } = comment;
      if (deleted) return { id, parent, deleted: true };
      const counts = withLegacyReactions(hearts,heartCounts);
      return { id, parent, author, body, createdAt, own: ownsComment(comment, visitor, member?.id), passwordProtected: Boolean(password), hearts: totalReactions(counts), hearted: Boolean(counts[visitor]) };
    }),
  };
}

export async function readDiscussion(store, id, comments) {
  return await store.get(keyFor(id), { type: 'json' }) || emptyDiscussion(comments);
}

async function applyAction(state, action, visitor, member) {
  if (action.type === 'view') {
    state.views++;
    return;
  }
  if (action.type === 'vote') {
    if (!['like', 'dislike', null].includes(action.vote)) return error('공감 유형을 확인해 주세요.', 400);
    state.likeCounts ||= {};
    state.likeDates ||= {};
    if (state.votes[visitor] === 'like') {
      state.likeCounts[visitor] ??= 1;
      state.likeDates[visitor] ??= state.voteDates?.[visitor];
      delete state.votes[visitor];
    }
    if (action.vote === 'like') {
      state.likeCounts[visitor] = (state.likeCounts[visitor] || 0)+1;
      state.likeDates[visitor] ||= Date.now();
    } else if (action.vote === 'dislike') state.votes[visitor] = 'dislike';
    else delete state.votes[visitor];
    return;
  }

  const comment = state.comments.find(item => item.id === action.id && !item.deleted);
  const body = typeof action.body === 'string' ? action.body.trim() : '';
  if (action.type === 'comment') {
    const parent = action.parent ? state.comments.find(item => item.id === action.parent && !item.parent && !item.deleted) : null;
    if (action.parent && !parent) return error('답글을 달 댓글을 찾을 수 없습니다.', 404);
    if (!body || body.length > 800) return error('댓글은 1~800자로 입력해 주세요.', 400);
    const memberId = member?.id;
    const author = memberId ? postNickname(member.nickname)||'회원' : postNickname(action.author);
    if (!author) return error('닉네임을 1~24자로 입력해 주세요.', 400);
    if (!memberId && !passwordAllowed(action.password)) return error('댓글 비밀번호를 4~128자로 입력해 주세요.', 400);
    const latest = state.comments.findLast(item => ownsComment(item, visitor, memberId));
    const now = Date.now();
    if (latest && now-latest.createdAt < 3000) return error('잠시 후 댓글을 등록해 주세요.', 429);
    let password;
    if (!memberId) {
      const salt=randomBytes(16).toString('hex');
      password={salt,hash:(await derivePassword(action.password,salt,32)).toString('hex')};
    }
    state.comments.push({ id: randomUUID(), password, memberId, parent: parent?.id || null, author, body, owner: visitor, createdAt: now, hearts: [] });
    return;
  }
  if (!['heart', 'edit', 'delete'].includes(action.type)) return error('지원하지 않는 요청입니다.', 400);
  if (!comment) return error('댓글을 찾을 수 없습니다.', 404);
  if (action.type === 'heart') {
    if (typeof action.active !== 'boolean') return error('공감 상태를 확인해 주세요.', 400);
    if (action.active) {
      comment.heartDates ||= {};
      comment.heartCounts ||= {};
      comment.heartCounts[visitor] = (comment.heartCounts[visitor] ?? Number(comment.hearts.includes(visitor)))+1;
      comment.heartDates[visitor] ||= Date.now();
    }
    return;
  }
  if (comment.password) {
    if (!passwordAllowed(action.password)) return error('댓글 비밀번호를 입력해 주세요.', 403);
    const expected=Buffer.from(comment.password.hash,'hex');
    const actual=await derivePassword(action.password,comment.password.salt,32);
    if (expected.length!==actual.length||!timingSafeEqual(expected,actual)) return error('댓글 비밀번호가 일치하지 않습니다.', 403);
  } else if (!ownsComment(comment, visitor, member?.id)) {
    return error('댓글 작성자만 수정하거나 삭제할 수 있습니다.', 403);
  }
  if (action.type === 'edit') {
    if (!body || body.length > 800) return error('댓글은 1~800자로 입력해 주세요.', 400);
    comment.body = body;
    return;
  }
  comment.deleted = true;
  comment.body = '';
  comment.author = '';
  comment.hearts = [];
  delete comment.heartCounts;
  delete comment.heartDates;
  delete comment.password;
}

export async function handleDiscussion(store, id, request, comments, member) {
  const visitor = visitorId(visitorToken(request));
  if (request.method === 'GET') {
    const response = json(publicDiscussion(await readDiscussion(store, id, comments), visitor, member));
    const cookie = discussionCookie(request);
    if (cookie) response.headers.set('Set-Cookie', cookie);
    return response;
  }
  if (request.method !== 'POST') return new Response(null, { status: 405, headers: { Allow: 'GET, POST' } });
  if (!visitor || request.headers.get('origin') !== new URL(request.url).origin) {
    return error('게시글을 새로고침한 뒤 다시 시도해 주세요.', 403);
  }
  if (!request.headers.get('content-type')?.startsWith('application/json')) return error('요청 형식이 올바르지 않습니다.', 415);
  const raw = await request.text();
  if (raw.length > 6000) return error('요청 내용이 너무 깁니다.', 413);
  let action;
  try { action = JSON.parse(raw); } catch { return error('요청 형식이 올바르지 않습니다.', 400); }
  if (!action || typeof action.type !== 'string') return error('요청 형식이 올바르지 않습니다.', 400);

  const key = keyFor(id);
  for (let attempt = 0; attempt < 5; attempt++) {
    const current = await store.getWithMetadata(key, { type: 'json' });
    const state = current?.data || emptyDiscussion(structuredClone(comments));
    const invalid = await applyAction(state, action, visitor, member);
    if (invalid) return invalid;
    const result = await store.setJSON(key, state, current ? { onlyIfMatch: current.etag } : { onlyIfNew: true });
    if (result.modified) return json(publicDiscussion(state, visitor, member));
  }
  return error('변경사항을 저장하지 못했습니다. 다시 시도해 주세요.', 409);
}
