import { createHmac, randomBytes, scrypt, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';

const derive = promisify(scrypt);

export function readPostPassword(request) {
  const input=request.headers.get('x-loop-post-password')||'';
  if(!/^[A-Za-z0-9_-]{1,704}$/.test(input))return '';
  const password=Buffer.from(input,'base64url').toString('utf8');
  return password.trim().length>=6&&password.length<=128?password:'';
}

export async function hashPostPassword(password, salt=randomBytes(16).toString('hex')) {
  const digest=await derive(password,salt,32);
  return {salt,hash:digest.toString('hex')};
}

export async function checkPostPassword(password, saved) {
  if(!password)return false;
  const expected=Buffer.from(saved.hash,'hex');
  const {hash}=await hashPostPassword(password,saved.salt);
  const actual=Buffer.from(hash,'hex');
  return expected.length===actual.length&&timingSafeEqual(expected,actual);
}

function grantSignature(id, expires, password) {
  return createHmac('sha256', Buffer.from(password.hash,'hex')).update('loop-post-management:'+id+':'+expires).digest('hex');
}

export function issuePostGrant(id, password) {
  const expires = Date.now()+15*60_000;
  return expires+'.'+grantSignature(id,expires,password);
}

export function validPostGrant(request, id, record) {
  const match=/^(\d{13})\.([a-f0-9]{64})$/.exec(request.headers.get('x-loop-post-grant')||'');
  if(!record?.password||!match||Number(match[1])<=Date.now())return false;
  return timingSafeEqual(Buffer.from(match[2],'hex'),Buffer.from(grantSignature(id,match[1],record.password),'hex'));
}

export async function reservePostPasswordAttempt(store,id,now=Date.now()) {
  const key='post-password-attempts/'+id, windowMs=10*60_000;
  for(let attempt=0;attempt<5;attempt++){
    const current=await store.getWithMetadata(key,{type:'json'});
    const windowActive=current&&current.data.expires>now;
    if(windowActive&&current.data.count>=10)return false;
    const next=windowActive?{...current.data,count:current.data.count+1}:{count:1,expires:now+windowMs};
    const saved=await store.setJSON(key,next,current?{onlyIfMatch:current.etag}:{onlyIfNew:true});
    if(saved.modified)return true;
  }
  return false;
}
