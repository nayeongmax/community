import { createHash, timingSafeEqual } from 'node:crypto';
import { discussionCookie, discussionSummary, handleDiscussion, readDiscussion } from './loop-discussion.mjs';
import { articleLinks, articleParagraphs, displayHashtags, postNickname, readHashtags } from '../public/loop-post-content.mjs';
import { discussionMarkup } from '../public/loop-discussion-markup.mjs';
import { sampleReplies } from '../public/loop-sample-replies.mjs';
import { handleAccountActivity } from './loop-account-activity.mjs';
import { placements } from './loop-placements.mjs';
import { boardHref } from '../public/loop-board-navigation.mjs';
import { activePostBanners, isLoopOperator, operatorSession, postBanners, sameOrigin, sampleModerationKey } from './loop-operator.mjs';
import { loopOperator } from '../public/loop-site-operator.mjs';

const idPattern = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i;
const tokenPattern = /^[a-f0-9]{64}$/;
const imagePattern = /^data:image\/(?:png|jpeg|webp);base64,[a-z0-9+/=]+$/i;
const isPublic = record => record && (!record.status || record.status==='public');
const pathFor = id => '/live-posts/'+id;
const videoFor = id => '/api/public-posts/'+id+'/video';
const sha = token => createHash('sha256').update(token).digest('hex');
const clean = value => typeof value === 'string' ? value.trim() : '';
const esc = value => String(value).replace(/[&<>"']/g, char => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[char]));
const json = (value, status = 200) => Response.json(value,{status,headers:{'Cache-Control':'no-store'}});
const missing = () => new Response('글을 찾을 수 없습니다.',{status:404,headers:{'Cache-Control':'no-store','X-Robots-Tag':'noindex'}});
function urlOrEmpty(value) {
  try {
    const url=new URL(value);
    return ['https:','http:'].includes(url.protocol)&&!url.username&&!url.password?url.href:'';
  } catch { return '' }
}
function publicRecord(id,record) {
  return {id,boardId:record.boardId,title:record.title,nickname:postNickname(record.nickname)||'익명',body:record.body,tags:displayHashtags(record.tags),link:record.link,photo:record.photo,video:record.video?videoFor(id):undefined,public:record.status!=='members',createdAt:record.createdAt,updatedAt:record.updatedAt,path:pathFor(id)};
}
async function keys(store) {
  const found=[];
  for await(const page of store.list({paginate:true})){
    for(const item of page.blobs){if(idPattern.test(item.key))found.push(item.key)}
  }
  return found;
}
function page(title,description,canonical,content,article,operator=false,section='') {
  const schema=article?JSON.stringify({'@context':'https://schema.org','@type':'Article',headline:title,description,datePublished:article.createdAt,dateModified:article.updatedAt,mainEntityOfPage:String(canonical)}).replace(/</g,'\\u003c'):'';
  const social='<meta property="og:description" content="'+esc(description)+'"><meta property="og:url" content="'+esc(canonical)+'"><meta property="og:type" content="'+(article?'article':'website')+'">'+(schema?'<script type="application/ld+json">'+schema+'</script>':'');
  const footer='<footer class="loop-site-footer"><div class="loop-footer-inner"><nav aria-label="사이트 정보"><a href="/info/terms">이용약관</a><a class="loop-privacy-link" href="/info/privacy">개인정보처리방침</a><a href="/info/guidelines">운영정책</a><a href="/info/guidelines#youth">청소년 보호</a><a href="/info/contact#data-requests">개인정보·삭제 요청</a><a href="/info/contact">고객센터·문의</a></nav><div class="loop-footer-bottom"><div class="loop-footer-operator"><strong>'+esc(loopOperator.name)+'</strong><span>사업자등록번호 '+esc(loopOperator.businessNumber)+'</span><a href="mailto:'+esc(loopOperator.email)+'">'+esc(loopOperator.email)+'</a><a href="tel:'+esc(loopOperator.phone)+'">'+esc(loopOperator.phone)+'</a></div></div></div></footer>';
  const categories=[['전체 글',''],['육아','parenting'],['부업','side-work']];
  const navigation='<header class="loop-site-header"><div class="loop-site-header-inner"><a class="loop-header-brand" href="/loop.html" aria-label="루프 (LOOP) 홈">LOOP</a>'
    +'<nav class="loop-header-categories" aria-label="게시판 카테고리">'+categories.map(([label,id])=>'<a href="'+boardHref(id)+'"'+(section===id?' aria-current="page"':'')+'>'+label+'</a>').join('')+'</nav>'
    +'<div class="loop-header-actions">'+(operator?'<a class="loop-header-link loop-header-admin" href="/loop.html#banner-admin">운영자 패널</a>':'')+'<a class="loop-header-link" href="/loop.html#my">마이페이지</a></div></div></header>';
  return new Response('<!doctype html><html lang="ko"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>'+esc(title)+' · LOOP</title><meta name="description" content="'+esc(description)+'"><link rel="canonical" href="'+esc(canonical)+'"><meta property="og:title" content="'+esc(title)+'">'+social+'<link rel="stylesheet" href="/loop-article.css"><link rel="stylesheet" href="/loop-site-info.css"><link rel="stylesheet" href="/loop-operator.css"><link rel="stylesheet" href="/loop-navigation.css">'+(article?'<script type="module" src="/loop-article.js"></script>':'')+'</head><body class="loop-public">' + navigation + '<main class="loop-public-main">'+content+'</main>'+footer+'</body></html>',{headers:{'Content-Type':'text/html; charset=utf-8','Cache-Control':'no-store','X-Content-Type-Options':'nosniff'}});
}

const koreaDate = new Intl.DateTimeFormat('ko-KR', {
  dateStyle: 'medium', timeStyle: 'short', timeZone: 'Asia/Seoul',
});

function bannerMarkup(banners) {
  const [banner]=banners;
  const visible=banners.length===1;
  let content='';
  if(visible){
    const image='<img src="'+esc(banner.imagePath)+'" alt="'+esc(banner.title)+'" width="1200" height="320"><span>광고</span>';
    content=banner.link?'<a href="'+esc(banner.link)+'" target="_blank" rel="sponsored noopener noreferrer">'+image+'</a>':'<div>'+image+'</div>';
  }
  return '<aside data-loop-post-banner'+(visible?'':' hidden')+' aria-label="본문 광고">'+content+'</aside>';
}

function articleContent(id, post, boardName, summary, canonical, banners) {
  const startLabel = 'LOOP 운영팀 시작글';
  const editorial = post.body.startsWith(startLabel+'\n\n');
  const body = editorial ? post.body.slice(startLabel.length).trimStart() : post.body;
  const date = new Date(post.createdAt);
  const boardPath = boardHref(post.boardId);
  const paragraphs = articleParagraphs(body).map(text=>'<p class="published">'+articleLinks(text).map(part=>part.href
    ? '<a href="'+esc(part.href)+'" target="_blank" rel="ugc noopener noreferrer">'+esc(part.text)+'</a>' : esc(part.text)).join('')+'</p>').join('');
  const tags = displayHashtags(post.tags,editorial?post.boardId:undefined);
  return '<a class="loop-list-link" href="'+esc(boardPath)+'">← '+esc(boardName)+' 목록</a>'
    +'<article class="loop-detail" data-post-id="'+esc(id)+'">'
    +'<a class="loop-board" href="'+esc(boardPath)+'">'+esc(boardName)+'</a>'
    +'<div class="post-titlebar"><h1>'+esc(post.title)+'</h1><button type="button" data-copy-url="'+esc(canonical)+'">URL 복사</button></div>'
    +'<p class="post-detail-meta"><span>'+esc(postNickname(post.nickname)||'익명')+'</span><time datetime="'+date.toISOString()+'">'+esc(koreaDate.format(date))+'</time></p>'
    +'<div class="loop-body">'+paragraphs
    +(post.photo?'<img class="attach" alt="첨부 이미지" src="'+esc(post.photo)+'">':'')
    +(post.video?'<video class="attach" controls playsinline preload="metadata" src="'+videoFor(id)+'" aria-label="첨부 영상"></video>':'')
    +(post.link?'<p><a href="'+esc(post.link)+'" rel="ugc noopener noreferrer">첨부 링크</a></p>':'')+'</div>'
    +(tags.length?'<ul class="loop-hashtags" aria-label="해시태그">'+tags.map(tag=>'<li>#'+esc(tag)+'</li>').join('')+'</ul>':'')
    +discussionMarkup(summary,true,bannerMarkup(banners))+'</article>';
}
export function handlerFor(store,policy,siteUrl,operatorKey,{video,member=async()=>false}={}) {
  return async request=>{
    const url = new URL(request.url);
    const origin = siteUrl || url.origin;
    const route = url.pathname.replace(/\/$/,'');
    try {
      if(route==='/api/loop-operator')return await operatorSession(request,operatorKey);
      const operator=isLoopOperator(request,operatorKey);
      let memberSession;
      const signedIn=()=>memberSession??=member(request);
      const readable=async(record)=>isPublic(record)||(operator&&record?.status==='hidden')||
        (record?.status==='members'&&(operator||await signedIn()));
      const discardVideo=async(path)=>{if(path&&video)await video.remove(path).catch(error=>console.error('LOOP attachment cleanup failed:',error.name));};
      const videoRoute=route.match(/^\/api\/public-posts\/([^/]+)\/video$/);
      if(videoRoute){
        const [,id]=videoRoute;
        if(!idPattern.test(id))return missing();
        if(request.method==='GET'||request.method==='HEAD'){
          const record=await store.get(id,{type:'json'});
          if(!record?.video||!await readable(record))return missing();
          if(!video)return json({message:'영상 저장소를 사용할 수 없습니다.'},503);
          return new Response(null,{status:302,headers:{Location:await video.playback(record.video),'Cache-Control':'no-store','Referrer-Policy':'no-referrer'}});
        }
        if(request.method!=='POST')return new Response(null,{status:405,headers:{Allow:'GET, HEAD, POST'}});
        if(!sameOrigin(request))return json({message:'같은 사이트에서 요청해 주세요.'},403);
        if(!video)return json({message:'영상 저장소가 아직 연결되지 않았습니다.'},503);
        const token=request.headers.get('x-loop-edit-token')||'';
        if(!tokenPattern.test(token))return json({message:'글 작성자 인증 정보가 올바르지 않습니다.'},400);
        const existing=await store.get(id,{type:'json'});
        const digest=sha(token);
        if(existing?.status==='deleted')return missing();
        if(existing&&existing.editHash!==digest)return json({message:'이 글의 작성자 권한을 확인할 수 없습니다.'},403);
        const type=url.searchParams.get('type'),size=Number(url.searchParams.get('size'));
        const target=await video.prepare(id+'/'+digest+'/',type,size);
        return target?json(target):json({message:'MP4·WebM 영상을 50MB 이내로 첨부해 주세요.'},400);
      }
      const adPlacement=route.match(/^\/api\/loop-placements\/(home|post|sidebar)(?:\/([a-f0-9-]+))?$/);
      if(adPlacement)return await placements(request,store,operator,adPlacement[1],adPlacement[2]);
      const bannerRoute=route.match(/^\/api\/loop-post-banners(?:\/([^/]+))?$/);
      if(bannerRoute)return await postBanners(request,store,operator,bannerRoute[1]);
      if(route==='/api/loop-activity')return await handleAccountActivity(store,policy,request,readable);
      const discussionRoute = route.match(/^\/api\/public-posts\/([^/]+)\/discussion$/);
      if(discussionRoute){
        const [,id]=discussionRoute;
        const record=idPattern.test(id)&&await store.get(id,{type:'json'});
        if(!await readable(record))return missing();
        return await handleDiscussion(store,id,request);
      }
      const samplePostRoute=route.match(/^\/api\/public-samples\/([a-z-]+)$/);
      if(samplePostRoute&&request.method==='PATCH'){
        if(!operator||!sameOrigin(request))return json({message:'운영자 로그인이 필요합니다.'},403);
        const [,board]=samplePostRoute;
        if(!Object.hasOwn(sampleReplies,board))return missing();
        const status=url.searchParams.get('status');
        if(!['hidden','public','deleted'].includes(status))return json({message:'공개 상태를 확인해 주세요.'},400);
        const existing=await store.getWithMetadata(sampleModerationKey,{type:'json'});
        const states={...existing?.data};
        if(states[board]==='deleted')return missing();
        if(status==='public')delete states[board];else states[board]=status;
        const saved=await store.setJSON(sampleModerationKey,states,existing?{onlyIfMatch:existing.etag}:{onlyIfNew:true});
        return saved.modified?json({status}):json({message:'다른 변경이 먼저 저장됐습니다. 다시 시도해 주세요.'},409);
      }
      const sampleRoute=route.match(/^\/api\/public-samples\/([a-z-]+)\/discussion$/);
      if(sampleRoute){
        const [,board]=sampleRoute;
        if(!Object.hasOwn(policy,board)||!Object.hasOwn(sampleReplies,board))return missing();
        const status=(await store.get(sampleModerationKey,{type:'json'}))?.[board];
        if(status==='deleted'||(status==='hidden'&&!operator))return missing();
        const id='sample:'+board;
        const replies=sampleReplies[board].map((body,index)=>({
          id:id+(index?':reply':':comment'),parent:index?id+':comment':null,
          author:index?'글쓴이 · 예시':'햇살이웃 · 예시',body,hearts:[],
          createdAt:Date.UTC(2026,11,3,10,index),
        }));
        return await handleDiscussion(store,id,request,replies);
      }
      if(route==='/api/public-posts'&&request.method==='GET'){
        const manage=url.searchParams.get('manage')==='1';
        if(manage&&!operator)return json({message:'운영자 로그인이 필요합니다.'},403);
        const [found,sampleStatuses,includeMembers]=await Promise.all([keys(store),store.get(sampleModerationKey,{type:'json'}),url.searchParams.get('members')==='1'&&(operator||signedIn())]);
        const entries=[];
        for(let offset=0;offset<found.length;offset+=50){
          const records=await Promise.all(found.slice(offset,offset+50).map(async id=>[id,await store.get(id,{type:'json'})]));
          for(const [id,record] of records)if(isPublic(record)||(manage&&record?.status==='hidden')||(includeMembers&&record?.status==='members')){
            const {boardId,title,createdAt,path,public:open}=publicRecord(id,record);
            entries.push({id,boardId,title,createdAt,path,public:open,kind:record.video?'video':record.photo?'photo':undefined,...(manage?{hidden:record.status==='hidden'}:{})});
          }
        }
        entries.sort((a,b)=>b.createdAt-a.createdAt);
        const pageNumber=Number(url.searchParams.get('page')||1),pageSize=100,totalPages=Math.max(1,Math.ceil(entries.length/pageSize));
        if(!Number.isInteger(pageNumber)||pageNumber<1||pageNumber>totalPages)return json({message:'이 목록 페이지가 없습니다.'},404);
        return json({posts:entries.slice((pageNumber-1)*pageSize,pageNumber*pageSize),pageNumber,totalPages,sampleStatuses:sampleStatuses||{}});
      }
      if(route.startsWith('/api/public-posts/')&&request.method==='PATCH'){
        if(!operator||!sameOrigin(request))return json({message:'운영자 로그인이 필요합니다.'},403);
        const id=route.slice('/api/public-posts/'.length);
        if(!idPattern.test(id))return missing();
        const existing=await store.getWithMetadata(id,{type:'json'});
        if(!isPublic(existing?.data)&&!['hidden','members'].includes(existing?.data.status))return missing();
        const status=url.searchParams.get('status');
        if(!['hidden','public','deleted'].includes(status))return json({message:'공개 상태를 확인해 주세요.'},400);
        const memberOnly=existing.data.status==='members'||existing.data.memberOnly===true;
        const record=status==='deleted'?{status}:{...existing.data,status:status==='public'&&memberOnly?'members':status,memberOnly,updatedAt:Date.now()};
        const saved=await store.setJSON(id,record,{onlyIfMatch:existing.etag});
        if(saved.modified&&status==='deleted')await discardVideo(existing.data.video);
        return saved.modified?json({status}):json({message:'다른 변경이 먼저 저장됐습니다. 다시 시도해 주세요.'},409);
      }
      if(route.startsWith('/api/public-posts/')&&['PUT','DELETE'].includes(request.method)){
        const id=route.slice('/api/public-posts/'.length);
        const token=request.headers.get('x-loop-edit-token')||'';
        if(!idPattern.test(id)||!tokenPattern.test(token))return json({message:'글 주소나 작성자 인증 정보가 올바르지 않습니다.'},400);
        if(request.headers.get('origin')&&request.headers.get('origin')!==url.origin)return json({message:'같은 사이트에서 요청해 주세요.'},403);
        const existing=await store.getWithMetadata(id,{type:'json'});
        if(existing?.data.status==='deleted')return missing();
        if(existing?.data.boardId==='notices'&&!operator)return json({message:'운영자 로그인이 필요합니다.'},403);
        const digest=sha(token);
        if(existing&&(!existing.data.editHash||!timingSafeEqual(Buffer.from(existing.data.editHash),Buffer.from(digest))))return json({message:'이 글의 작성자 권한을 확인할 수 없습니다.'},403);
        if(request.method==='DELETE'){
          if(existing){
            const unpublish=url.searchParams.get('unpublish')==='1';
            if(unpublish&&existing.data.status==='hidden')return json({message:'운영자가 비공개한 글입니다.'},409);
            const status=unpublish?'withdrawn':'deleted';
            const saved=await store.setJSON(id,status==='withdrawn'?{status,editHash:digest,createdAt:existing.data.createdAt}:{status},{onlyIfMatch:existing.etag});
            if(!saved.modified)return json({message:'다른 변경이 먼저 저장됐습니다. 다시 시도해 주세요.'},409);
            await discardVideo(existing.data.video);
          }
          return new Response(null,{status:204});
        }
        if(!request.headers.get('content-type')?.startsWith('application/json'))return json({message:'JSON으로 글을 보내 주세요.'},415);
        const inputText=await request.text();
        if(inputText.length>2900000)return json({message:'첨부 이미지가 너무 큽니다.'},413);
        let input;
        try{input=JSON.parse(inputText)}catch{return json({message:'글 형식을 확인해 주세요.'},400)}
        const title=clean(input?.title),body=clean(input?.body),boardId=clean(input?.boardId),link=urlOrEmpty(input?.link),photo=clean(input?.photo);
        if(boardId==='notices'&&(!operator||!sameOrigin(request)))return json({message:'운영자 로그인이 필요합니다.'},403);
        if(!Object.hasOwn(policy,boardId))return json({message:'이 게시판은 운영 서버의 회원 권한 연동이 필요하거나 공개 글을 받을 수 없습니다.'},403);
        const memberOnly=input?.public===false;
        if((memberOnly||boardId==='parent-groupbuy')&&!operator&&!await signedIn())return json({message:'로그인한 회원만 이 글을 게시할 수 있습니다.'},403);
        if(!title||title.length>90||!body||body.length>3000||(photo&&!imagePattern.test(photo)))return json({message:'제목, 본문, 첨부 이미지 형식을 확인해 주세요.'},400);
        const tags=readHashtags(input?.tags);
        if(input?.tags!==undefined&&(!Array.isArray(input.tags)||input.tags.some(tag=>typeof tag!=='string')||tags.invalid||tags.tooMany))return json({message:'해시태그는 각각 24자 이내로 최대 8개까지 입력해 주세요.'},400);
        const nickname=postNickname(input?.nickname);
        if(input?.nickname!==undefined&&input.nickname!==''&&!nickname)return json({message:'닉네임을 24자 이내로 입력해 주세요.'},400);
        const attachment=input?.video===undefined?existing?.data.video:clean(input.video);
        if(attachment){
          const prefix=id+'/'+digest+'/';
          if(photo||!attachment.startsWith(prefix)||!/^[a-f0-9-]{36}\.(mp4|webm)$/.test(attachment.slice(prefix.length)))return json({message:'영상 첨부 정보가 올바르지 않습니다.'},400);
          if(attachment!==existing?.data.video&&(!video||!await video.exists(attachment)))return json({message:'업로드한 영상이 아직 확인되지 않았습니다.'},409);
        }
        const now=Date.now();
        const record={status:existing?.data.status==='hidden'?'hidden':memberOnly?'members':'public',memberOnly,editHash:digest,title,body,boardId,link,photo,video:attachment,nickname:input?.nickname===undefined?existing?.data.nickname:nickname,tags:input?.tags===undefined?existing?.data.tags:tags.tags,createdAt:existing?.data.createdAt||now,updatedAt:now};
        const result=await store.setJSON(id,record,existing?{onlyIfMatch:existing.etag}:{onlyIfNew:true});
        if(!result.modified)return json({message:'다른 변경이 먼저 저장됐습니다. 다시 시도해 주세요.'},409);
        if(existing?.data.video!==attachment)await discardVideo(existing?.data.video);
        return json({...publicRecord(id,record),videoPath:attachment},existing?200:201);
      }
      if(!['GET','HEAD'].includes(request.method))return new Response(null,{status:405,headers:{Allow:'GET, HEAD'}});
      if(route==='/loop-sitemap-index.xml'||route==='/live-sitemap.xml'){
        const all=await keys(store),found=[],batch=50000;
        for(let offset=0;offset<all.length;offset+=50){
          const ids=all.slice(offset,offset+50);
          const records=await Promise.all(ids.map(id=>store.get(id,{type:'json'})));
          ids.forEach((id,index)=>{const record=records[index];if(isPublic(record))found.push(id)});
        }
        const toXml=xml=>new Response('<?xml version="1.0" encoding="UTF-8"?>\n'+xml,{headers:{'Content-Type':'application/xml; charset=utf-8','Cache-Control':'no-store'}});
        if(route==='/loop-sitemap-index.xml'){
          const paths=['/community-sitemap.xml',...Array.from({length:Math.max(1,Math.ceil(found.length/batch))},(_,index)=>index?'/live-sitemap.xml?part='+index:'/live-sitemap.xml')];
          return toXml('<sitemapindex xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">'+paths.map(path=>'<sitemap><loc>'+esc(new URL(path,origin))+'</loc></sitemap>').join('')+'</sitemapindex>');
        }
        const part=Number(url.searchParams.get('part')||0);
        if(!Number.isInteger(part)||part<0||(part&&part*batch>=found.length))return missing();
        return toXml('<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">'+found.sort().slice(part*batch,(part+1)*batch).map(id=>'<url><loc>'+esc(new URL(pathFor(id),origin))+'</loc></url>').join('')+'</urlset>');
      }
      if(route==='/live-posts'){
        const pageUrl=new URL('/api/public-posts',url);if(url.searchParams.has('page'))pageUrl.searchParams.set('page',url.searchParams.get('page'));
        const listing=await handlerFor(store,policy,siteUrl)(new Request(pageUrl));
        if(listing.status===404)return missing();
        if(!listing.ok)return listing;
        const {posts,pageNumber,totalPages}=await listing.json();
        const items=posts.map(post=>'<li><a href="'+esc(post.path)+'">'+esc(post.title)+'</a></li>').join('');
        const pathForPage=number=>number===1?'/live-posts':'/live-posts?page='+number;
        const previous=pageNumber>1?'<a href="'+pathForPage(pageNumber-1)+'">이전 페이지</a> ':'';
        const next=pageNumber<totalPages?'<a href="'+pathForPage(pageNumber+1)+'">다음 페이지</a>':'';
        return page('최신 공개 글'+(pageNumber>1?' '+pageNumber+'페이지':''),'루프 실시간 공개 게시글',new URL(pathForPage(pageNumber),origin),'<h1>최신 공개 글</h1>'+(items?'<ul>'+items+'</ul>':'<p>아직 올라온 글이 없습니다.</p>')+previous+next);
      }
      const id=route.startsWith('/live-posts/')?route.slice('/live-posts/'.length):'';
      if(!idPattern.test(id))return missing();
      const post=await store.get(id,{type:'json'});
      if(!await readable(post))return missing();
      const canonical=new URL(pathFor(id),origin);
      const [state,banners]=await Promise.all([readDiscussion(store,id),activePostBanners(store).catch(()=>[])]);
      const summary=discussionSummary(state);
      const content=articleContent(id,post,policy[post.boardId]||'게시글',summary,canonical,banners);
      const description=post.body.replace(/^LOOP 운영팀 시작글\n\n/,'').replace(/\s+/g,' ').slice(0,155);
      const response=page(post.title,description,canonical,content,{createdAt:new Date(post.createdAt).toISOString(),updatedAt:new Date(post.updatedAt).toISOString()},operator,post.boardId.startsWith('parent-')?'parenting':post.boardId.startsWith('work-')?'side-work':'');
      if(!isPublic(post))response.headers.set('X-Robots-Tag','noindex');
      const cookie=request.method==='GET'&&discussionCookie(request);
      if(cookie)response.headers.set('Set-Cookie',cookie);
      return response;
    } catch {
      return json({message:'글 저장소에 연결하지 못했습니다. 잠시 후 다시 시도해 주세요.'},503);
    }
  };
}

