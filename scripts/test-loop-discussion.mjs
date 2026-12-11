import { simulatedViews } from '../public/loop-view-simulation.mjs';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { handlerFor } from '../lib/loop-live-publication.mjs';
import { articleLinks, articleParagraphs, readHashtags } from '../public/loop-post-content.mjs';
import { boardPagination, boardViewMode, galleryPageSize } from '../public/loop-board-navigation.mjs';
import { configuredLoopOperator, isLoopOperator, operatorSession } from '../lib/loop-operator.mjs';
import { categoryShortsGroups, curatedCategoryShorts, curatedShorts, shortsGroupFor } from '../public/loop-shorts-data.mjs';
import { categoryDailyShorts, displayShorts } from '../lib/loop-shorts.mjs';
import { exactPostSchedule } from '../lib/loop-post-schedule.mjs';

assert.deepEqual(articleParagraphs('첫 문장입니다. 두 번째 문장입니다.'), ['첫 문장입니다.', '두 번째 문장입니다.']);
assert.deepEqual(articleParagraphs('첫 줄\n1. 두 번째 줄\n\n다음 문단'), ['첫 줄\n1. 두 번째 줄', '다음 문단']);
assert.deepEqual(readHashtags('#육아, #AI·콘텐츠 #ai·콘텐츠').tags, ['육아', 'AI·콘텐츠']);
assert.ok(readHashtags('#<script>').invalid);
assert.deepEqual(articleLinks('참고 (https://example.com/글?q=1&x=2).').map(item=>item.href).filter(Boolean),['https://example.com/%EA%B8%80?q=1&x=2']);
assert.ok(!articleLinks('javascript:alert(1) https://name:password@example.com').some(item=>item.href));
const shortsDay='2026-12-10';
const carGroup='section-ce85f7c3-cf34-42a1-8488-763ec1596a8e';
const shortsTabs=categoryShortsGroups([['육아/여성','parenting'],['자동차',carGroup]]);
assert.equal(shortsTabs[shortsGroupFor('parenting')],'육아/여성');
assert.equal(curatedCategoryShorts(shortsDay,'parent',shortsTabs.parent).length,3);
assert.equal(displayShorts(curatedShorts(shortsDay)).length,6);
assert.equal(displayShorts(curatedCategoryShorts(shortsDay,carGroup,'자동차'),{},[],{[carGroup]:'자동차'}).length,3);
const travel=displayShorts(curatedCategoryShorts(shortsDay,carGroup,'여행'),{},[],{[carGroup]:'여행'});
assert.equal(new Set(travel.map(item=>item.id)).size,3);
assert.ok(travel.every(item=>item.topic==='여행'&&item.group===carGroup));
const galleryEntries=Array.from({length:33},(_,index)=>index+1);
assert.deepEqual(boardPagination(galleryEntries,2,galleryPageSize),{current:2,pages:3,entries:galleryEntries.slice(16,32)});
assert.deepEqual(boardPagination(galleryEntries,3,galleryPageSize).entries,[33]);
assert.equal(boardPagination(galleryEntries,1).entries.length,15);
assert.equal(boardViewMode('gallery',null),'gallery');
assert.equal(boardViewMode('gallery','list'),'list');
assert.equal(boardViewMode('gallery','gallery'),'gallery');
assert.equal(boardViewMode('list','gallery'),'gallery');
assert.equal(boardViewMode('list',null),'list');
assert.equal(boardViewMode('gallery','unknown'),'gallery');
assert.equal(boardViewMode('trade',null),'gallery');

const separateOperator = configuredLoopOperator({
  LOOP_ADMIN_KEY:'old-test-key',
  LOOP_OPERATOR_USERNAME:'test-operator',
  LOOP_OPERATOR_PASSWORD:'separate-test-password',
});
assert.equal(configuredLoopOperator({LOOP_OPERATOR_PASSWORD:'test-password'}).username,'admin');
const separateLogin = (input,cookie='') => operatorSession(new Request('https://loop.example/api/loop-operator',{
  method:'POST',headers:{Origin:'https://loop.example','Content-Type':'application/json',Cookie:cookie},body:JSON.stringify(input),
}),separateOperator.secret,separateOperator.username,separateOperator.password);
assert.equal((await separateLogin({username:'admin',key:'old-test-key'})).status,403);
assert.equal((await separateLogin({username:'test-operator',key:'old-test-key'})).status,403);
assert.equal((await separateLogin({confirm:true,key:'separate-test-password'})).status,401);
const pendingSession=await separateLogin({username:'test-operator',key:'separate-test-password'});
assert.deepEqual(await pendingSession.json(),{enabled:true,signedIn:true,active:false});
const pendingCookie=pendingSession.headers.get('Set-Cookie').split(';')[0];
assert.equal(isLoopOperator(new Request('https://loop.example',{headers:{Cookie:pendingCookie}}),separateOperator.secret),false);
assert.equal((await separateLogin({confirm:true,key:'old-test-key'},pendingCookie)).status,403);
const separateSession=await separateLogin({confirm:true,key:'separate-test-password'},pendingCookie);
assert.deepEqual(await separateSession.json(),{enabled:true,signedIn:true,active:true});
const separateCookie = separateSession.headers.get('Set-Cookie').split(';')[0];
assert.equal(isLoopOperator(new Request('https://loop.example',{headers:{Cookie:separateCookie}}),separateOperator.secret),true);
assert.equal(isLoopOperator(new Request('https://loop.example',{headers:{Cookie:separateCookie}}),'old-test-key'),false);

const records = new Map();
let etag = 0;
const store = {
  async *list() { yield { blobs: [...records.keys()].map(key => ({ key })) }; },
  async get(key) { return structuredClone(records.get(key)?.data ?? null); },
  async delete(key) { records.delete(key); },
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
const newGroup='section-612231b2-b764-4991-8dbd-0f4ccc52dfbb';
const requests=[];
const shortFixture=async url=>{
  requests.push(url.searchParams.get('q')||url.pathname);
  const items=url.pathname.endsWith('/search')?[{id:{videoId:'abcdefghijk'}}]:[{
    id:'abcdefghijk',snippet:{title:'등산화 끈 묶는 방법 #Shorts',channelTitle:'걷기'},contentDetails:{duration:'PT30S'},status:{privacyStatus:'public',embeddable:true},
  }];
  return Response.json({items});
};
const hiking={day:shortsDay,group:newGroup,name:'등산'};
await store.setJSON('daily-category-shorts/'+newGroup,{day:shortsDay,name:'등산',items:[]},{onlyIfNew:true});
assert.equal((await categoryDailyShorts(store,'test-api-key',hiking,shortFixture))[0].topic,'등산');
assert.equal((await categoryDailyShorts(store,'test-api-key',hiking,shortFixture))[0].id,'abcdefghijk');
assert.deepEqual(requests,['등산 쇼츠','/youtube/v3/videos']);
const failure=async()=>Response.json({}, {status:503});
const later=Date.now()+16*60*1000;
assert.equal((await categoryDailyShorts(store,'test-api-key',hiking,failure,later))[0].id,'abcdefghijk');
assert.equal((await categoryDailyShorts(store,'test-api-key',{...hiking,name:'음악'},failure,later)).length,0);
records.delete('daily-category-shorts/'+newGroup);
const id = '1ae631e1-8930-4246-ad72-b3348c921136';
const detail = '/live-posts/'+id;
const post = '/api/public-posts/'+id;
const discussion = post+'/discussion';
const handle = handlerFor(store, { 'work-talk': '부업 수다' }, origin);
const testPassword=Buffer.from('게시글 테스트 7번').toString('base64url');
function call(path, method = 'GET', body, headers = {}) {
  return handle(new Request(origin+path, {
    method, body: body && JSON.stringify(body),
    headers: { Origin: origin, 'Content-Type': 'application/json', 'X-Loop-Post-Password':testPassword, ...headers },
  }));
}
const created = await call(post, 'PUT', {
  title: '<테스트 게시글>', body: 'LOOP 운영팀 시작글\n\n본문 <그대로>. 다음 문장.', boardId: 'work-talk',
  tags: ['재택업무','일정관리'],
}, { 'X-Loop-Edit-Token': 'a'.repeat(64) });
assert.equal(created.status, 201);
const {createdAt:postCreatedAt}=await created.json();
const page = await call(detail);
const html = await page.text();
assert.ok(html.includes('href="'+origin+detail+'"'));
assert.ok(html.includes('본문 &lt;그대로&gt;'));
assert.ok(html.includes('</p><p class="published">다음 문장.'));
assert.ok(html.includes('<li>#재택업무</li><li>#일정관리</li>'));
assert.ok(html.includes('<span>익명</span>'));
assert.match(html, /data-post-actions><summary aria-label="게시글 더보기">···<\/summary>/);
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
assert.ok(html.includes('href="/boards/work-talk"'));
assert.ok(!html.includes('최신 공개 글'));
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

state = await (await send({ type: 'comment', author: '첫 독자', body: '첫 댓글', password: 'parent-fixture' })).json();
const [comment] = state.comments;
assert.equal(comment.passwordProtected,true);
assert.ok(!Object.hasOwn(comment,'password'));
assert.ok(comment.own);
assert.ok(!('owner' in comment));
state = await (await send({ type: 'comment', body: '답글', parent: comment.id, author:'둘째 독자', password: 'reply-fixture' }, visitorB)).json();
assert.equal(state.commentCount, 2);
assert.equal(state.comments[1].parent, comment.id);
assert.equal(state.comments[0].own, false);
assert.equal((await send({ type: 'edit', id: comment.id, body: '다른 사람의 수정' }, visitorB)).status, 403);
assert.equal((await send({ type: 'delete', id: comment.id, password:'wrong-pass' }, visitorA)).status,403);
assert.equal((await send({ type: 'comment', body:'비밀번호 없음' }, { Cookie:(await call(detail)).headers.get('set-cookie').split(';')[0] })).status,400);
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
state = await (await send({ type: 'edit', id: comment.id, body: '수정한 댓글', password: 'parent-fixture' }, visitorB)).json();
assert.equal(state.comments[0].body, '수정한 댓글');
state = await (await send({ type: 'delete', id: comment.id, password: 'parent-fixture' }, visitorB)).json();
assert.equal(state.commentCount, 1);
assert.ok(state.comments[0].deleted);
assert.equal(state.comments[1].body, '답글');

const updated = await (await call(detail)).text();
assert.ok(updated.includes('data-count="commentCount">1'));
assert.ok(updated.includes('data-count="views">'+(2+simulatedViews(id,postCreatedAt).count)+'<'));
const listedPost=(await (await call('/api/public-posts')).json()).posts.find(post=>post.id===id);
assert.equal(listedPost.views,2);
const sitemap = await (await call('/live-sitemap.xml')).text();
assert.ok(sitemap.includes(origin+detail));
assert.equal((sitemap.match(/<loc>/g) || []).length, 1);

const sample = '/api/public-samples/work-talk/discussion';
const samplePage = await call(sample);
const sampleCookie = { Cookie: samplePage.headers.get('set-cookie').split(';')[0] };
const sampleState = await samplePage.json();
assert.equal(sampleState.commentCount, 2);
assert.equal(sampleState.comments[1].parent, sampleState.comments[0].id);
const sampleReply = await call(sample, 'POST', { type:'comment', body:'익명 참여', author:'비회원', parent:sampleState.comments[0].id, password:'anon-fixture' }, sampleCookie);
assert.equal(sampleReply.status, 200);
assert.equal((await sampleReply.json()).comments.at(-1).author, '비회원');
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

const operatorSecret = 'fixture-key';
const adminHandle = handlerFor(store, { 'work-talk':'부업 수다', notices:'공지사항' }, origin, operatorSecret);
function adminCall(path, method='GET', body, headers={}) {
  return adminHandle(new Request(origin+path,{
    method, body:body===undefined?undefined:JSON.stringify(body),
    headers:{Origin:origin,'Content-Type':'application/json',...headers},
  }));
}
const sessionPath='/api/loop-operator';
const bannerPath='/api/loop-post-banners';
const moderation=post+'?status=hidden';
assert.deepEqual(await (await adminCall(sessionPath)).json(),{enabled:true,signedIn:false,active:false});
assert.equal((await adminCall(sessionPath,'POST',{key:'wrong'})).status,403);
assert.equal((await adminCall(moderation,'PATCH')).status,403);
assert.equal((await adminCall(bannerPath+'?manage=1')).status,403);
assert.equal((await adminCall(sessionPath,'POST',{key:operatorSecret})).status,403);
assert.equal((await adminCall(sessionPath,'POST',{username:'member',key:operatorSecret})).status,403);
const operatorLoginResult=await adminCall(sessionPath,'POST',{username:'admin',key:operatorSecret});
const signedInHeaders={Cookie:operatorLoginResult.headers.get('Set-Cookie').split(';')[0]};
assert.equal((await adminCall(bannerPath+'?manage=1','GET',undefined,signedInHeaders)).status,403);
assert.equal((await adminCall(moderation,'PATCH',undefined,signedInHeaders)).status,403);
assert.equal((await adminCall('/api/public-samples/work-talk?status=hidden','PATCH',undefined,signedInHeaders)).status,403);
assert.equal((await adminCall('/api/public-posts?manage=1','GET',undefined,signedInHeaders)).status,403);
const session=await adminCall(sessionPath,'POST',{confirm:true,key:operatorSecret},signedInHeaders);
const sessionCookie=session.headers.get('set-cookie');
assert.match(sessionCookie,/__Host-loop-operator=.*; Path=\/; Secure; HttpOnly; SameSite=Strict/);
const operatorHeaders={ Cookie:sessionCookie.split(';')[0] };
assert.equal((await (await adminCall(sessionPath,'GET',undefined,operatorHeaders)).json()).active,true);
assert.equal((await adminCall(moderation,'PATCH',undefined,{Cookie:operatorHeaders.Cookie+'0'})).status,403);
assert.equal((await adminCall(moderation,'PATCH',undefined,{...operatorHeaders,Origin:'https://other.example'})).status,403);
assert.equal((await adminCall(moderation,'PATCH',undefined,operatorHeaders)).status,200);
assert.equal((await adminCall(detail)).status,404);
assert.equal((await adminCall(discussion)).status,404);
assert.match((await adminCall(detail,'GET',undefined,operatorHeaders)).headers.get('x-robots-tag'), /noindex/);
assert.ok(!(await (await adminCall('/live-sitemap.xml')).text()).includes(id));
assert.equal((await adminCall('/api/public-posts?manage=1')).status,403);
const adminPosts=await (await adminCall('/api/public-posts?manage=1','GET',undefined,operatorHeaders)).json();
assert.equal(adminPosts.posts.find(post=>post.id===id).hidden,true);
assert.equal((await adminCall(post+'?status=public','PATCH',undefined,operatorHeaders)).status,200);
assert.equal((await adminCall(detail)).status,200);
assert.ok((await (await adminCall('/live-sitemap.xml')).text()).includes(id));

const noticeId='6f5da7f0-8c94-40f0-b4bc-10b4a7b07e35';
const noticePath='/api/public-posts/'+noticeId;
const noticeData={title:'운영 공지',body:'이번 주 안내입니다.',boardId:'notices'};
const noticeToken={'X-Loop-Edit-Token':'c'.repeat(64)};
assert.equal((await adminCall(noticePath,'PUT',noticeData,noticeToken)).status,403);
assert.equal((await adminCall(noticePath,'PUT',noticeData,{...noticeToken,...operatorHeaders})).status,201);
assert.ok((await (await adminCall('/live-sitemap.xml')).text()).includes(noticeId));
assert.equal((await adminCall(noticePath+'?status=deleted','PATCH',undefined,operatorHeaders)).status,200);
assert.equal((await adminCall('/live-posts/'+noticeId)).status,404);
assert.equal((await adminCall(noticePath,'PUT',noticeData,{...noticeToken,...operatorHeaders})).status,404);

const image='data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jMioAAAAASUVORK5CYII=';
const ad={title:'본문 광고',image,link:'https://example.com/'};
assert.equal((await adminCall(bannerPath,'PUT',ad)).status,403);
assert.equal((await adminCall(bannerPath,'PUT',{...ad,link:'javascript:alert(1)'},operatorHeaders)).status,400);
assert.equal((await adminCall(bannerPath,'PUT',ad,operatorHeaders)).status,200);
assert.equal((await adminCall(bannerPath,'PUT',{...ad,start:Date.now()+3600000},operatorHeaders)).status,200);
const publicBanners=await (await adminCall(bannerPath)).json();
assert.equal(publicBanners.banners.length,1);
assert.equal(publicBanners.banners[0].image,undefined);
const withBanner=await (await adminCall(detail)).text();
assert.ok(withBanner.includes('<img src="'+publicBanners.banners[0].imagePath+'"'));
assert.ok(withBanner.indexOf('class="loop-metrics"')<withBanner.indexOf('data-loop-post-banner'));
assert.equal((await adminCall(publicBanners.banners[0].imagePath)).headers.get('content-type'),'image/png');
const allBanners=await (await adminCall(bannerPath+'?manage=1','GET',undefined,operatorHeaders)).json();
assert.equal(allBanners.banners.length,2);
assert.equal((await adminCall(allBanners.banners[1].imagePath)).status,404);
assert.equal((await adminCall(allBanners.banners[0].imagePath,'DELETE',undefined,operatorHeaders)).status,200);
assert.equal((await (await adminCall(bannerPath)).json()).banners.length,0);
const directSidebarPath='/api/loop-placements/sidebar';
const scheduledUntil=Date.now()+60_000;
assert.equal((await adminCall(directSidebarPath,'PUT',{config:{mode:'off',directEnabled:true}},operatorHeaders)).status,200);
for(let index=0;index<9;index++){
  assert.equal((await adminCall(directSidebarPath,'PUT',{...ad,slot:0,index,start:scheduledUntil-120_000,end:scheduledUntil},operatorHeaders)).status,200);
  assert.equal((await adminCall(bannerPath,'PUT',{...ad,title:'배너 '+index},operatorHeaders)).status,200);
}
const directSidebar=await (await adminCall(directSidebarPath)).json();
assert.equal(directSidebar.config.directEnabled,true);
assert.equal(directSidebar.slots[0].length,9);
const promoPath='/api/loop-placements/promo';
const promoAd={...ad,slot:0,start:scheduledUntil-120_000,end:scheduledUntil};
assert.equal((await adminCall(promoPath,'PUT',promoAd)).status,403);
assert.equal((await adminCall(promoPath,'PUT',{...promoAd,slot:1},operatorHeaders)).status,400);
for(const title of ['홍보 배너 A','홍보 배너 B','홍보 배너 C']){
  assert.equal((await adminCall(promoPath,'PUT',{...promoAd,title},operatorHeaders)).status,200);
}
assert.equal((await adminCall(promoPath,'PUT',{...promoAd,title:'예약 광고',start:scheduledUntil,end:scheduledUntil+60_000},operatorHeaders)).status,200);
const promo=await (await adminCall(promoPath)).json();
assert.deepEqual(promo.slots[0].map(item=>item.title),['홍보 배너 A','홍보 배너 B','홍보 배너 C']);
assert.equal((await adminCall(promo.slots[0][0].image)).headers.get('content-type'),'image/png');
assert.equal((await (await adminCall(directSidebarPath)).json()).slots[0].length,9);
assert.equal((await adminCall(promo.slots[0][0].image,'DELETE',undefined,operatorHeaders)).status,200);
assert.equal((await (await adminCall(promoPath)).json()).slots[0].length,2);
assert.equal((await (await adminCall(bannerPath)).json()).banners.length,9);
assert.match((await (await adminCall(detail)).text()),/data-loop-post-banner[\s\S]*data-comment-list/);
const logoutResult=await adminCall(sessionPath,'DELETE',undefined,operatorHeaders);
assert.match(logoutResult.headers.get('set-cookie'),/Max-Age=0/);
console.log('Operator access, moderation, notice publishing, homepage listing and scheduled post banners verified.');

const sampleManagement='/api/public-samples/work-talk';
const sampleDiscussion=sampleManagement+'/discussion';
assert.equal((await adminCall(sampleManagement+'?status=hidden','PATCH')).status,403);
assert.equal((await adminCall(sampleManagement+'?status=hidden','PATCH',undefined,{...operatorHeaders,Origin:'https://other.example'})).status,403);
assert.equal((await adminCall(sampleManagement+'?status=hidden','PATCH',undefined,operatorHeaders)).status,200);
assert.equal((await adminCall(sampleDiscussion)).status,404);
assert.equal((await adminCall(sampleDiscussion,'GET',undefined,operatorHeaders)).status,200);
assert.equal((await (await adminCall('/api/public-posts')).json()).sampleStatuses['work-talk'],'hidden');
assert.equal((await adminCall(sampleManagement+'?status=public','PATCH',undefined,operatorHeaders)).status,200);
assert.equal((await adminCall(sampleDiscussion)).status,200);
assert.equal((await adminCall(sampleManagement+'?status=deleted','PATCH',undefined,operatorHeaders)).status,200);
assert.equal((await adminCall(sampleDiscussion,'GET',undefined,operatorHeaders)).status,404);
assert.equal((await (await adminCall('/api/public-posts')).json()).sampleStatuses['work-talk'],'deleted');
assert.equal((await adminCall('/api/public-samples/parent-groupbuy?status=hidden','PATCH',undefined,operatorHeaders)).status,200);
console.log('Built-in posts can be hidden, restored and deleted by site operators.');

const videoId = '774583b3-aa30-45d3-9875-61eebb9fab2c';
const videoArticle = '/live-posts/'+videoId;
const videoPost = '/api/public-posts/'+videoId;
const videoAPI = videoPost+'/video';
const videoToken = 'c'.repeat(64);
const videoHeaders = { 'X-Loop-Edit-Token': videoToken, 'X-Loop-Post-Password':testPassword };
const memberHeaders = { Cookie: 'test-member=1' };
const uploaded = new Set();
let videoSequence=0;
const media = {
  prepare: async (prefix,type,size) => type==='video/mp4'&&size>0&&size<=50_000_000
    ? {path:prefix+'3d2fa636-86ff-4af9-9a1c-'+String(++videoSequence).padStart(12,'0')+'.mp4',url:'https://storage.example/signed-upload'} : null,
  exists: async path => uploaded.has(path),
  playback: async () => 'https://storage.example/signed-download',
  remove: async path => { uploaded.delete(path); },
};
const videoHandler = handlerFor(store, {'work-talk':'부업 수다'}, origin, operatorSecret, {
  video:media, member:async request=>request.headers.get('cookie')===memberHeaders.Cookie,
});
const videoCall = (path, method = 'GET', body, headers = {}) => videoHandler(new Request(origin+path,{
  method,body:body&&JSON.stringify(body),
  headers:{Origin:origin,'Content-Type':'application/json',...headers},
}));
const uploadRequest = videoAPI+'?type=video%2Fmp4&size=1024';
assert.equal((await videoCall(uploadRequest,'POST',null,{...videoHeaders,Origin:'https://other.example'})).status,403);
assert.equal((await videoCall(uploadRequest.replace('1024','50000001'),'POST',null,videoHeaders)).status,400);
const target = await (await videoCall(uploadRequest,'POST',null,videoHeaders)).json();
const videoInput = {boardId:'work-talk',title:'첨부 영상',body:'링크 없이 게시',video:target.path};
assert.equal((await videoCall(videoPost,'PUT',videoInput,videoHeaders)).status,409);
uploaded.add(target.path);
assert.equal((await videoCall(videoPost,'PUT',videoInput,videoHeaders)).status,201);
assert.equal((await videoCall(videoAPI)).headers.get('location'),'https://storage.example/signed-download');
assert.match(await (await videoCall(videoArticle)).text(),/<video class="attach" controls/);
assert.equal((await videoCall(videoPost,'PUT',{...videoInput,body:'참고 https://example.com/?a=1&b=2.'},videoHeaders)).status,200);
assert.match(await (await videoCall(videoArticle)).text(),/href="https:\/\/example\.com\/\?a=1&amp;b=2" target="_blank" rel="ugc noopener noreferrer"/);
const photoData='data:image/png;base64,iVBORw0KGgo=';
const inlineFormat=[
  {align:'left',runs:[{text:'첫 문단',background:'#d6edff'}]},
  {media:'photo'},
  {align:'left',runs:[{text:'두 번째 문단'}]},
  {media:'video'},
  {align:'left',runs:[{text:'마지막 문단'}]},
];
const inlineInput={...videoInput,photo:photoData,photoWidth:280,body:'첫 문단\n두 번째 문단\n마지막 문단',format:inlineFormat,tags:['드라이브']};
assert.equal((await videoCall(videoPost,'PUT',inlineInput,videoHeaders)).status,200);
const inlinePage=await (await videoCall(videoArticle)).text();
assert.match(inlinePage,/background-color:#d6edff">첫 문단[\s\S]*width="280"[\s\S]*두 번째 문단[\s\S]*<video class="attach"[\s\S]*마지막 문단/);
assert.equal((inlinePage.match(/class="attach"/g)||[]).length,2);
assert.match(inlinePage,/<li>#드라이브<\/li>/);
assert.equal((await videoCall(videoPost,'PUT',{...inlineInput,photo:''},videoHeaders)).status,400);
assert.equal((await videoCall(videoPost,'PUT',{...inlineInput,format:[...inlineFormat,{media:'video'}]},videoHeaders)).status,400);
const publicVideoList = (await (await videoCall('/api/public-posts')).json()).posts;
assert.equal(publicVideoList.find(item=>item.id===videoId).kind,'video');
assert.equal(publicVideoList.find(item=>item.id===videoId).preview,videoAPI);
const passwordOnly={'X-Loop-Post-Password':testPassword};
const recovery=(await (await videoCall(videoPost+'/manage','POST',null,passwordOnly)).json());
const grantHeader={'X-Loop-Post-Grant':recovery.grant};
assert.equal(recovery.post.video,videoAPI);
assert.equal((await videoCall(uploadRequest,'POST',null,grantHeader)).status,200);
assert.equal((await videoCall(videoPost,'PUT',{...videoInput,body:'다른 브라우저에서 영상 글 수정'},grantHeader)).status,200);
assert.equal((await videoCall(videoPost,'PUT',{...videoInput,boardId:'parent-talk'},grantHeader)).status,403);
assert.equal((await videoCall(videoPost,'DELETE',null,{...grantHeader,Origin:'https://other.example'})).status,403);
assert.equal((await videoCall(videoPost,'PUT',{...videoInput,public:false},videoHeaders)).status,403);
assert.equal((await videoCall(videoPost,'PUT',{...videoInput,public:false},{...videoHeaders,...memberHeaders})).status,200);
const privateVideo=await videoCall(videoArticle);
assert.equal(privateVideo.status,403);
assert.ok(!(await privateVideo.text()).includes('링크 없이 게시'));
assert.equal((await videoCall(videoAPI)).status,404);
assert.equal((await videoCall(videoAPI,'GET',null,memberHeaders)).status,302);
assert.equal((await videoCall(videoArticle,'GET',null,memberHeaders)).headers.get('X-Robots-Tag'),'noindex');
assert.ok(!(await (await videoCall('/live-sitemap.xml')).text()).includes(videoId));
assert.ok((await (await videoCall('/api/public-posts?members=1','GET',null,memberHeaders)).json()).posts.some(item=>item.id===videoId));
assert.ok(!(await (await videoCall('/api/public-posts?members=1')).json()).posts.some(item=>item.id===videoId));
assert.equal((await videoCall(videoPost,'DELETE',null,videoHeaders)).status,204);
assert.ok(!uploaded.has(target.path));
assert.equal((await videoCall(videoAPI)).status,404);
console.log('Direct video publishing, separate browser playback, member access, and attachment removal verified.');
const ownedId='774583b3-aa30-45d3-9875-61eebb9fadde';
const ownedPath='/api/public-posts/'+ownedId;
const ownedDetail='/live-posts/'+ownedId;
const memberStoreHandler=handlerFor(store,{'work-talk':'부업 수다','parent-talk':'육아수다'},origin,operatorSecret,{
  video:media,
  member:async request=>{
    const cookie=request.headers.get('cookie')||'';
    if(cookie.includes('named-member=1'))return {id:'account-1',nickname:'서버 닉네임'};
    if(cookie.includes('other-member=1'))return {id:'account-2',nickname:'다른 회원'};
    return null;
  },
});
const memberRequest=(path,method='GET',body,headers={})=>memberStoreHandler(new Request(origin+path,{
  method,body:body&&JSON.stringify(body),headers:{Origin:origin,'Content-Type':'application/json',...headers},
}));
const ownerSession={Cookie:'named-member=1'},otherSession={Cookie:'other-member=1'};
const authorPost={title:'회원 게시글',body:'본문',boardId:'work-talk',nickname:'서버 닉네임'};
assert.equal((await memberRequest(ownedPath,'PUT',authorPost,{...ownerSession,'X-Loop-Edit-Token':videoToken})).status,201);
assert.match(await (await memberRequest(ownedDetail)).text(),/data-author-action hidden/);
assert.match(await (await memberRequest(ownedDetail,'GET',undefined,ownerSession)).text(),/data-author-action href/);
assert.deepEqual(await (await memberRequest(ownedPath+'/manage','GET',undefined,ownerSession)).json(),{canManage:true,passwordRequired:false});
assert.equal((await memberRequest(ownedPath+'/manage','POST',null,otherSession)).status,403);
assert.equal((await memberRequest(ownedPath+'/manage','POST',null,ownerSession)).status,200);
assert.equal((await memberRequest(ownedPath,'PUT',{...authorPost,title:'수정한 제목'},{...otherSession,'X-Loop-Edit-Token':videoToken})).status,403);
assert.equal((await memberRequest(ownedPath,'PUT',{...authorPost,title:'수정한 제목'},ownerSession)).status,200);
const discussionPath=ownedPath+'/discussion';
const visitorCookie=(await memberRequest(discussionPath)).headers.get('set-cookie').split(';')[0];
const anotherVisitor=(await memberRequest(discussionPath)).headers.get('set-cookie').split(';')[0];
const ownerDiscussion={Cookie:ownerSession.Cookie+'; '+visitorCookie};
const ownerOtherBrowser={Cookie:ownerSession.Cookie+'; '+anotherVisitor};
const strangerDiscussion={Cookie:otherSession.Cookie+'; '+visitorCookie};
assert.equal((await (await memberRequest(discussionPath,'GET',undefined,ownerDiscussion)).json()).memberComment,true);
assert.equal((await (await memberRequest(discussionPath,'GET',undefined,{Cookie:visitorCookie})).json()).memberComment,false);
assert.equal((await memberRequest(discussionPath,'POST',{type:'comment',body:'비회원',password:'1234'},{Cookie:visitorCookie})).status,400);
assert.equal((await memberRequest(discussionPath,'POST',{type:'comment',author:'비회원',body:'비회원'},{Cookie:visitorCookie})).status,400);
const asMember=await (await memberRequest(discussionPath,'POST',{type:'comment',body:'회원 댓글',author:'가짜 이름'},ownerDiscussion)).json();
const ownComment=asMember.comments[0];
assert.equal(ownComment.author,'서버 닉네임');
assert.equal(ownComment.passwordProtected,false);
assert.equal((await memberRequest(discussionPath,'POST',{type:'edit',id:ownComment.id,body:'가로챈 수정'},strangerDiscussion)).status,403);
assert.equal((await memberRequest(discussionPath,'POST',{type:'edit',id:ownComment.id,body:'다른 브라우저에서 수정'},ownerOtherBrowser)).status,200);
const replyFromMember=await memberRequest(discussionPath,'POST',{type:'comment',parent:ownComment.id,body:'회원 답글'},strangerDiscussion);
assert.equal(replyFromMember.status,200);
assert.equal((await replyFromMember.json()).comments[1].author,'다른 회원');
assert.equal((await memberRequest(discussionPath,'POST',{type:'comment',parent:ownComment.id,body:'비회원 답글',author:'비회원',password:'1234'},{Cookie:anotherVisitor})).status,200);
const operatorCommentHeaders={Cookie:signedInHeaders.Cookie+'; '+visitorCookie};
const confirmedCommentHeaders={Cookie:operatorHeaders.Cookie+'; '+anotherVisitor};
assert.equal((await (await memberRequest(discussionPath,'GET',undefined,operatorCommentHeaders)).json()).memberComment,true);
const operatorReply=await memberRequest(discussionPath,'POST',{type:'comment',parent:ownComment.id,body:'운영자 답글'},operatorCommentHeaders);
assert.equal(operatorReply.status,200);
const savedOperatorReply=(await operatorReply.json()).comments.at(-1);
assert.equal(savedOperatorReply.author,'운영자');
assert.equal(savedOperatorReply.passwordProtected,false);
assert.equal((await memberRequest(discussionPath,'POST',{type:'edit',id:savedOperatorReply.id,body:'다른 브라우저에서 작성자 확인'},confirmedCommentHeaders)).status,200);
assert.equal((await memberRequest(discussionPath,'POST',{type:'edit',id:savedOperatorReply.id,body:'다른 사용자 수정'},{Cookie:visitorCookie})).status,403);
assert.equal((await (await memberRequest(discussionPath,'GET',undefined,confirmedCommentHeaders)).json()).memberComment,true);
const sampleOperatorDiscussion='/api/public-samples/parent-talk/discussion';
assert.equal((await memberRequest(sampleOperatorDiscussion,'POST',{type:'comment',body:'운영자 댓글'},confirmedCommentHeaders)).status,200);
const reportPath='/api/loop-post-reports';
const reportData={postId:ownedId,reason:'광고·도배'};
assert.equal((await memberRequest(reportPath,'POST',{...reportData,reason:'잘못된 사유'},{Cookie:visitorCookie})).status,400);
assert.equal((await memberRequest(reportPath,'POST',reportData,{Cookie:visitorCookie})).status,201);
const duplicate=await memberRequest(reportPath,'POST',reportData,{Cookie:visitorCookie});
assert.equal((await duplicate.json()).duplicate,true);
assert.equal((await memberRequest(reportPath)).status,403);
const reportList=await (await memberRequest(reportPath,'GET',undefined,operatorHeaders)).json();
assert.equal(reportList.reports.length,1);
assert.equal(reportList.reports[0].href,ownedDetail);
assert.equal(reportList.reports[0].reason,'광고·도배');
assert.equal((await memberRequest(ownedPath,'DELETE',null,otherSession)).status,403);
assert.equal((await memberRequest(ownedPath,'DELETE',null,ownerSession)).status,204);
console.log('Authenticated post ownership, member comments, and required guest credentials verified.');


const manyId='ef0874f3-e6be-4dd3-b142-939a890a7515';
const manyPost='/api/public-posts/'+manyId;
const [photoA,photoB,videoA,videoB]=['a','b','c','d'].map(last=>'10c30fed-ee86-471f-a2c6-c49e4384934'+last);
const photoUrlA=manyPost+'/photo/'+photoA,photoUrlB=manyPost+'/photo/'+photoB;
const pixels=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jMioAAAAASUVORK5CYII=','base64');
async function addPhoto(path){
  return videoHandler(new Request(origin+path,{method:'POST',headers:{Origin:origin,'Content-Type':'image/png',...videoHeaders},body:pixels}));
}
assert.equal((await addPhoto(photoUrlA)).status,201);
assert.equal((await addPhoto(photoUrlB)).status,201);
assert.equal((await videoCall(photoUrlA)).status,404);
const paths=[];
for(let index=0;index<2;index++){
  const target=await (await videoCall(manyPost+'/video?type=video%2Fmp4&size=1024','POST',null,videoHeaders)).json();
  uploaded.add(target.path);paths.push(target.path);
}
const paragraph=text=>({align:'left',runs:[{text}]});
const mediaBlock=(media,align)=>({media,align});
const many={
  boardId:'work-talk',title:'여러 첨부',body:'첫 문단\n두 번째 문단',
  format:[paragraph('첫 문단'),mediaBlock(photoB,'center'),mediaBlock(videoA,'right'),paragraph('두 번째 문단'),mediaBlock(photoA,'wrong'),mediaBlock(videoB)],
  attachments:[{id:photoA,kind:'photo',width:220},{id:photoB,kind:'photo',width:410},{id:videoA,kind:'video',path:paths[0]},{id:videoB,kind:'video',path:paths[1]}],
};
assert.equal((await videoCall(manyPost,'PUT',many,videoHeaders)).status,201);
const manyDetail='/live-posts/'+manyId;
const renderedMany=await (await videoCall(manyDetail)).text();
assert.match(renderedMany,new RegExp('첫 문단[\\s\\S]*width="410"[^>]*'+photoB+'[\\s\\S]*'+videoA+'[\\s\\S]*두 번째 문단[\\s\\S]*width="220"[^>]*'+photoA+'[\\s\\S]*'+videoB));
assert.match(renderedMany, /class="post-attachment-align" data-align="center"><img/);
assert.match(renderedMany, /class="post-attachment-align" data-align="right"><video/);
assert.doesNotMatch(renderedMany, /data-align="wrong"/);
assert.deepEqual(Buffer.from(await (await videoCall(photoUrlB)).arrayBuffer()),pixels);
assert.equal((await videoCall(manyPost+'/video/'+videoB)).status,302);
const auth=await (await videoCall(manyPost+'/manage','POST',null,passwordOnly)).json();
assert.deepEqual(auth.post.format.filter(block=>block.media).map(block=>block.align||'left'),['center','right','left','left']);
assert.deepEqual(auth.post.attachments.map(asset=>asset.id),[photoB,videoA,photoA,videoB]);
const kept={...many,format:[mediaBlock(photoA,'right'),paragraph('첫 문단'),mediaBlock(videoB,'center'),paragraph('두 번째 문단')],attachments:[{id:photoA,kind:'photo',width:300},{id:videoB,kind:'video'}]};
assert.equal((await videoCall(manyPost,'PUT',kept,{'X-Loop-Post-Grant':auth.grant})).status,200);
assert.equal((await videoCall(photoUrlB)).status,404);
assert.ok(![...records.keys()].some(key=>key.endsWith('/'+photoB)));
assert.equal(uploaded.has(paths[0]),false);
assert.equal(uploaded.has(paths[1]),true);
assert.match(await (await videoCall(manyDetail)).text(),new RegExp('width="300"[^>]*'+photoA+'[\\s\\S]*첫 문단'));
assert.equal((await videoCall(manyPost,'DELETE',null,videoHeaders)).status,204);
assert.equal((await videoCall(photoUrlA)).status,404);
assert.equal(uploaded.has(paths[1]),false);
console.log('Multiple photos and videos retain independent positions and widths across edits.');


const fixedTime=Date.parse('2026-12-10T03:00:00Z');
assert.equal(exactPostSchedule({date:'2026-12-10',time:'11:59'},fixedTime),null);
assert.equal(exactPostSchedule({date:'2026-12-10',time:'12:00'},fixedTime),null);
assert.equal(exactPostSchedule({date:'2026-02-30',time:'13:30'},fixedTime),null);
assert.equal(exactPostSchedule({date:'2026-12-10',time:'24:00'},fixedTime),null);
assert.equal(exactPostSchedule({date:'2026-12-10',time:'12:35'},fixedTime),Date.parse('2026-12-10T03:35:00Z'));
assert.equal(exactPostSchedule({date:'2026-12-11',time:'00:00'},fixedTime),Date.parse('2026-12-10T15:00:00Z'));
const tomorrow=new Date(Date.now()+33*3600000).toISOString().slice(0,10);
const scheduledId='774583b3-aa30-45d3-9875-61eebb9fab2e';
const scheduledPost='/api/public-posts/'+scheduledId;
const scheduledArticle='/live-posts/'+scheduledId;
const queue='/api/loop-scheduled-posts';
const scheduleInput={boardId:'work-talk',title:'예약 글',body:'예약된 사진과 영상',photo:image,schedule:{date:tomorrow,time:'10:35'}};
const scheduledHeaders={...operatorHeaders,'X-Loop-Edit-Token':'d'.repeat(64)};
assert.equal((await videoCall(scheduledPost,'PUT',scheduleInput,videoHeaders)).status,403);
assert.equal((await videoCall(scheduledPost,'PUT',scheduleInput,signedInHeaders)).status,400);
assert.equal((await videoCall(queue,'GET',undefined,signedInHeaders)).status,403);
const scheduledVideo=await (await videoCall(scheduledPost+'/video?type=video%2Fmp4&size=1024','POST',null,scheduledHeaders)).json();
uploaded.add(scheduledVideo.path);
const scheduledResponse=await videoCall(scheduledPost,'PUT',{...scheduleInput,video:scheduledVideo.path},scheduledHeaders);
assert.equal(scheduledResponse.status,201);
let planned=await scheduledResponse.json();
assert.equal(planned.createdAt,planned.publishAt);
assert.equal(planned.publishAt,Date.parse(tomorrow+'T10:35:00+09:00'));
assert.match(planned.nickname,/\d{2}$/);
assert.equal((await videoCall(scheduledArticle)).status,404);
assert.equal((await videoCall(scheduledPost+'/photo')).status,404);
assert.equal((await videoCall(scheduledPost+'/video')).status,404);
assert.equal((await videoCall(scheduledPost+'/video?scheduled=1')).status,404);
assert.equal((await videoCall(scheduledPost+'/video?scheduled=1','GET',null,operatorHeaders)).status,302);
assert.equal((await videoCall(scheduledPost+'/discussion')).status,404);
assert.ok(!(await (await videoCall('/live-sitemap.xml')).text()).includes(scheduledId));
assert.ok(!(await (await videoCall('/api/public-posts')).json()).posts.some(item=>item.id===scheduledId));
assert.equal((await (await videoCall(queue,'GET',undefined,operatorHeaders)).json()).posts[0].id,scheduledId);
assert.equal((await videoCall(queue+'/'+scheduledId)).status,403);
const draftSchedule=(await (await videoCall(queue+'/'+scheduledId,'GET',undefined,operatorHeaders)).json()).post;
assert.equal(draftSchedule.body,scheduleInput.body);
const revisedSchedule={...scheduleInput,nickname:'위버편집자',photoWidth:260,format:[{align:'center',runs:[{text:scheduleInput.body,bold:true,italic:true,underline:true,size:24,background:'#fff1a8',html:'<script>'}]}],schedule:{date:tomorrow,time:'10:45'}};
assert.equal((await videoCall(scheduledPost+'?scheduled=1','PUT',revisedSchedule,scheduledHeaders)).status,200);
const edited=(await (await videoCall(queue+'/'+scheduledId,'GET',undefined,operatorHeaders)).json()).post;
assert.equal(edited.nickname,'위버편집자');
assert.equal(edited.publishAt,Date.parse(tomorrow+'T10:45:00+09:00'));
assert.equal(edited.videoPath,scheduledVideo.path);
assert.equal(edited.photoWidth,260);
assert.equal(edited.format[0].runs[0].html,undefined);
assert.equal((await videoCall(scheduledPost+'?scheduled=1','PUT',revisedSchedule,videoHeaders)).status,403);
const rerolled=await videoCall(scheduledPost+'?scheduled=1','PUT',{...revisedSchedule,nickname:''},operatorHeaders);
assert.equal(rerolled.status,200);
planned=await rerolled.json();
assert.match(planned.nickname,/\d{2}$/);
const cancelId='774583b3-aa30-45d3-9875-61eebb9fab2f';
assert.equal((await videoCall('/api/public-posts/'+cancelId,'PUT',scheduleInput,scheduledHeaders)).status,201);
assert.equal((await videoCall(queue+'/'+cancelId,'DELETE',undefined,scheduledHeaders)).status,200);
const actualNow=Date.now;
try{
  Date.now=()=>planned.publishAt;
  const liveScheduled=await videoCall(scheduledArticle);
  assert.equal(liveScheduled.status,200);
  const liveHtml=await liveScheduled.text();
  assert.doesNotMatch(liveHtml,/<span>운영팀<\/span>/);
  assert.match(liveHtml,/text-align:center" data-text-align="center.*font-weight:700;font-style:italic;text-decoration:underline;font-size:24px;background-color:#fff1a8/);
  assert.match(liveHtml,/<img class="attach" alt="첨부 이미지" width="260"[\s\S]*<video class="attach"/);
  assert.match(liveHtml,/data-count="views">1</);
  const first=simulatedViews(scheduledId,planned.publishAt,planned.publishAt);
  assert.ok(first.target>=300&&first.target<=800);
  assert.ok(first.nextAt>=planned.publishAt+3*60000&&first.nextAt<=planned.publishAt+5*60000);
  assert.ok(simulatedViews(scheduledId,planned.publishAt,first.nextAt).count>1);
  assert.deepEqual(simulatedViews(scheduledId,planned.publishAt,planned.publishAt+86400000),{count:first.target,target:first.target,nextAt:null});
  assert.equal((await videoCall(scheduledPost+'/photo')).status,200);
  assert.equal((await videoCall(scheduledPost+'/video')).status,302);
  assert.ok((await (await videoCall('/live-sitemap.xml')).text()).includes(scheduledId));
  assert.ok((await (await videoCall('/api/public-posts')).json()).posts.some(item=>item.id===scheduledId));
  assert.equal((await videoCall('/live-posts/'+cancelId)).status,404);
}finally{Date.now=actualNow}
console.log('Operator-only scheduling, timed access to photos and video, cancellation, and sitemap publication verified.');

const guestBoards=handlerFor(store,{'parent-groupbuy':'공구'},origin);
assert.equal((await adminCall('/api/public-samples/parent-groupbuy?status=public','PATCH',undefined,operatorHeaders)).status,200);
const groupbuy='/api/public-samples/parent-groupbuy/discussion';
const guestCall=(path,method='GET',body,headers={})=>guestBoards(new Request(origin+path,{
  method,body:body&&JSON.stringify(body),headers:{Origin:origin,'Content-Type':'application/json',...headers},
}));
const groupbuyStart=await guestCall(groupbuy);
assert.equal(groupbuyStart.status,200);
const groupbuyVisitor={Cookie:groupbuyStart.headers.get('set-cookie').split(';')[0]};
const groupbuyReply={type:'comment',author:'비회원',body:'공구 익명 답글',parent:(await groupbuyStart.json()).comments[0].id};
assert.equal((await guestCall(groupbuy,'POST',groupbuyReply,groupbuyVisitor)).status,400);
assert.equal((await guestCall(groupbuy,'POST',{...groupbuyReply,password:'anon-fixture'},groupbuyVisitor)).status,200);
const groupbuyPost='/api/public-posts/774583b3-aa30-45d3-9875-61eebb9fab30';
const groupbuyInput={boardId:'parent-groupbuy',title:'공구 익명 글',body:'공개 테스트',anonymous:true};
const groupbuyAuthor={'X-Loop-Edit-Token':'f'.repeat(64)};
assert.equal((await guestCall(groupbuyPost,'PUT',groupbuyInput,groupbuyAuthor)).status,400);
assert.equal((await guestCall(groupbuyPost,'PUT',groupbuyInput,{...groupbuyAuthor,'X-Loop-Post-Password':testPassword})).status,201);

const categoryPath='/api/loop-categories';
const parent='section-ce85f7c3-cf34-42a1-8488-763ec1596a8e';
const child='board-252850b1-ad92-4b81-a80c-24969f304624';
const draft=await (await adminCall(categoryPath+'?manage=1','GET',undefined,operatorHeaders)).json();
draft.config.sections.push(['자동차',parent]);
draft.config.boards.push({id:child,parentId:parent,name:'차량 관리'});
draft.config.order.sections=[parent,'parenting','side-work'];
assert.equal((await adminCall(categoryPath,'PUT',draft)).status,403);
assert.equal((await adminCall(categoryPath,'PUT',draft,operatorHeaders)).status,200);
assert.equal((await adminCall(categoryPath,'PUT',draft,operatorHeaders)).status,409);
const categoryPostId='7a491034-e320-46fa-a703-0a823f3ec88a';
const categoryPost='/api/public-posts/'+categoryPostId;
const categoryArticle='/live-posts/'+categoryPostId;
const author={'X-Loop-Edit-Token':'f'.repeat(64)};
const protectedAuthor={...author,'X-Loop-Post-Password':testPassword};
const anonymousPost={boardId:child,title:'자동차 게시판 테스트',body:'차량 관리 정보',anonymous:true};
assert.equal((await adminCall(categoryPost,'PUT',anonymousPost,author)).status,400);
assert.equal((await adminCall(categoryPost,'PUT',anonymousPost,protectedAuthor)).status,201);
const tradeSettings=await (await adminCall(categoryPath+'?manage=1','GET',undefined,operatorHeaders)).json();
tradeSettings.config.options[parent]={layout:'trade',login:false,operatorOnly:true};
assert.equal((await adminCall(categoryPath,'PUT',tradeSettings,operatorHeaders)).status,200);
const tradeId='7a491034-e320-46fa-a703-0a823f3ec88b';
const tradePost='/api/public-posts/'+tradeId;
const trade={boardId:child,title:'전자책 판매',body:'PDF 전자책 소개',nickname:'운영자',price:18000,photo:'data:image/png;base64,AA=='};
assert.equal((await adminCall(tradePost,'PUT',trade,{...protectedAuthor,...memberHeaders})).status,403);
assert.equal((await adminCall(tradePost,'PUT',{...trade,price:-1},{...author,...operatorHeaders})).status,400);
assert.equal((await adminCall(tradePost,'PUT',{...trade,photo:''},{...author,...operatorHeaders})).status,400);
assert.equal((await adminCall(tradePost,'PUT',trade,{...author,...operatorHeaders})).status,201);
assert.equal((await (await adminCall('/api/public-posts')).json()).posts.find(item=>item.id===tradeId).price,18000);
assert.match(await (await adminCall('/live-posts/'+tradeId)).text(),/18,000원/);
assert.equal((await adminCall(tradePost,'PUT',{...trade,price:0},{...author,...operatorHeaders})).status,200);
assert.match(await (await adminCall('/live-posts/'+tradeId)).text(),/loop-trade-price">0원/);
const restoredSettings=await (await adminCall(categoryPath+'?manage=1','GET',undefined,operatorHeaders)).json();
delete restoredSettings.config.options[parent];
assert.equal((await adminCall(categoryPath,'PUT',restoredSettings,operatorHeaders)).status,200);
assert.equal((await adminCall(categoryPost,'PUT',anonymousPost,author)).status,403);
assert.equal((await adminCall(categoryPost,'DELETE',undefined,{...author,'X-Loop-Post-Password':Buffer.from('잘못된 비밀번호').toString('base64url')})).status,403);
const rendered=await (await adminCall(categoryArticle)).text();
assert.ok(rendered.includes('차량 관리')&&rendered.includes('자동차'));
assert.ok(rendered.includes('#manage-post/'+categoryPostId+'/edit'));
assert.ok(!rendered.includes(records.get(categoryPostId).data.password.hash));
const manage=categoryPost+'/manage';
assert.equal((await adminCall(manage,'POST',undefined)).status,400);
assert.equal((await adminCall(manage,'POST',undefined,{...passwordOnly,Origin:'https://other.example'})).status,403);
assert.equal((await adminCall(manage,'POST',undefined,{'X-Loop-Post-Password':Buffer.from('틀린 비밀번호입니다').toString('base64url')})).status,403);
const categoryRecovery=await (await adminCall(manage,'POST',undefined,passwordOnly)).json();
const categoryGrant={'X-Loop-Post-Grant':categoryRecovery.grant};
assert.ok(categoryRecovery.grant);
assert.ok(!JSON.stringify(categoryRecovery).includes(author['X-Loop-Edit-Token']));
assert.equal((await adminCall(categoryPost,'PUT',{...anonymousPost,title:'다른 브라우저에서 제목 수정',photo:'data:image/png;base64,AA=='},categoryGrant)).status,200);
const preview=await adminCall(categoryPost+'/photo');
assert.equal(preview.headers.get('content-type'),'image/png');
assert.deepEqual(Buffer.from(await preview.arrayBuffer()),Buffer.from([0]));
assert.ok((await (await adminCall('/live-sitemap.xml')).text()).includes(categoryPostId));
const update=await (await adminCall(categoryPath+'?manage=1','GET',undefined,operatorHeaders)).json();
update.config.visibility[parent]='hidden';
assert.equal((await adminCall(categoryPath,'PUT',update,operatorHeaders)).status,200);
assert.equal((await adminCall(categoryArticle)).status,404);
assert.equal((await adminCall(categoryPost+'/photo')).status,404);
assert.ok(!(await (await adminCall('/live-sitemap.xml')).text()).includes(categoryPostId));
assert.ok(!(await (await adminCall(categoryPath)).text()).includes('차량 관리'));
const restore=await (await adminCall(categoryPath+'?manage=1','GET',undefined,operatorHeaders)).json();
delete restore.config.visibility[parent];
restore.config.names[child]='자동차 정비';
restore.config.parents[child]='side-work';
assert.equal((await adminCall(categoryPath,'PUT',restore,operatorHeaders)).status,200);
assert.ok((await (await adminCall(categoryArticle)).text()).includes('자동차 정비'));
for(let i=0;i<8;i++)assert.equal((await adminCall(manage,'POST',undefined,{'X-Loop-Post-Password':Buffer.from('틀린 비밀번호입니다').toString('base64url')})).status,403);
assert.equal((await adminCall(manage,'POST',undefined,passwordOnly)).status,429);
assert.equal((await adminCall(categoryPost,'DELETE',undefined,categoryGrant)).status,204);
assert.equal((await adminCall(categoryArticle)).status,404);
assert.equal((await adminCall(manage,'POST',undefined,passwordOnly)).status,404);
console.log('Shared categories, password-only editing from a fresh session, throttling, deletion, and gallery media verified.');
