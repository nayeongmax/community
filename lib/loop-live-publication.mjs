import { createHash, timingSafeEqual } from 'node:crypto';

const idPattern = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i;
const tokenPattern = /^[a-f0-9]{64}$/;
const imagePattern = /^data:image\/(?:png|jpeg|webp);base64,[a-z0-9+/=]+$/i;
const pathFor = id => '/live-posts/'+id;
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
  return {id,boardId:record.boardId,title:record.title,body:record.body,link:record.link,photo:record.photo,createdAt:record.createdAt,updatedAt:record.updatedAt,path:pathFor(id)};
}
async function keys(store) {
  const found=[];
  for await(const page of store.list({paginate:true})){
    for(const item of page.blobs){if(idPattern.test(item.key))found.push(item.key)}
  }
  return found;
}
function page(title,description,canonical,content,article) {
  const schema=article?JSON.stringify({'@context':'https://schema.org','@type':'Article',headline:title,description,datePublished:article.createdAt,dateModified:article.updatedAt,mainEntityOfPage:String(canonical)}).replace(/</g,'\\u003c'):'';
  const social='<meta property="og:description" content="'+esc(description)+'"><meta property="og:url" content="'+esc(canonical)+'"><meta property="og:type" content="'+(article?'article':'website')+'">'+(schema?'<script type="application/ld+json">'+schema+'</script>':'');
  return new Response('<!doctype html><html lang="ko"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>'+esc(title)+' · LOOP</title><meta name="description" content="'+esc(description)+'"><link rel="canonical" href="'+esc(canonical)+'"><meta property="og:title" content="'+esc(title)+'">'+social+'<style>body{margin:0;background:#f5f8fd;color:#172746;font:16px/1.7 system-ui,sans-serif}main{max-width:760px;margin:24px auto;background:white;padding:20px;border-radius:10px}a{color:#2058bf;text-decoration:none}p{overflow-wrap:anywhere}img{max-width:100%;height:auto}</style></head><body><main><nav><a href="/">LOOP 홈</a> · <a href="/live-posts">최신 공개 글</a></nav>'+content+'</main></body></html>',{headers:{'Content-Type':'text/html; charset=utf-8','Cache-Control':'no-store','X-Content-Type-Options':'nosniff'}});
}
export function handlerFor(store,policy,siteUrl) {
  return async request=>{
    const url = new URL(request.url);
    const origin = siteUrl || url.origin;
    const route = url.pathname.replace(/\/$/,'');
    try {
      if(route==='/api/public-posts'&&request.method==='GET'){
        const found=await keys(store);
        const entries=[];
        for(let offset=0;offset<found.length;offset+=50){
          const records=await Promise.all(found.slice(offset,offset+50).map(async id=>[id,await store.get(id,{type:'json'})]));
          for(const [id,record] of records)if(record){const {boardId,title,createdAt,path}=publicRecord(id,record);entries.push({id,boardId,title,createdAt,path})}
        }
        entries.sort((a,b)=>b.createdAt-a.createdAt);
        const pageNumber=Number(url.searchParams.get('page')||1),pageSize=100,totalPages=Math.max(1,Math.ceil(entries.length/pageSize));
        if(!Number.isInteger(pageNumber)||pageNumber<1||pageNumber>totalPages)return json({message:'이 목록 페이지가 없습니다.'},404);
        return json({posts:entries.slice((pageNumber-1)*pageSize,pageNumber*pageSize),pageNumber,totalPages});
      }
      if(route.startsWith('/api/public-posts/')&&['PUT','DELETE'].includes(request.method)){
        const id=route.slice('/api/public-posts/'.length);
        const token=request.headers.get('x-loop-edit-token')||'';
        if(!idPattern.test(id)||!tokenPattern.test(token))return json({message:'글 주소나 작성자 인증 정보가 올바르지 않습니다.'},400);
        if(request.headers.get('origin')&&request.headers.get('origin')!==url.origin)return json({message:'같은 사이트에서 요청해 주세요.'},403);
        const existing=await store.getWithMetadata(id,{type:'json'});
        const digest=sha(token);
        if(existing&&(!existing.data.editHash||!timingSafeEqual(Buffer.from(existing.data.editHash),Buffer.from(digest))))return json({message:'이 글의 작성자 권한을 확인할 수 없습니다.'},403);
        if(request.method==='DELETE'){
          if(existing)await store.delete(id);
          return new Response(null,{status:204});
        }
        if(!request.headers.get('content-type')?.startsWith('application/json'))return json({message:'JSON으로 글을 보내 주세요.'},415);
        const inputText=await request.text();
        if(inputText.length>2900000)return json({message:'첨부 이미지가 너무 큽니다.'},413);
        let input;
        try{input=JSON.parse(inputText)}catch{return json({message:'글 형식을 확인해 주세요.'},400)}
        const title=clean(input?.title),body=clean(input?.body),boardId=clean(input?.boardId),link=urlOrEmpty(input?.link),photo=clean(input?.photo);
        if(!Object.hasOwn(policy,boardId))return json({message:'이 게시판은 운영 서버의 회원 권한 연동이 필요하거나 공개 글을 받을 수 없습니다.'},403);
        if(!title||title.length>90||!body||body.length>3000||(photo&&!imagePattern.test(photo)))return json({message:'제목, 본문, 첨부 이미지 형식을 확인해 주세요.'},400);
        const now=Date.now();
        const record={editHash:digest,title,body,boardId,link,photo,createdAt:existing?.data.createdAt||now,updatedAt:now};
        const result=await store.setJSON(id,record,existing?{onlyIfMatch:existing.etag}:{onlyIfNew:true});
        if(!result.modified)return json({message:'다른 변경이 먼저 저장됐습니다. 다시 시도해 주세요.'},409);
        return json(publicRecord(id,record),existing?200:201);
      }
      if(!['GET','HEAD'].includes(request.method))return new Response(null,{status:405,headers:{Allow:'GET, HEAD'}});
      if(route==='/loop-sitemap-index.xml'||route==='/live-sitemap.xml'){
        const found=await keys(store),batch=50000;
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
      if(!post)return missing();
      const canonical=new URL(pathFor(id),origin),date=new Date(post.updatedAt);
      const content='<p>'+esc(policy[post.boardId]||'게시글')+'</p><h1>'+esc(post.title)+'</h1><time datetime="'+date.toISOString()+'">'+new Intl.DateTimeFormat('ko-KR',{dateStyle:'medium',timeStyle:'short',timeZone:'Asia/Seoul'}).format(date)+'</time><p style="white-space:pre-wrap">'+esc(post.body)+'</p>'+(post.photo?'<img alt="첨부 이미지" src="'+esc(post.photo)+'">':'')+(post.link?'<p><a href="'+esc(post.link)+'" rel="ugc noopener noreferrer">첨부 링크</a></p>':'');
      return page(post.title,post.body.replace(/\s+/g,' ').slice(0,155),canonical,'<article>'+content+'</article>',{createdAt:new Date(post.createdAt).toISOString(),updatedAt:date.toISOString()});
    } catch {
      return json({message:'글 저장소에 연결하지 못했습니다. 잠시 후 다시 시도해 주세요.'},503);
    }
  };
}

