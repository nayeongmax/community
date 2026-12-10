import { createHash, randomUUID, timingSafeEqual } from 'node:crypto';
import { shortsGroups, shortsSlots, youtubeId } from '../public/loop-shorts-data.mjs';

const key = 'shorts-promotions';
const empty = { version:'', groups:{} };
const json = (value,status=200) => Response.json(value,{status,headers:{'Cache-Control':'no-store'}});

export function videoId(value) {
  if (typeof value !== 'string') return '';
  try {
    const url = new URL(value.trim());
    if (url.protocol!=='https:'||url.username||url.password||url.port) return '';
    const path = url.pathname.split('/').filter(Boolean);
    let id;
    if(url.hostname==='youtu.be'&&path.length===1)id=path[0];
    else if(['www.youtube.com','youtube.com','m.youtube.com'].includes(url.hostname)){
      if(path[0]==='shorts'&&path.length===2)id=path[1];
      else if(url.pathname==='/watch')id=url.searchParams.get('v');
    }
    return id&&youtubeId.test(id)?id:'';
  } catch { return ''; }
}

export function adminConfigured(secret) {
  return typeof secret === 'string' && secret.length >= 32;
}

export async function readPromotions(store) {
  return (await store?.get(key,{type:'json'})) || empty;
}

export async function savePromotions(request, store, secret, fetchVideo=fetch, operator=false, categories=shortsGroups) {
  if (!store||(!operator&&!adminConfigured(secret))) return json({message:'Netlify에서 쇼츠 운영자 키를 설정한 뒤 저장할 수 있어요.'},503);
  const supplied = request.headers.get('authorization')?.match(/^Bearer (.{32,512})$/)?.[1] || '';
  const sha = value => createHash('sha256').update(value).digest();
  if ((!operator&&(!supplied||!timingSafeEqual(sha(secret),sha(supplied))))||request.headers.get('origin')!==new URL(request.url).origin) {
    return json({message:'운영자 키를 확인해 주세요.'},403);
  }
  if (!request.headers.get('content-type')?.startsWith('application/json')) return json({message:'요청 형식을 확인해 주세요.'},415);
  const content=await request.text();
  if(content.length>128_000)return json({message:'입력한 링크가 너무 깁니다.'},413);
  let input;
  try { input=JSON.parse(content); } catch { return json({message:'요청 형식을 확인해 주세요.'},400); }
  const selections={};
  const seen=new Set();
  for(const group of Object.keys(categories)){
    const entries=input?.groups?.[group];
    if(entries===undefined&&!Object.hasOwn(shortsGroups,group))continue;
    if(!Array.isArray(entries)||entries.length!==shortsSlots||entries.some(value=>typeof value!=='string'))return json({message:'카테고리별 링크를 확인해 주세요.'},400);
    const ids=[];
    for(const value of entries){
      if(!value.trim())continue;
      const id=videoId(value);
      if(!id)return json({message:'유튜브 쇼츠 또는 동영상의 HTTPS 주소를 넣어 주세요.'},400);
      if(seen.has(id))return json({message:'같은 영상은 한 번만 등록할 수 있어요.'},400);
      ids.push(id);
      seen.add(id);
    }
    selections[group]=ids;
  }
  const existing=await store.getWithMetadata(key,{type:'json'});
  const previous=existing?.data||empty;
  if(input.version!==previous.version)return json({message:'다른 변경이 먼저 저장됐어요. 다시 불러와 주세요.'},409);
  const videos=new Map(Object.values(previous.groups).flat().map(item=>[item.id,item]));
  try {
    await Promise.all([...seen].filter(id=>!videos.has(id)).map(async id=>{
      const url=new URL('https://www.youtube.com/oembed');
      url.searchParams.set('url','https://www.youtube.com/watch?v='+id);
      url.searchParams.set('format','json');
      const response=await fetchVideo(url,{signal:AbortSignal.timeout(7000)});
      if(!response.ok)throw new Error('Video unavailable');
      const data=await response.json();
      if(data.type!=='video'||typeof data.title!=='string'||typeof data.author_name!=='string')throw new Error('Invalid metadata');
      videos.set(id,{id,title:data.title.slice(0,160),channel:data.author_name.slice(0,100)});
    }));
  } catch {
    return json({message:'재생 정보를 가져올 수 없는 영상이 있어요. 공개 상태와 외부 재생 허용 여부를 확인해 주세요.'},422);
  }
  const groups={...previous.groups,...Object.fromEntries(Object.entries(selections).map(([group,ids])=>[group,ids.map(id=>videos.get(id))]))};
  const promotions={version:randomUUID(),groups};
  const result=await store.setJSON(key,promotions,existing?{onlyIfMatch:existing.etag}:{onlyIfNew:true});
  return result.modified?json(promotions):json({message:'다른 변경이 먼저 저장됐어요. 다시 불러와 주세요.'},409);
}
