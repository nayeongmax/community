import { curatedCategoryShorts, curatedShorts, seoulDay, shortsGroups, shortsSlots, youtubeId } from '../public/loop-shorts-data.mjs';

const snapshotKey = 'daily-shorts';
const searches = [
  ['parent','육아','어린이집 등원 준비 쇼츠'],
  ['parent','육아','아이 집콕놀이 쇼츠'],
  ['parent','육아','부모 일상 육아 팁 쇼츠'],
  ['work','재택·프리랜서','프리랜서 외주 견적 쇼츠'],
  ['work','재택·프리랜서','재택 업무 팁 쇼츠'],
  ['work','AI·콘텐츠','캡컷 자막 쇼츠|AI 영상 편집 쇼츠'],
];

export async function dailyShorts(store, now = Date.now()) {
  const day = seoulDay(now);
  const saved = await store?.get(snapshotKey, { type: 'json' });
  if (saved?.day === day && saved.items.length === searches.length) return saved;
  return { day, source:'curated', items:curatedShorts(day) };
}

function durationInSeconds(value) {
  const parts = value?.match(/^PT(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?$/);
  return parts ? Number(parts[1]||0)*3600+Number(parts[2]||0)*60+Number(parts[3]||0) : 0;
}

function isShort(item) {
  const seconds=durationInSeconds(item.contentDetails?.duration);
  const text=[item.snippet?.title,item.snippet?.description,...(item.snippet?.tags||[])].join(' ');
  return item.status?.embeddable&&item.status.privacyStatus==='public'&&seconds>0&&seconds<=180&&
    /(?:^|[^\p{L}\p{N}_])(?:shorts|쇼츠|숏츠)(?![\p{L}\p{N}_])/iu.test(text);
}

async function youtube(path, params, key, request) {
  const url = new URL(path, 'https://www.googleapis.com/youtube/v3/');
  url.search = new URLSearchParams(params).toString();
  const response = await request(url, {
    headers: { 'X-Goog-Api-Key': key },
    signal: AbortSignal.timeout(9000),
  });
  if (!response.ok) throw new Error('YouTube API HTTP '+response.status);
  return (await response.json()).items;
}

export async function refreshShorts(store, key, now = Date.now(), request = fetch) {
  const day = seoulDay(now);
  const previous = await store.get(snapshotKey, { type:'json' });
  if (previous?.day === day && previous.items.length === searches.length) return previous;
  const recent = new Date(now - 30*86400000).toISOString();
  const candidates = await Promise.all(searches.map(([, ,q]) => youtube('search', {
    part:'snippet', type:'video', q, maxResults:'8', order:'viewCount',
    publishedAfter:recent, regionCode:'KR', relevanceLanguage:'ko',
    videoDuration:'short', videoEmbeddable:'true', safeSearch:'strict',
  }, key, request)));
  const orderedIds = candidates.map(items => items.map(item => item.id.videoId).filter(id => youtubeId.test(id)));
  const ids = [...new Set(orderedIds.flat())];
  const details = ids.length ? await youtube('videos', {
    part:'snippet,contentDetails,status', id:ids.join(','),
  }, key, request) : [];
  const available = new Map(details.filter(isShort).map(item => [item.id,item.snippet]));
  const fallback = curatedShorts(day);
  const used = new Set([...(previous?.items?.map(item => item.id)||[]),...fallback.map(item=>item.id)]);
  let fresh = 0;
  const items = searches.map(([group,topic],index) => {
    const id = orderedIds[index].find(candidate => !used.has(candidate) && available.has(candidate));
    if (!id) return fallback[index];
    used.add(id);
    fresh++;
    const { title, channelTitle:channel } = available.get(id);
    return { id, group, topic, title, channel };
  });
  const snapshot = { day, source:fresh?'youtube':'curated', items };
  // If two invocations overlap, preserve the first published selection for the day.
  const existing = await store.getWithMetadata(snapshotKey,{type:'json'});
  if (existing?.data.day === day && existing.data.items.length === searches.length) return existing.data;
  await store.setJSON(snapshotKey,snapshot,existing?{onlyIfMatch:existing.etag}:{onlyIfNew:true});
  return snapshot;
}

export async function categoryDailyShorts(store,key,{group,name,day},request=fetch,now=Date.now()) {
  const fallback=curatedCategoryShorts(day,group,name);
  if(!store||!key)return fallback;
  const cacheKey='daily-category-shorts/'+group;
  const retryAfter=15*60*1000;
  let previous=[];
  try{
    const existing=await store.getWithMetadata(cacheKey,{type:'json'});
    const cached=existing?.data;
    if(cached?.name===name)previous=cached.items;
    if(cached?.name===name&&cached.day===day&&(cached.complete||cached.retryAt>now||
      (cached.retryAt===undefined&&cached.items.length>=shortsSlots)))return [...previous,...fallback];
    // Acquire a short retry window before the search so simultaneous visitors share a request.
    const reserved={day,name,items:previous,retryAt:now+retryAfter};
    const saved=await store.setJSON(cacheKey,reserved,existing?{onlyIfMatch:existing.etag}:{onlyIfNew:true});
    if(!saved.modified)return [...previous,...fallback];
    const latest=await store.getWithMetadata(cacheKey,{type:'json'});
    if(latest?.data.day!==day||latest.data.name!==name||latest.data.retryAt!==reserved.retryAt)return [...previous,...fallback];
    const candidates=await youtube('search',{part:'snippet',type:'video',q:name+' 쇼츠',maxResults:'24',
      regionCode:'KR',relevanceLanguage:'ko',videoDuration:'short',videoEmbeddable:'true',safeSearch:'strict'},key,request);
    const ids=[...new Set(candidates.map(item=>item.id?.videoId).filter(id=>youtubeId.test(id)))];
    const details=ids.length?await youtube('videos',{part:'snippet,contentDetails,status',id:ids.join(',')},key,request):[];
    const shorts=new Map(details.filter(isShort).map(item=>[item.id,item]));
    const items=ids.filter(id=>shorts.has(id)).map(id=>{
      const {title,channelTitle:channel}=shorts.get(id).snippet;
      return {id,group,topic:name,title,channel};
    });
    const prioritized=[...items,...previous.filter(item=>!shorts.has(item.id))];
    await store.setJSON(cacheKey,{...reserved,items:prioritized.slice(0,shortsSlots),complete:items.length>=shortsSlots},{onlyIfMatch:latest.etag});
    return [...prioritized,...fallback];
  }catch{return [...previous,...fallback]}
}

export function displayShorts(items, promoGroups = {}, reserve = [], groups = shortsGroups) {
  const ids = new Set(Object.keys(groups).flatMap(group=>(promoGroups[group]||[]).map(item=>item.id)));
  return Object.keys(groups).flatMap(group=>[
    ...(promoGroups[group]||[]).map(item=>({...item,group,topic:groups[group],promotion:true})),
    ...[...items,...reserve].filter(item=>{
      if(item.group!==group||ids.has(item.id))return false;
      ids.add(item.id);
      return true;
    }),
  ].slice(0,shortsSlots));
}
