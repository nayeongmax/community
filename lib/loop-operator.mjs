import { createHash, createHmac, randomBytes, randomUUID, timingSafeEqual } from 'node:crypto';

const cookieName = '__Host-loop-operator';
const duration = 8 * 60 * 60;
const bannerKey = 'settings/post-banners';
export const sampleModerationKey = 'settings/sample-moderation';
const imagePattern = /^data:image\/(png|jpeg|webp);base64,([a-z0-9+/]+={0,2})$/i;
const idPattern = /^[0-9a-f-]{36}$/i;

export const adminJson = (data, status = 200) => Response.json(data, {
  status, headers: { 'Cache-Control': 'no-store' },
});
export const sameOrigin = request => request.headers.get('origin') === new URL(request.url).origin;
const keyReady = secret => typeof secret === 'string' && secret.length > 0;
const digest = value => createHash('sha256').update(value).digest();
const signature = (secret, value) => createHmac('sha256', secret).update(value).digest('hex');

export function configuredLoopOperator(env) {
  if (keyReady(env.LOOP_OPERATOR_PASSWORD)) {
    const username = env.LOOP_OPERATOR_USERNAME?.trim() || 'admin';
    const secret = createHmac('sha256', env.LOOP_OPERATOR_PASSWORD).update('LOOP operator '+username).digest('hex');
    return { username, password:env.LOOP_OPERATOR_PASSWORD, secret };
  }
  const password = env.LOOP_ADMIN_KEY || env.LOOP_SHORTS_ADMIN_KEY;
  return { username:env.LOOP_ADMIN_USERNAME?.trim() || 'admin', password, secret:password };
}

function readOperatorSession(request, secret, now = Date.now()) {
  if (!keyReady(secret)) return null;
  const cookie = request.headers.get('cookie')?.split(/;\s*/).find(part => part.startsWith(cookieName+'='));
  const token = cookie?.slice(cookieName.length+1);
  if (!token || !/^\d{13}\.[0-9a-f]{32}\.(login|confirmed)\.[0-9a-f]{64}$/.test(token)) return null;
  const [expires, nonce, level, mac] = token.split('.');
  if (Number(expires) <= now || !timingSafeEqual(Buffer.from(mac,'hex'), Buffer.from(signature(secret, expires+'.'+nonce+'.'+level),'hex'))) return null;
  return { expires:Number(expires), level };
}

export function isLoopOperatorSignedIn(request, secret) {
  return Boolean(readOperatorSession(request, secret));
}

export function isLoopOperator(request, secret, now = Date.now()) {
  return readOperatorSession(request, secret, now)?.level === 'confirmed';
}

export async function operatorSession(request, secret, username = 'admin', password = secret) {
  const current = readOperatorSession(request, secret);
  if (request.method === 'GET') return adminJson({ enabled:keyReady(secret), signedIn:Boolean(current), active:current?.level==='confirmed' });
  if (!sameOrigin(request)) return adminJson({message:'같은 사이트에서 다시 시도해 주세요.'},403);
  if (request.method === 'DELETE') {
    const response = adminJson({enabled:keyReady(secret),signedIn:false,active:false});
    response.headers.set('Set-Cookie', cookieName+'=; Path=/; Secure; HttpOnly; SameSite=Strict; Max-Age=0');
    return response;
  }
  if (request.method !== 'POST') return adminJson({message:'지원하지 않는 요청입니다.'},405);
  if (!keyReady(secret)) return adminJson({message:'운영자 계정 설정을 확인해 주세요.'},503);
  const input = await readInput(request, 64 * 1024);
  const confirming = input?.confirm === true;
  if (confirming && !current) return adminJson({message:'먼저 운영자 계정으로 로그인해 주세요.'},401);
  if ((!confirming && (typeof input?.username !== 'string' || !timingSafeEqual(digest(input.username.trim()),digest(username)))) ||
      typeof input?.key !== 'string' || !timingSafeEqual(digest(input.key),digest(password))) {
    return adminJson({message:confirming?'운영자 비밀번호를 확인해 주세요.':'운영자 아이디와 비밀번호를 확인해 주세요.'},403);
  }
  const now = Date.now();
  const expires = confirming ? current.expires : now+duration*1000;
  const data = expires+'.'+randomBytes(16).toString('hex')+'.'+(confirming?'confirmed':'login');
  const response = adminJson({enabled:true,signedIn:true,active:confirming});
  response.headers.set('Set-Cookie', cookieName+'='+data+'.'+signature(secret,data)+'; Path=/; Secure; HttpOnly; SameSite=Strict; Max-Age='+Math.ceil((expires-now)/1000));
  return response;
}

async function readInput(request, max) {
  if (!request.headers.get('content-type')?.startsWith('application/json') || Number(request.headers.get('content-length')) > max) return null;
  const raw = await request.text();
  if (raw.length > max) return null;
  try { return JSON.parse(raw); } catch { return null; }
}

function metadata({id,title,link,start,end}) {
  return {id,title,link,start,end,imagePath:'/api/loop-post-banners/'+id};
}

function active(banner, now) {
  return (!banner.start || banner.start <= now) && (!banner.end || now < banner.end);
}

function validImage(data) {
  if (typeof data !== 'string' || data.length > 820000) return null;
  const match = imagePattern.exec(data);
  if (!match) return null;
  const [,kind,encoded] = match;
  const bytes = Buffer.from(encoded,'base64');
  const valid = kind==='png' ? bytes.subarray(0,8).equals(Buffer.from('89504e470d0a1a0a','hex'))
    : kind==='jpeg' ? bytes[0]===255&&bytes[1]===216&&bytes[2]===255
    : bytes.subarray(0,4).toString()==='RIFF'&&bytes.subarray(8,12).toString()==='WEBP';
  return valid ? {kind,bytes} : null;
}

export async function activePostBanners(store) {
  const items=await store.get(bannerKey,{type:'json'})||[];
  const now=Date.now();
  return items.filter(item=>active(item,now)).map(metadata);
}

export async function postBanners(request, store, operator, imageId) {
  const url = new URL(request.url);
  const manage = url.searchParams.get('manage') === '1';
  if ((manage || request.method !== 'GET') && !operator) return adminJson({message:'운영자 로그인이 필요합니다.'},403);
  const entry = await store.getWithMetadata(bannerKey,{type:'json'});
  const items = entry?.data || [];
  const visible = manage ? items : items.filter(item => active(item,Date.now()));
  if (request.method === 'GET') {
    if (!imageId) return adminJson({banners:visible.map(metadata)});
    const data = validImage(visible.find(item => item.id===imageId)?.image);
    if (!data) return new Response(null,{status:404,headers:{'Cache-Control':'no-store'}});
    return new Response(data.bytes,{headers:{'Cache-Control':'no-store','Content-Type':'image/'+data.kind,'X-Content-Type-Options':'nosniff'}});
  }
  if (!sameOrigin(request)) return adminJson({message:'같은 사이트에서 다시 시도해 주세요.'},403);

  let next;
  if (request.method === 'DELETE' && imageId && idPattern.test(imageId)) {
    if (!items.some(item=>item.id===imageId)) return adminJson({message:'배너를 찾을 수 없습니다.'},404);
    next = items.filter(item => item.id!==imageId);
  } else if (request.method === 'PUT' && !imageId) {
    const input = await readInput(request, 825000);
    const current = input?.id && items.find(item=>item.id===input.id);
    if (!input || (input.id && !current)) return adminJson({message:'배너 설정이 올바르지 않습니다.'},400);
    if (!current && items.length >= 8) return adminJson({message:'배너는 최대 8개 등록할 수 있습니다.'},400);
    const title = typeof input.title==='string' ? input.title.trim() : '';
    const image = input.image || current?.image;
    const link = typeof input.link==='string' ? input.link.trim() : '';
    let linkUrl;
    try { if (link) linkUrl = new URL(link); } catch {}
    if (!title || title.length>90 || !validImage(image) || (link && (!linkUrl || linkUrl.protocol!=='https:' || linkUrl.username || linkUrl.password || link.length>1200))) {
      return adminJson({message:'광고 이름, 이미지, HTTPS 링크를 확인해 주세요.'},400);
    }
    const start = Number(input.start) || 0, end = Number(input.end) || 0;
    if (!Number.isSafeInteger(start)||!Number.isSafeInteger(end)||start<0||end<0||(start&&end&&end<=start)) {
      return adminJson({message:'노출 기간을 확인해 주세요.'},400);
    }
    const banner = {id:current?.id||randomUUID(),title,image,link:linkUrl?.href||'',start,end};
    next = current ? items.map(item=>item.id===banner.id?banner:item) : [...items,banner];
  } else return adminJson({message:'지원하지 않는 요청입니다.'},405);

  const saved = await store.setJSON(bannerKey,next,entry?{onlyIfMatch:entry.etag}:{onlyIfNew:true});
  if (!saved.modified) return adminJson({message:'다른 탭에서 설정이 변경됐습니다. 다시 시도해 주세요.'},409);
  return adminJson({banners:next.map(metadata)});
}
