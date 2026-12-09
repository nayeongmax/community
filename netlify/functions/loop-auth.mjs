import { loopAuth, loopAuthConfig } from '../../lib/loop-auth.mjs';

export const config = { path: '/api/loop-auth/:action' };

export default async (request,context) => {
  try {
    return await loopAuth(request,context.deploy?.context==='production'?loopAuthConfig():null);
  } catch {
    return Response.json({message:'회원 인증 서버에 연결하지 못했습니다.'},{status:503,headers:{'Cache-Control':'no-store'}});
  }
};
