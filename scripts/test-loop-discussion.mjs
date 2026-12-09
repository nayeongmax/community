import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { handlerFor } from '../lib/loop-live-publication.mjs';
import { articleParagraphs, readHashtags } from '../public/loop-post-content.mjs';

assert.deepEqual(articleParagraphs('첫 문장입니다. 두 번째 문장입니다.'), ['첫 문장입니다.', '두 번째 문장입니다.']);
assert.deepEqual(articleParagraphs('첫 줄\n1. 두 번째 줄\n\n다음 문단'), ['첫 줄\n1. 두 번째 줄', '다음 문단']);
assert.deepEqual(readHashtags('#육아, #AI·콘텐츠 #ai·콘텐츠').tags, ['육아', 'AI·콘텐츠']);
assert.ok(readHashtags('#<script>').invalid);

const records = new Map();
let etag = 0;
const store = {
  async *list() { yield { blobs: [...records.keys()].map(key => ({ key })) }; },
  async get(key) { return structuredClone(records.get(key)?.data ?? null); },
  async getWithMetadata(key) { return structuredClone(records.get(key) ?? null); },
  async setJSON(key, data, condition) {
    const current = records.get(key);
    if (condition.onlyIfNew && current || condition.onlyIfMatch && current?.etag !== condition.onlyIfMatch) {
      return { modified: false };
    }
    records.set(key, { data: structuredClone(data), etag: String(++etag) });
    return { modified: true };
  },
};
const origin = 'https://loop.example';
const id = '1ae631e1-8930-4246-ad72-b3348c921136';
const detail = '/live-posts/'+id;
const post = '/api/public-posts/'+id;
const discussion = post+'/discussion';
const handle = handlerFor(store, { 'work-talk': '부업 수다' }, origin);
function call(path, method = 'GET', body, headers = {}) {
  return handle(new Request(origin+path, {
    method, body: body && JSON.stringify(body),
    headers: { Origin: origin, 'Content-Type': 'application/json', ...headers },
  }));
}
const created = await call(post, 'PUT', {
  title: '<테스트 게시글>', body: 'LOOP 운영팀 시작글\n\n본문 <그대로>. 다음 문장.', boardId: 'work-talk',
  tags: ['재택업무','일정관리'],
}, { 'X-Loop-Edit-Token': 'a'.repeat(64) });
assert.equal(created.status, 201);
const page = await call(detail);
const html = await page.text();
assert.ok(html.includes('href="'+origin+detail+'"'));
assert.ok(html.includes('본문 &lt;그대로&gt;'));
assert.ok(html.includes('</p><p class="published">다음 문장.'));
assert.ok(html.includes('<li>#재택업무</li><li>#일정관리</li>'));
assert.ok(html.includes('<span>익명</span>'));
assert.ok(!html.includes('LOOP 운영팀 시작글'));
const namedId = 'f5cbff98-9a19-4877-a391-2a7320297565';
const namedPath = '/api/public-posts/'+namedId;
const namedBody = { title:'닉네임 확인', body:'본문', boardId:'work-talk', nickname:'<게이지올라>' };
const namedToken = { 'X-Loop-Edit-Token':'b'.repeat(64) };
const namedPost = await call(namedPath,'PUT',namedBody,namedToken);
assert.equal(namedPost.status,201);
assert.equal((await namedPost.json()).nickname,'<게이지올라>');
assert.ok((await (await call('/live-posts/'+namedId)).text()).includes('<span>&lt;게이지올라&gt;</span>'));
assert.equal((await call(namedPath,'PUT',{...namedBody,nickname:'a'.repeat(25)},namedToken)).status,400);
delete namedBody.nickname;
const updatedNamedPost = await call(namedPath,'PUT',namedBody,namedToken);
assert.equal(updatedNamedPost.status,200);
assert.equal((await updatedNamedPost.json()).nickname,'<게이지올라>');
records.delete(namedId);
assert.ok(html.includes('data-comment-list'));
assert.ok(html.includes('data-count="views"'));
assert.ok(html.includes('type="application/ld+json"'));
assert.ok(!html.includes(records.get(id).data.editHash));
const cookie = page.headers.get('set-cookie');
assert.match(cookie, /HttpOnly; SameSite=Lax; Secure/);
const visitorA = { Cookie: cookie.split(';')[0] };
const visitorB = { Cookie: (await call(detail)).headers.get('set-cookie').split(';')[0] };
const send = (action, headers = visitorA) => call(discussion, 'POST', action, headers);

assert.equal((await send({ type: 'view' }, {})).status, 403);
assert.equal((await send({ type: 'vote', vote: 'like' }, { ...visitorA, Origin: 'https://different.example' })).status, 403);
await Promise.all([send({ type: 'view' }), send({ type: 'view' }, visitorB)]);
assert.equal((await (await send({ type: 'vote', vote: 'like' })).json()).likes, 1);
const repeated = await Promise.all(Array.from({ length:3 },()=>send({ type:'vote', vote:'like' })));
assert.ok(repeated.every(response=>response.ok));
let state = await (await send({ type: 'vote', vote: 'dislike' })).json();
assert.deepEqual([state.views, state.likes, state.dislikes], [2, 4, 1]);
state = await (await send({ type: 'vote', vote: null })).json();
assert.deepEqual([state.vote,state.likes,state.liked], [null,4,true]);
const visitorHash = createHash('sha256').update(visitorA.Cookie.split('=')[1]).digest('hex');
const legacyState = records.get('discussion/'+id).data;
legacyState.votes[visitorHash] = 'like';
delete legacyState.likeCounts[visitorHash];
assert.equal((await (await call(discussion,'GET',undefined,visitorA)).json()).likes,1);
assert.equal((await (await send({ type:'vote',vote:'like' })).json()).likes,2);

state = await (await send({ type: 'comment', author: '첫 독자', body: '첫 댓글' })).json();
const [comment] = state.comments;
assert.ok(comment.own);
assert.ok(!('owner' in comment));
state = await (await send({ type: 'comment', body: '답글', parent: comment.id }, visitorB)).json();
assert.equal(state.commentCount, 2);
assert.equal(state.comments[1].parent, comment.id);
assert.equal(state.comments[0].own, false);
assert.equal((await send({ type: 'edit', id: comment.id, body: '다른 사람의 수정' }, visitorB)).status, 403);
const priorHeart = records.get('discussion/'+id).data.comments[0];
const visitorBHash = createHash('sha256').update(visitorB.Cookie.split('=')[1]).digest('hex');
priorHeart.hearts.push(visitorBHash);
state = await (await send({ type: 'heart', id: comment.id, active: true }, visitorB)).json();
assert.equal(state.comments[0].hearts, 2);
assert.equal(state.comments[0].hearted, true);
const heartResults = await Promise.all(Array.from({ length:2 },()=>send({ type:'heart',id:comment.id,active:true },visitorB)));
assert.ok(heartResults.every(response=>response.ok));
state = await (await send({ type:'heart',id:comment.id,active:false },visitorB)).json();
assert.equal(state.comments[0].hearts,4);
state = await (await send({ type: 'edit', id: comment.id, body: '수정한 댓글' })).json();
assert.equal(state.comments[0].body, '수정한 댓글');
state = await (await send({ type: 'delete', id: comment.id })).json();
assert.equal(state.commentCount, 1);
assert.ok(state.comments[0].deleted);
assert.equal(state.comments[1].body, '답글');

const updated = await (await call(detail)).text();
assert.ok(updated.includes('data-count="commentCount">1'));
assert.ok(updated.includes('data-count="views">2'));
const sitemap = await (await call('/live-sitemap.xml')).text();
assert.ok(sitemap.includes(origin+detail));
assert.equal((sitemap.match(/<loc>/g) || []).length, 1);

const sample = '/api/public-samples/work-talk/discussion';
const samplePage = await call(sample);
const sampleCookie = { Cookie: samplePage.headers.get('set-cookie').split(';')[0] };
const sampleState = await samplePage.json();
assert.equal(sampleState.commentCount, 2);
assert.equal(sampleState.comments[1].parent, sampleState.comments[0].id);
const sampleReply = await call(sample, 'POST', { type:'comment', body:'익명 참여', parent:sampleState.comments[0].id }, sampleCookie);
assert.equal(sampleReply.status, 200);
assert.equal((await sampleReply.json()).comments.at(-1).author, '익명');
const secondReader = await (await call(sample,'GET',undefined,visitorB)).json();
assert.equal(secondReader.comments.at(-1).body,'익명 참여');
assert.equal(secondReader.comments.at(-1).own,false);
const sampleLike = () => call(sample,'POST',{type:'vote',vote:'like'},sampleCookie);
assert.equal((await (await sampleLike()).json()).likes,1);
assert.equal((await (await sampleLike()).json()).likes,2);
assert.equal((await call('/api/public-samples/parent-groupbuy/discussion')).status,404);

const activityPath = '/api/loop-activity';
const ownerActivity = await (await call(activityPath,'POST',{
  discover:true,posts:[{id,token:'a'.repeat(64)}],
},visitorA)).json();
const notify = ownerActivity.entries.find(entry=>entry.id===id).notifications;
assert.ok(notify.some(item=>item.kind==='comment'&&item.body==='답글'));
assert.equal((await call(activityPath,'POST',{discover:true})).status,403);
const unauthorized = await (await call(activityPath,'POST',{
  discover:true,posts:[{id,token:'b'.repeat(64)}],
},visitorA)).json();
assert.ok(!unauthorized.entries.find(entry=>entry.id===id)?.notifications.length);
const individual = await (await call(activityPath,'POST',{discover:true},visitorB)).json();
assert.ok(individual.entries.find(entry=>entry.id===id).comments.some(item=>item.body==='답글'));
await send({type:'vote',vote:'like'},visitorB);
await send({type:'vote',vote:'like'},visitorB);
const likes = await (await call(activityPath,'POST',{targets:[id]},visitorB)).json();
assert.equal(likes.entries[0].likes[0].message,'게시글 공감');
const inbox = await (await call(activityPath,'POST',{posts:[{id,token:'a'.repeat(64)}]},visitorA)).json();
assert.equal(inbox.entries[0].notifications.filter(item=>item.kind==='like'&&item.createdAt).length,1);
console.log('Article paragraphs, hashtags, shared discussion, scoped activity and notifications verified.');
