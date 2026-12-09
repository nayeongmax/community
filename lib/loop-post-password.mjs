import { randomBytes, scrypt, timingSafeEqual } from 'node:crypto';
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
