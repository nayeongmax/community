import { createHash, timingSafeEqual } from 'node:crypto';
import { discussionCookie, discussionVisitor, discussionSummary, handleDiscussion, readDiscussion } from './loop-discussion.mjs';
import { articleLinks, articleParagraphs, displayHashtags, postNickname, readHashtags, tradePriceLabel, validTradePrice } from '../public/loop-post-content.mjs';
import { discussionMarkup, postActionMarkup } from '../public/loop-discussion-markup.mjs';
import { sampleReplies } from '../public/loop-sample-replies.mjs';
import { handleAccountActivity } from './loop-account-activity.mjs';
import { placements } from './loop-placements.mjs';
import { boardHref } from '../public/loop-board-navigation.mjs';
import { activePostBanners, isLoopOperator, isLoopOperatorSignedIn, operatorSession, postBanners, sameOrigin, sampleModerationKey } from './loop-operator.mjs';
import { loopOperator } from '../public/loop-site-operator.mjs';
import { categoryAdmin, categoryDefaults, readCategories } from './loop-category-store.mjs';
import { categoryBoardOptions, categoryCatalog, defaultSections, isCategoryVisible } from '../public/loop-categories.mjs';
import { checkPostPassword, hashPostPassword, issuePostGrant, readPostPassword, reservePostPasswordAttempt, validPostGrant } from './loop-post-password.mjs';
import { awaitingPublication, exactPostSchedule, randomScheduledNickname } from './loop-post-schedule.mjs';
import { simulatedViews } from '../public/loop-view-simulation.mjs';
import { formattedText, maxPostAttachments, normalizePostFormat, photoWidth, postAttachmentId, postFormatMarkup } from '../public/loop-post-format.mjs';

const idPattern = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i;
const tokenPattern = /^[a-f0-9]{64}$/;
const imagePattern = /^data:image\/(?:png|jpeg|webp);base64,[a-z0-9+/=]+$/i;
const isPublic = record => record && !awaitingPublication(record) && (!record.status || record.status==='public');
const pathFor = id => '/live-posts/'+id;
const videoFor = id => '/api/public-posts/'+id+'/video';
const photoFor = id => '/api/public-posts/'+id+'/photo';
const photoKey = (id,digest,asset) => 'photos/'+id+'/'+digest+'/'+asset;
const assetUrl = (id,asset) => (asset.kind==='photo'?photoFor(id):videoFor(id))+(postAttachmentId.test(asset.id)?'/'+asset.id:'');
const storedAssets = record => record?.attachments ?? [
  ...(record?.photo?[{id:'photo',kind:'photo',width:record.photoWidth}]:[]),
  ...(record?.video?[{id:'video',kind:'video',path:record.video}]:[]),
];
const videoPathPattern = /^[a-f0-9-]{36}\.(mp4|webm)$/;
const imageTypes = ['image/png','image/jpeg','image/webp'];
function recognizableImage(bytes,type) {
  if(type==='image/png')return bytes.subarray(0,8).equals(Buffer.from('89504e470d0a1a0a','hex'));
  if(type==='image/jpeg')return bytes.subarray(0,3).equals(Buffer.from('ffd8ff','hex'));
  return bytes.toString('ascii',0,4)==='RIFF'&&bytes.toString('ascii',8,12)==='WEBP';
}
const sha = token => createHash('sha256').update(token).digest('hex');
function isBrowserAuthor(token,record) {
  return tokenPattern.test(token)&&tokenPattern.test(record?.editHash||'')
    &&timingSafeEqual(Buffer.from(sha(token)),Buffer.from(record.editHash));
}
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
  return {id,boardId:record.boardId,title:record.title,nickname:postNickname(record.nickname)||'익명',body:record.body,format:record.format,tags:displayHashtags(record.tags),link:record.link,photo:record.photo,photoWidth:record.photoWidth,attachments:record.attachments?.map(asset=>({id:asset.id,kind:asset.kind,width:asset.width,src:assetUrl(id,asset)})),video:record.video?videoFor(id):undefined,price:record.price,public:record.status!=='members',createdAt:record.createdAt,updatedAt:record.updatedAt,path:pathFor(id)};
}
async function keys(store) {
  const found=[];
  for await(const page of store.list({paginate:true})){
    for(const item of page.blobs){if(idPattern.test(item.key))found.push(item.key)}
  }
  return found;
}
function page(title,description,canonical,content,article,operator=false,section='',sections=defaultSections) {
  const schema=article?JSON.stringify({'@context':'https://schema.org','@type':'Article',headline:title,description,datePublished:article.createdAt,dateModified:article.updatedAt,mainEntityOfPage:String(canonical)}).replace(/</g,'\\u003c'):'';
  const social='<meta property="og:description" content="'+esc(description)+'"><meta property="og:url" content="'+esc(canonical)+'"><meta property="og:type" content="'+(article?'article':'website')+'">'+(schema?'<script type="application/ld+json">'+schema+'</script>':'');
  const footer='<footer class="loop-site-footer"><div class="loop-footer-inner"><nav aria-label="사이트 정보"><a href="/info/terms">이용약관</a><a class="loop-privacy-link" href="/info/privacy">개인정보처리방침</a><a href="/info/guidelines">운영정책</a><a href="/info/guidelines#youth">청소년 보호</a><a href="/info/contact#data-requests">개인정보·삭제 요청</a><a href="/info/contact">고객센터·문의</a></nav><div class="loop-footer-bottom"><div class="loop-footer-operator"><strong>'+esc(loopOperator.name)+'</strong><span>사업자등록번호 '+esc(loopOperator.businessNumber)+'</span><a href="mailto:'+esc(loopOperator.email)+'">'+esc(loopOperator.email)+'</a><a href="tel:'+esc(loopOperator.phone)+'">'+esc(loopOperator.phone)+'</a></div></div></div></footer>';
  const categories=[['전체 글',''],...sections];
  const navigation='<header class="loop-site-header"><div class="loop-site-header-inner"><a class="loop-wordmark" href="/loop.html" aria-label="위버비아 홈"><span class="loop-wordmark-first">ÜBER</span><span class="loop-wordmark-second">VIA</span></a>'
    +'<nav class="loop-header-categories" aria-label="게시판 카테고리">'+categories.map(([label,id])=>'<a href="'+boardHref(id)+'"'+(section===id?' aria-current="page"':'')+'>'+label+'</a>').join('')+'</nav>'
    +'<div class="loop-header-actions">'+(operator?'<a class="loop-header-link loop-header-admin" href="/loop.html#banner-admin">운영자 패널</a>':'')+'<a class="loop-header-link" href="/loop.html#my">마이페이지</a></div></div></header>';
  return new Response('<!doctype html><html lang="ko"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>'+esc(title)+' · 위버비아</title><meta property="og:site_name" content="위버비아 (ÜBERVIA)"><meta name="description" content="'+esc(description)+'"><link rel="canonical" href="'+esc(canonical)+'"><meta property="og:title" content="'+esc(title)+'">'+social+'<link rel="stylesheet" href="/loop-article.css"><link rel="stylesheet" href="/loop-site-info.css"><link rel="stylesheet" href="/loop-operator.css"><link rel="stylesheet" href="/loop-navigation.css"><link rel="stylesheet" href="/loop-brand.css">'+(article?'<script type="module" src="/loop-article.js"></script>':'')+'</head><body class="loop-public">' + navigation + '<main class="loop-public-main">'+content+'</main>'+footer+'</body></html>',{headers:{'Content-Type':'text/html; charset=utf-8','Cache-Control':'no-store','X-Content-Type-Options':'nosniff'}});
}

const koreaDate = new Intl.DateTimeFormat('ko-KR', {
  dateStyle: 'medium', timeStyle: 'short', timeZone: 'Asia/Seoul',
});

function bannerMarkup(banners) {
  const [banner]=banners;
  const visible=banners.length===1;
  let content='';
  if(visible){
    const image='<img src="'+esc(banner.imagePath)+'" alt="'+esc(banner.title)+'" width="1200" height="320">';
    content=banner.link?'<a href="'+esc(banner.link)+'" target="_blank" rel="sponsored noopener noreferrer">'+image+'</a>':'<div>'+image+'</div>';
  }
  return '<aside data-loop-post-banner'+(visible?'':' hidden')+' aria-label="본문 광고">'+content+'</aside>';
}

function articleContent(id, post, boardName, summary, canonical, banners, manage) {
  const startLabel = 'LOOP 운영팀 시작글';
  const editorial = post.body.startsWith(startLabel+'\n\n');
  const body = editorial ? post.body.slice(startLabel.length).trimStart() : post.body;
  const date = new Date(post.createdAt);
  const boardPath = boardHref(post.boardId);
  const media = new Map(storedAssets(post).map(asset=>{
    const url=assetUrl(id,asset);
    const markup=asset.kind==='photo'
      ? '<img class="attach" alt="첨부 이미지" '+(photoWidth(asset.width)?'width="'+asset.width+'" ':'')+'loading="lazy" src="'+esc(asset.id==='photo'?post.photo:url)+'">'
      : '<video class="attach" controls playsinline preload="metadata" src="'+url+'" aria-label="첨부 영상"></video>';
    return [asset.id,markup];
  }));
  const paragraphs = postFormatMarkup(post.format,true,(assetId,align)=>{
    const markup=media.get(assetId)||'';
    media.delete(assetId);
    return markup&&align!=='left'?'<div class="post-attachment-align" data-align="'+align+'">'+markup+'</div>':markup;
  }) || articleParagraphs(body).map(text=>'<p class="published">'+articleLinks(text).map(part=>part.href
    ? '<a href="'+esc(part.href)+'" target="_blank" rel="ugc noopener noreferrer">'+esc(part.text)+'</a>' : esc(part.text)).join('')+'</p>').join('');
  const tags = displayHashtags(post.tags,editorial?post.boardId:undefined);
  return '<a class="loop-list-link" href="'+esc(boardPath)+'">← '+esc(boardName)+' 목록</a>'
    +'<article class="loop-detail" data-post-id="'+esc(id)+'" data-view-since="'+esc(post.createdAt)+'">'
    +'<a class="loop-board" href="'+esc(boardPath)+'">'+esc(boardName)+'</a>'
    +postActionMarkup({url:canonical,id,author:Boolean(post.password||manage)})
    +'<div class="post-titlebar"><h1>'+esc(post.title)+'</h1></div>'
    +'<p class="post-detail-meta"><span>'+esc(postNickname(post.nickname)||'익명')+'</span><time datetime="'+date.toISOString()+'">'+esc(koreaDate.format(date))+'</time></p>'
    +(validTradePrice(post.price)?'<p class="loop-trade-price">'+tradePriceLabel(post.price)+'</p>':'')
    +'<div class="loop-body">'+paragraphs
    +[...media.values()].join('')
    +(post.link?'<p><a href="'+esc(post.link)+'" rel="ugc noopener noreferrer">첨부 링크</a></p>':'')+'</div>'
    +(tags.length?'<ul class="loop-hashtags" aria-label="해시태그">'+tags.map(tag=>'<li>#'+esc(tag)+'</li>').join('')+'</ul>':'')
    +discussionMarkup({...summary,views:summary.views+(simulatedViews(id,post.createdAt)?.count??0)},true,bannerMarkup(banners))+'</article>';
}
export function handlerFor(store,policy,siteUrl,operatorKey,{video,member=async()=>false,operatorLogin='admin',operatorPassword=operatorKey}={}) {
  const defaults=categoryDefaults(policy);
  return async request=>{
    const url = new URL(request.url);
    const origin = siteUrl || url.origin;
    const route = url.pathname.replace(/\/$/,'');
    try {
      if(route==='/api/loop-operator')return await operatorSession(request,operatorKey,operatorLogin,operatorPassword);
      const operator=isLoopOperator(request,operatorKey);
      if(route==='/api/loop-categories')return await categoryAdmin(request,store,operator,defaults);
      const adPlacement=route.match(/^\/api\/loop-placements\/(home|post|sidebar|promo)(?:\/([a-f0-9-]+))?$/);
      if(adPlacement)return await placements(request,store,operator,adPlacement[1],adPlacement[2]);
      const bannerRoute=route.match(/^\/api\/loop-post-banners(?:\/([^/]+))?$/);
      if(bannerRoute)return await postBanners(request,store,operator,bannerRoute[1]);
      const {config}=await readCategories(store);
      const catalog=categoryCatalog(config,defaults);
      const boardById=new Map(catalog.boards.map(board=>[board.id,board]));
      const visibleBoard=id=>isCategoryVisible(config,boardById.get(id)||{id});
      const sections=catalog.sections.filter(([,id])=>!config.visibility[id]);
      let memberSession;
      const signedIn=()=>memberSession??=member(request);
      const commentIdentity=()=>isLoopOperatorSignedIn(request,operatorKey)
        ? {id:'site-operator',nickname:'운영자'}
        : signedIn();
      const editToken=request.headers.get('x-loop-edit-token')||'';
      async function accountOwns(record){
        if(!record)return false;
        if(record.memberId)return (await signedIn())?.id===record.memberId;
        return Boolean(operator&&(record.operatorAuthor||record.publishAt||record.boardId==='notices'));
      }
      async function passwordlessAuthor(record){
        return Boolean(record&&!record.password&&(await accountOwns(record)||(!record.memberId&&isBrowserAuthor(editToken,record))));
      }
      const readable=async(record)=>Boolean(record&&!awaitingPublication(record)&&(operator||visibleBoard(record.boardId))&&
        (isPublic(record)||(operator&&record.status==='hidden')||
        (record.status==='members'&&(operator||await signedIn()))));
      async function discardAttachments(id,previous,next) {
        const kept=storedAssets(next);
        await Promise.all(storedAssets(previous).map(async asset=>{
          try {
            if(asset.kind==='video'&&video&&!kept.some(item=>item.path===asset.path))await video.remove(asset.path);
            if(asset.kind==='photo'&&postAttachmentId.test(asset.id)&&!kept.some(item=>item.id===asset.id))await store.delete(photoKey(id,previous.editHash,asset.id));
          } catch(error) { console.error('LOOP attachment cleanup failed:',error.name); }
        }));
      }
      if(route==='/api/loop-post-reports'){
        if(request.method==='GET'){
          if(!operator)return json({message:'운영자 로그인이 필요합니다.'},403);
          const reports=[];
          for await(const page of store.list({prefix:'reports/post/',paginate:true})){
            const entries=page.blobs.filter(item=>item.key.startsWith('reports/post/'));
            for(let offset=0;offset<entries.length;offset+=25){
              const values=await Promise.all(entries.slice(offset,offset+25).map(item=>store.get(item.key,{type:'json'})));
              reports.push(...values.filter(Boolean));
            }
          }
          return json({reports:reports.sort((a,b)=>b.createdAt-a.createdAt).slice(0,100)});
        }
        if(request.method!=='POST')return new Response(null,{status:405,headers:{Allow:'GET, POST'}});
        if(!sameOrigin(request))return json({message:'같은 사이트에서 요청해 주세요.'},403);
        const visitor=discussionVisitor(request);
        if(!visitor)return json({message:'게시글을 새로고침한 뒤 다시 시도해 주세요.'},403);
        const raw=await request.text();
        if(raw.length>1024)return json({message:'신고 내용을 확인해 주세요.'},413);
        let input;
        try{input=JSON.parse(raw)}catch{return json({message:'신고 내용을 확인해 주세요.'},400)}
        const reason=clean(input?.reason),postId=clean(input?.postId);
        if(!['광고·도배','욕설·괴롭힘','개인정보 노출','부적절한 콘텐츠','기타'].includes(reason))return json({message:'신고 사유를 선택해 주세요.'},400);
        let title,href;
        if(idPattern.test(postId)){
          const record=await store.get(postId,{type:'json'});
          if(!await readable(record))return missing();
          title=record.title;href=pathFor(postId);
        }else if(postId.startsWith('sample:')&&Object.hasOwn(sampleReplies,postId.slice(7))){
          const board=postId.slice(7);
          const statuses=await store.get(sampleModerationKey,{type:'json'})||{};
          if(statuses[board]||!visibleBoard(board))return missing();
          title=boardById.get(board)?.name||'샘플 게시글';href='/loop.html#'+board+'/post/sample';
        }else return missing();
        const reporter=(await signedIn())?.id||visitor;
        const key='reports/post/'+postId+'/'+sha(reporter);
        const saved=await store.setJSON(key,{title,href,reason,createdAt:Date.now()},{onlyIfNew:true});
        return json({duplicate:!saved.modified},saved.modified?201:200);
      }
      const scheduleRoute=route.match(/^\/api\/loop-scheduled-posts(?:\/([^/]+))?$/);
      if(scheduleRoute){
        if(!operator)return json({message:'운영자 로그인이 필요합니다.'},403);
        const [,id]=scheduleRoute;
        if(request.method==='GET'&&!id){
          const ids=await keys(store),posts=[],now=Date.now();
          for(let offset=0;offset<ids.length;offset+=50){
            const batch=ids.slice(offset,offset+50);
            const records=await Promise.all(batch.map(key=>store.get(key,{type:'json'})));
            records.forEach((record,index)=>{
              if(record?.status==='public'&&awaitingPublication(record,now))posts.push({
                id:batch[index],title:record.title,nickname:record.nickname,publishAt:record.publishAt,
                board:boardById.get(record.boardId)?.name||'게시판 없음',
              });
            });
          }
          return json({posts:posts.sort((a,b)=>a.publishAt-b.publishAt)});
        }
        if(request.method==='GET'&&idPattern.test(id||'')){
          const record=await store.get(id,{type:'json'});
          if(record?.status!=='public'||!awaitingPublication(record))return missing();
          return json({post:{...publicRecord(id,record),publishAt:record.publishAt,videoPath:record.video}});
        }
        if(request.method==='DELETE'&&idPattern.test(id||'')){
          if(!sameOrigin(request))return json({message:'같은 사이트에서 요청해 주세요.'},403);
          const existing=await store.getWithMetadata(id,{type:'json'});
          if(existing?.data.status!=='public'||!awaitingPublication(existing.data))return json({message:'이미 발행됐거나 취소된 예약입니다.'},409);
          const saved=await store.setJSON(id,{status:'deleted'},{onlyIfMatch:existing.etag});
          if(!saved.modified)return json({message:'예약이 변경됐습니다. 다시 확인해 주세요.'},409);
          await discardAttachments(id,existing.data);
          return json({cancelled:true});
        }
        return new Response(null,{status:405,headers:{Allow:id?'GET, DELETE':'GET'}});
      }
      const management=route.match(/^\/api\/public-posts\/([^/]+)\/manage$/);
      if(management){
        const [,id]=management;
        if(!['GET','POST'].includes(request.method))return new Response(null,{status:405,headers:{Allow:'GET, POST'}});
        if(request.method==='POST'&&!sameOrigin(request))return json({message:'같은 사이트에서 요청해 주세요.'},403);
        const record=idPattern.test(id)&&await store.get(id,{type:'json'});
        if(!record||awaitingPublication(record)||['deleted','withdrawn'].includes(record.status))return missing();
        if(request.method==='GET')return json({canManage:Boolean(record.password||await passwordlessAuthor(record)),passwordRequired:Boolean(record.password)});
        if(!record.password){
          if(!await passwordlessAuthor(record))return json({message:'게시글 작성자만 수정하거나 삭제할 수 있습니다.'},403);
          return json({access:'author',post:{...publicRecord(id,record),public:!record.memberOnly,videoPath:record.video}});
        }
        const password=readPostPassword(request);
        if(!password)return json({message:'게시글 비밀번호를 입력해 주세요.'},400);
        if(!await reservePostPasswordAttempt(store,id))return new Response(JSON.stringify({message:'비밀번호 확인 요청이 많습니다. 잠시 후 다시 시도해 주세요.'}),{status:429,headers:{'Content-Type':'application/json','Cache-Control':'no-store','Retry-After':'600'}});
        if(!await checkPostPassword(password,record.password))return json({message:'게시글 비밀번호가 올바르지 않습니다.'},403);
        return json({grant:issuePostGrant(id,record.password),post:{...publicRecord(id,record),nickname:record.nickname||'',public:!record.memberOnly,videoPath:record.video}});
      }
      const attachmentRoute=route.match(/^\/api\/public-posts\/([^/]+)\/(photo|video)(?:\/([^/]+))?$/);
      if(attachmentRoute){
        const [,id,kind,fileId]=attachmentRoute;
        if(!idPattern.test(id)||(fileId&&!postAttachmentId.test(fileId)))return missing();
        const existing=await store.get(id,{type:'json'});
        const scheduledEdit=url.searchParams.get('scheduled')==='1';
        if(request.method==='GET'||request.method==='HEAD'){
          const scheduledPreview=scheduledEdit&&operator&&existing?.status==='public'&&awaitingPublication(existing);
          if(!scheduledPreview&&!await readable(existing))return missing();
          const assets=storedAssets(existing);
          const asset=fileId?assets.find(item=>item.id===fileId&&item.kind===kind):assets.find(item=>item.id===kind)||assets.find(item=>item.kind===kind);
          if(!asset)return missing();
          if(kind==='video'){
            if(!video)return json({message:'영상 저장소를 사용할 수 없습니다.'},503);
            return new Response(null,{status:302,headers:{Location:await video.playback(asset.path),'Cache-Control':'no-store','Referrer-Policy':'no-referrer'}});
          }
          const photo=asset.id==='photo'?existing.photo:await store.get(photoKey(id,existing.editHash,asset.id),{type:'json'});
          if(typeof photo!=='string'||!imagePattern.test(photo))return missing();
          const [type,data]=photo.slice(5).split(/;base64,/i);
          return new Response(request.method==='HEAD'?null:Buffer.from(data,'base64'),{headers:{'Content-Type':type,'Cache-Control':'no-store','X-Content-Type-Options':'nosniff'}});
        }
        if(request.method!=='POST'||(kind==='photo'&&!fileId)||(kind==='video'&&fileId))return new Response(null,{status:405,headers:{Allow:'GET, HEAD, POST'}});
        if(!sameOrigin(request))return json({message:'같은 사이트에서 요청해 주세요.'},403);
        const token=editToken;
        if(scheduledEdit&&(!operator||existing?.status!=='public'||!awaitingPublication(existing)))return missing();
        const recovered=validPostGrant(request,id,existing);
        const author=existing&&!existing.password&&await accountOwns(existing);
        if(existing?.memberId&&!author&&!recovered&&(!existing.password||!await accountOwns(existing)))return json({message:'게시글 작성자만 첨부 파일을 변경할 수 있습니다.'},403);
        if(!scheduledEdit&&!recovered&&!author&&!tokenPattern.test(token))return json({message:'글 작성자 인증 정보가 올바르지 않습니다.'},400);
        const digest=scheduledEdit||recovered||author?existing.editHash:sha(token);
        if(existing?.status==='deleted'||(!scheduledEdit&&awaitingPublication(existing)))return missing();
        if(existing&&existing.editHash!==digest)return json({message:'이 글의 작성자 권한을 확인할 수 없습니다.'},403);
        if(kind==='photo'){
          const type=request.headers.get('content-type');
          if(!imageTypes.includes(type))return json({message:'PNG·JPG·WebP 사진을 첨부해 주세요.'},415);
          const bytes=Buffer.from(await request.arrayBuffer());
          if(bytes.length>2*1024*1024)return json({message:'사진은 2MB 이내로 첨부해 주세요.'},413);
          if(!recognizableImage(bytes,type))return json({message:'사진 파일 형식을 확인해 주세요.'},400);
          await store.setJSON(photoKey(id,digest,fileId),'data:'+type+';base64,'+bytes.toString('base64'),{onlyIfNew:true});
          return json({id:fileId},201);
        }
        if(!video)return json({message:'영상 저장소가 아직 연결되지 않았습니다.'},503);
        const type=url.searchParams.get('type'),size=Number(url.searchParams.get('size'));
        const target=await video.prepare(id+'/'+digest+'/',type,size);
        return target?json(target):json({message:'MP4·WebM 영상을 50MB 이내로 첨부해 주세요.'},400);
      }
      if(route==='/api/loop-activity')return await handleAccountActivity(store,policy,request,readable,visibleBoard,request.method==='POST'?(await commentIdentity())?.id:undefined);
      const discussionRoute = route.match(/^\/api\/public-posts\/([^/]+)\/discussion$/);
      if(discussionRoute){
        const [,id]=discussionRoute;
        const record=idPattern.test(id)&&await store.get(id,{type:'json'});
        if(!await readable(record))return missing();
        return await handleDiscussion(store,id,request,undefined,await commentIdentity());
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
        if(!Object.hasOwn(policy,board)||!Object.hasOwn(sampleReplies,board)||(!operator&&!visibleBoard(board)))return missing();
        const status=(await store.get(sampleModerationKey,{type:'json'}))?.[board];
        if(status==='deleted'||(status==='hidden'&&!operator))return missing();
        const id='sample:'+board;
        const replies=sampleReplies[board].map((body,index)=>({
          id:id+(index?':reply':':comment'),parent:index?id+':comment':null,
          author:index?'글쓴이 · 예시':'햇살이웃 · 예시',body,hearts:[],
          createdAt:Date.UTC(2026,11,3,10,index),
        }));
        return await handleDiscussion(store,id,request,replies,await commentIdentity());
      }
      if(route==='/api/public-posts'&&request.method==='GET'){
        const manage=url.searchParams.get('manage')==='1';
        if(manage&&!operator)return json({message:'운영자 로그인이 필요합니다.'},403);
        const [found,sampleStatuses,includeMembers]=await Promise.all([keys(store),store.get(sampleModerationKey,{type:'json'}),url.searchParams.get('members')==='1'&&(operator||signedIn())]);
        const entries=[];
        for(let offset=0;offset<found.length;offset+=50){
          const records=await Promise.all(found.slice(offset,offset+50).map(async id=>[id,await store.get(id,{type:'json'})]));
          for(const [id,record] of records)if(record&&(manage||visibleBoard(record.boardId))&&(isPublic(record)||(manage&&record.status==='hidden')||(includeMembers&&record.status==='members'))){
            const {boardId,title,createdAt,path,public:open}=publicRecord(id,record);
            const assets=storedAssets(record),preview=assets.find(item=>item.kind==='video')||assets[0];
            entries.push({id,boardId,title,nickname:postNickname(record.nickname)||'익명',createdAt,updatedAt:record.updatedAt,path,public:open,price:record.price,kind:preview?.kind,preview:preview&&assetUrl(id,preview),...(manage?{hidden:record.status==='hidden'}:{})});
          }
        }
        entries.sort((a,b)=>b.createdAt-a.createdAt);
        const pageNumber=Number(url.searchParams.get('page')||1),pageSize=100,totalPages=Math.max(1,Math.ceil(entries.length/pageSize));
        if(!Number.isInteger(pageNumber)||pageNumber<1||pageNumber>totalPages)return json({message:'이 목록 페이지가 없습니다.'},404);
        const posts=entries.slice((pageNumber-1)*pageSize,pageNumber*pageSize);
        await Promise.all(posts.map(async post=>{post.views=(await readDiscussion(store,post.id)).views||0}));
        return json({posts,pageNumber,totalPages,sampleStatuses:sampleStatuses||{}});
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
        if(saved.modified&&status==='deleted')await discardAttachments(id,existing.data);
        return saved.modified?json({status}):json({message:'다른 변경이 먼저 저장됐습니다. 다시 시도해 주세요.'},409);
      }
      if(route.startsWith('/api/public-posts/')&&['PUT','DELETE'].includes(request.method)){
        const id=route.slice('/api/public-posts/'.length);
        const token=editToken;
        if(!idPattern.test(id))return missing();
        if(request.headers.get('origin')&&request.headers.get('origin')!==url.origin)return json({message:'같은 사이트에서 요청해 주세요.'},403);
        const existing=await store.getWithMetadata(id,{type:'json'});
        if(existing?.data.status==='deleted')return missing();
        const scheduledEdit=url.searchParams.get('scheduled')==='1';
        if(scheduledEdit){
          if(!operator||!sameOrigin(request)||request.method!=='PUT')return json({message:'운영자만 예약을 수정할 수 있습니다.'},403);
          if(existing?.data.status!=='public'||!awaitingPublication(existing.data))return json({message:'이미 발행됐거나 취소된 예약입니다.'},409);
        }else if(awaitingPublication(existing?.data))return missing();
        if(existing?.data.boardId==='notices'&&!operator)return json({message:'운영자 로그인이 필요합니다.'},403);
        const recovered=validPostGrant(request,id,existing?.data);
        const author=existing&&!existing.data.password&&await accountOwns(existing.data);
        if((recovered||author)&&!sameOrigin(request))return json({message:'같은 사이트에서 요청해 주세요.'},403);
        if(existing?.data.memberId&&!author&&!recovered&&(!existing.data.password||!await accountOwns(existing.data)))return json({message:'게시글 작성자만 수정하거나 삭제할 수 있습니다.'},403);
        if(!scheduledEdit&&!recovered&&!author&&!tokenPattern.test(token))return json({message:'글 작성자 인증 정보가 올바르지 않습니다.'},400);
        const digest=scheduledEdit||recovered||author?existing.data.editHash:sha(token);
        if(existing&&(!existing.data.editHash||!timingSafeEqual(Buffer.from(existing.data.editHash),Buffer.from(digest))))return json({message:'이 글의 작성자 권한을 확인할 수 없습니다.'},403);
        const password=readPostPassword(request);
        const savedPassword=existing?.data.password;
        if(!recovered&&savedPassword&&!await checkPostPassword(password,savedPassword))return json({message:'게시글 비밀번호가 올바르지 않습니다.'},403);
        if(request.method==='DELETE'){
          if(existing){
            const unpublish=url.searchParams.get('unpublish')==='1';
            if(unpublish&&existing.data.status==='hidden')return json({message:'운영자가 비공개한 글입니다.'},409);
            const status=unpublish?'withdrawn':'deleted';
            const saved=await store.setJSON(id,status==='withdrawn'?{status,editHash:digest,password:savedPassword,createdAt:existing.data.createdAt}:{status},{onlyIfMatch:existing.etag});
            if(!saved.modified)return json({message:'다른 변경이 먼저 저장됐습니다. 다시 시도해 주세요.'},409);
            await discardAttachments(id,existing.data);
          }
          return new Response(null,{status:204});
        }
        if(!request.headers.get('content-type')?.startsWith('application/json'))return json({message:'JSON으로 글을 보내 주세요.'},415);
        const inputText=await request.text();
        if(inputText.length>2900000)return json({message:'첨부 이미지가 너무 큽니다.'},413);
        let input;
        try{input=JSON.parse(inputText)}catch{return json({message:'글 형식을 확인해 주세요.'},400)}
        let publishAt;
        if(input?.schedule!==undefined){
          if(!operator||!sameOrigin(request))return json({message:'운영자만 게시글을 예약할 수 있습니다.'},403);
          if(existing&&!scheduledEdit)return json({message:'새 글만 예약할 수 있습니다.'},409);
          publishAt=exactPostSchedule(input.schedule);
          if(!publishAt)return json({message:'한국 시간 기준으로 아직 지나지 않은 날짜와 시각을 선택해 주세요.'},400);
        }else if(scheduledEdit)return json({message:'발행 시각을 입력해 주세요.'},400);
        const title=clean(input?.title),body=clean(input?.body),boardId=clean(input?.boardId),link=urlOrEmpty(input?.link);
        let photo=clean(input?.photo);
        let format=input?.format===undefined&&body===existing?.data.body?existing?.data.format:normalizePostFormat(input?.format);
        if(input?.format!=null&&(!format||formattedText(format).trim()!==body))return json({message:'글 서식을 확인해 주세요.'},400);
        let width=photo&&photoWidth(input?.photoWidth ?? (photo===existing?.data.photo?existing.data.photoWidth:undefined));
        if(boardId==='notices'&&(!operator||!sameOrigin(request)))return json({message:'운영자 로그인이 필요합니다.'},403);
        if(publishAt&&boardId==='notices')return json({message:'예약 발행은 일반 게시판에서 사용할 수 있습니다.'},400);
        if(!boardById.has(boardId)||(!recovered&&!visibleBoard(boardId)))return json({message:'이 게시판에는 글을 올릴 수 없습니다.'},403);
        if(recovered&&boardId!==existing.data.boardId)return json({message:'게시판을 변경할 수 없습니다.'},400);
        const boardOptions=categoryBoardOptions(config,boardById.get(boardId));
        if(boardOptions.operatorOnly&&!operator&&existing?.data.boardId!==boardId)return json({message:'운영자만 이 게시판에 글을 등록할 수 있습니다.'},403);
        const memberOnly=!publishAt&&(recovered?Boolean(existing.data.memberOnly):input?.public===false);
        if(!recovered&&memberOnly&&!operator&&!await signedIn())return json({message:'로그인한 회원만 이 글을 게시할 수 있습니다.'},403);
        if(!title||title.length>90||!body||body.length>3000||(photo&&!imagePattern.test(photo)))return json({message:'제목, 본문, 첨부 이미지 형식을 확인해 주세요.'},400);
        const trade=boardOptions.layout==='trade';
        const price=trade?(input.price??existing?.data.price):existing?.data.price;
        const tags=readHashtags(input?.tags);
        if(input?.tags!==undefined&&(!Array.isArray(input.tags)||input.tags.some(tag=>typeof tag!=='string')||tags.invalid||tags.tooMany))return json({message:'해시태그는 각각 24자 이내로 최대 8개까지 입력해 주세요.'},400);
        const nickname=postNickname(input?.nickname);
        if(input?.nickname!==undefined&&input.nickname!==''&&!nickname)return json({message:'닉네임을 24자 이내로 입력해 주세요.'},400);
        const displayedName=publishAt?(nickname||randomScheduledNickname()):(recovered||input?.nickname===undefined?existing?.data.nickname:nickname);
        const needsPassword=!publishAt&&!recovered&&(input?.anonymous===true||(boardId!=='notices'&&(!displayedName||(!operator&&!await signedIn()))));
        if(needsPassword&&!password)return json({message:'익명 글은 6자 이상 128자 이내의 비밀번호가 필요합니다.'},400);
        const postPassword=savedPassword||(needsPassword?await hashPostPassword(password):undefined);
        let attachment=trade?'':input?.video===undefined?existing?.data.video:clean(input.video);
        let attachments=existing?.data.attachments;
        const prefix=id+'/'+digest+'/';
        if(input.attachments!==undefined){
          const requested=input.attachments;
          if(!Array.isArray(requested)||requested.length>maxPostAttachments)return json({message:'첨부 파일은 최대 '+maxPostAttachments+'개까지 등록할 수 있어요.'},400);
          const previous=new Map(storedAssets(existing?.data).map(asset=>[asset.id,asset]));
          const chosen=new Map(),paths=new Set();
          photo='';width=undefined;attachment='';
          for(const asset of requested){
            if(!asset||!['photo','video'].includes(asset.kind)||typeof asset.id!=='string'||chosen.has(asset.id))return json({message:'첨부 파일 정보를 확인해 주세요.'},400);
            const old=previous.get(asset.id);
            if(old&&old.kind!==asset.kind)return json({message:'첨부 파일 형식이 바뀌었습니다.'},400);
            const saved={id:asset.id,kind:asset.kind};
            if(asset.kind==='photo'){
              saved.width=photoWidth(asset.width);
              if(asset.id==='photo'&&old){photo=existing.data.photo;width=saved.width;}
              else if(!postAttachmentId.test(asset.id)||(!old&&!await store.get(photoKey(id,digest,asset.id),{type:'json'})))return json({message:'업로드한 사진을 확인할 수 없습니다.'},409);
            }else{
              if(trade)return json({message:'거래 글에는 상품 사진을 첨부해 주세요.'},400);
              saved.path=old?.path||clean(asset.path);
              if((asset.id!=='video'||!old)&&!postAttachmentId.test(asset.id))return json({message:'영상 첨부 정보를 확인해 주세요.'},400);
              if(!saved.path.startsWith(prefix)||!videoPathPattern.test(saved.path.slice(prefix.length))||paths.has(saved.path))return json({message:'영상 첨부 정보를 확인해 주세요.'},400);
              if(!old&&(!video||!await video.exists(saved.path)))return json({message:'업로드한 영상이 아직 확인되지 않았습니다.'},409);
              if(asset.id==='video')attachment=saved.path;
              paths.add(saved.path);
            }
            chosen.set(asset.id,saved);
          }
          const markers=(format||[]).filter(block=>block.media).map(block=>block.media);
          if(markers.length!==chosen.size||markers.some(marker=>!chosen.has(marker)))return json({message:'본문에 첨부한 파일을 확인해 주세요.'},400);
          attachments=markers.map(marker=>chosen.get(marker));
        }else if(!attachments){
          const assets={photo,video:attachment};
          if(input?.format!=null&&format?.some(block=>block.media&&!assets[block.media]))return json({message:'본문에 들어간 첨부 파일을 확인해 주세요.'},400);
          if(format)format=format.filter(block=>!block.media||assets[block.media]);
          const inlineVideo=format?.some(block=>block.media==='video');
          if(attachment){
            if((photo&&!inlineVideo&&!publishAt&&!existing?.data.publishAt)||!attachment.startsWith(prefix)||!videoPathPattern.test(attachment.slice(prefix.length)))return json({message:'영상 첨부 정보가 올바르지 않습니다.'},400);
            if(attachment!==existing?.data.video&&(!video||!await video.exists(attachment)))return json({message:'업로드한 영상이 아직 확인되지 않았습니다.'},409);
          }
        }
        if(trade&&(!validTradePrice(price)||!(photo||attachments?.some(asset=>asset.kind==='photo'))||input.video))return json({message:'거래 글에는 원 단위 가격과 상품 사진을 입력해 주세요.'},400);
        const now=Date.now();
        if(scheduledEdit&&!awaitingPublication(existing.data,now))return json({message:'이미 발행된 예약입니다.'},409);
        const memberId=existing?existing.data.memberId:!publishAt?(await signedIn())?.id:undefined;
        const operatorAuthor=existing?existing.data.operatorAuthor:Boolean(operator&&!memberId);
        const record={memberId,operatorAuthor,status:existing?.data.status==='hidden'?'hidden':memberOnly?'members':'public',memberOnly,editHash:digest,password:postPassword,title,body,format,boardId,link,photo,attachments,photoWidth:width||undefined,video:attachment,price,nickname:displayedName,tags:input?.tags===undefined?existing?.data.tags:tags.tags,createdAt:publishAt||existing?.data.createdAt||now,updatedAt:publishAt||now,publishAt:publishAt||existing?.data.publishAt};
        const result=await store.setJSON(id,record,existing?{onlyIfMatch:existing.etag}:{onlyIfNew:true});
        if(!result.modified)return json({message:'다른 변경이 먼저 저장됐습니다. 다시 시도해 주세요.'},409);
        if(existing)await discardAttachments(id,existing.data,record);
        return json({...publicRecord(id,record),videoPath:attachment,...(publishAt&&{publishAt})},existing?200:201);
      }
      if(!['GET','HEAD'].includes(request.method))return new Response(null,{status:405,headers:{Allow:'GET, HEAD'}});
      if(route==='/loop-sitemap-index.xml'||route==='/live-sitemap.xml'){
        const all=await keys(store),found=[],batch=50000;
        for(let offset=0;offset<all.length;offset+=50){
          const ids=all.slice(offset,offset+50);
          const records=await Promise.all(ids.map(id=>store.get(id,{type:'json'})));
          ids.forEach((id,index)=>{const record=records[index];if(isPublic(record)&&visibleBoard(record.boardId))found.push(id)});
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
        return page('최신 공개 글'+(pageNumber>1?' '+pageNumber+'페이지':''),'위버비아 실시간 공개 게시글',new URL(pathForPage(pageNumber),origin),'<h1>최신 공개 글</h1>'+(items?'<ul>'+items+'</ul>':'<p>아직 올라온 글이 없습니다.</p>')+previous+next,undefined,false,'',sections);
      }
      const id=route.startsWith('/live-posts/')?route.slice('/live-posts/'.length):'';
      if(!idPattern.test(id))return missing();
      const post=await store.get(id,{type:'json'});
      const canonical=new URL(pathFor(id),origin);
      if(!await readable(post)){
        if(post?.status!=='members'||!post.password||!visibleBoard(post.boardId))return missing();
        const privatePage=page('회원 공개 게시글','회원 공개 게시글',canonical,
          '<article class="loop-detail"><h1>회원 공개 게시글</h1><p>본문을 보려면 로그인해 주세요. 작성자는 게시글 비밀번호로 수정하거나 삭제할 수 있습니다.</p><div class="post-titlebar"><a href="/loop.html#login">로그인</a>'+'<a class="post-password-action" href="/loop.html#manage-post/'+id+'/edit">수정</a><a class="post-password-action" href="/loop.html#manage-post/'+id+'/delete">삭제</a></div></article>',undefined,false,'',sections);
        privatePage.headers.set('X-Robots-Tag','noindex');
        return new Response(privatePage.body,{status:403,headers:privatePage.headers});
      }
      const [state,banners]=await Promise.all([readDiscussion(store,id),activePostBanners(store).catch(()=>[])]);
      const summary=discussionSummary(state);
      const board=boardById.get(post.boardId);
      const content=articleContent(id,post,board?.name||'게시글',summary,canonical,banners,!post.password&&await accountOwns(post));
      const description=post.body.replace(/^LOOP 운영팀 시작글\n\n/,'').replace(/\s+/g,' ').slice(0,155);
      const response=page(post.title,description,canonical,content,{createdAt:new Date(post.createdAt).toISOString(),updatedAt:new Date(post.updatedAt).toISOString()},isLoopOperatorSignedIn(request,operatorKey),board?.parentId,sections);
      if(!isPublic(post)||!visibleBoard(post.boardId))response.headers.set('X-Robots-Tag','noindex');
      const cookie=request.method==='GET'&&discussionCookie(request);
      if(cookie)response.headers.set('Set-Cookie',cookie);
      return response;
    } catch {
      return json({message:'글 저장소에 연결하지 못했습니다. 잠시 후 다시 시도해 주세요.'},503);
    }
  };
}

