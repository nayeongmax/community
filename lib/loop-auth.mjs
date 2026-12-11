import { createClient } from '@supabase/supabase-js';
import { postNickname } from '../public/loop-post-content.mjs';
import { adminJson as json, sameOrigin } from './loop-operator.mjs';

const path = '/api/loop-auth';
const accessCookie = '__Host-loop-member';
const refreshCookie = '__Host-loop-member-refresh';
const verifierCookie = '__Host-loop-member-pkce';
const storageKey = 'loop-member';
const verifierKey = storageKey+'-code-verifier';

export function loopAuthConfig(env=process.env) {
  const key=env.SUPABASE_PUBLISHABLE_KEY||env.SUPABASE_ANON_KEY;
  try {
    const url=new URL(env.SUPABASE_URL);
    return url.protocol==='https:'&&!url.username&&!url.password&&key?{url:url.origin,key}:null;
  } catch { return null; }
}

function cookie(request,name) {
  const value=request.headers.get('cookie')?.split(/;\s*/).find(part=>part.startsWith(name+'='))?.slice(name.length+1);
  try { return value ? decodeURIComponent(value) : ''; } catch { return ''; }
}

function putCookie(response,name,value,seconds) {
  response.headers.append('Set-Cookie',name+'='+encodeURIComponent(value)+'; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age='+seconds);
}

function saveSession(response,session) {
  if (!session) return response;
  putCookie(response,accessCookie,session.access_token,session.expires_in||3600);
  putCookie(response,refreshCookie,session.refresh_token,60*60*24*30);
  return response;
}

function profile(user) {
  return user?{id:user.id,nickname:postNickname(user.user_metadata?.nickname)||'회원'}:null;
}

async function userFor(client,request) {
  const token=cookie(request,accessCookie);
  if (!token) return null;
  const {data}=await client.auth.getUser(token);
  return data.user||null;
}

export async function getLoopMember(request, config = loopAuthConfig()) {
  if (!config || !cookie(request, accessCookie)) return null;
  return profile(await userFor(clientFor(config, request).client, request));
}

export async function hasLoopMember(request, config = loopAuthConfig()) {
  return Boolean(await getLoopMember(request,config));
}

function clientFor(config,request) {
  const memory=new Map();
  const verifier=cookie(request,verifierCookie);
  if(verifier)memory.set(verifierKey,verifier);
  const client=createClient(config.url,config.key,{
    auth:{storageKey,storage:{
      getItem:key=>memory.get(key)||null,
      setItem:(key,value)=>{memory.set(key,value);},
      removeItem:key=>{memory.delete(key);},
    },flowType:'pkce',persistSession:true,detectSessionInUrl:false,autoRefreshToken:false},
  });
  return {client,memory};
}

function saveVerifier(response,memory) {
  const value=memory.get(verifierKey);
  if(value)putCookie(response,verifierCookie,value,600);
  return response;
}

function redirect(request,target) {
  return new Response(null,{status:303,headers:{Location:new URL(target,request.url).href,'Cache-Control':'no-store','Referrer-Policy':'no-referrer'}});
}

function authError(error) {
  if(error?.status===429)return json({message:'요청이 너무 많습니다. 잠시 후 다시 시도해 주세요.'},429);
  if(error?.code==='email_not_confirmed')return json({message:'이메일 인증을 완료한 뒤 로그인해 주세요.'},403);
  if(error?.code==='invalid_credentials')return json({message:'이메일이나 비밀번호를 확인해 주세요.'},401);
  return json({message:'계정 요청을 완료하지 못했습니다. 입력 내용을 확인해 주세요.'},400);
}

let providerCache;
async function googleAvailable(config) {
  if(providerCache?.url===config.url&&providerCache?.expires>Date.now())return providerCache.available;
  let available=false;
  try{
    const response=await fetch(config.url+'/auth/v1/settings',{headers:{apikey:config.key},signal:AbortSignal.timeout(4000)});
    if(response.ok)available=(await response.json()).external?.google===true;
  }catch{}
  providerCache={url:config.url,expires:Date.now()+20000,available};
  return available;
}

export async function loopAuth(request,config) {
  const url=new URL(request.url);
  const action=url.pathname.slice(path.length+1);
  if(!config){
    if(action==='session'&&request.method==='GET')return json({configured:false,profile:null});
    return json({message:'운영 사이트의 회원 인증 연결이 아직 설정되지 않았습니다.'},503);
  }
  const {client,memory}=clientFor(config,request);
  const callback=new URL(path+'/callback',url.origin);

  if(action==='session'&&request.method==='GET'){
    const [current,google]=await Promise.all([userFor(client,request),googleAvailable(config)]);
    if(current)return json({configured:true,google,profile:profile(current)});
    const refresh_token=cookie(request,refreshCookie);
    if(refresh_token){
      const {data}=await client.auth.refreshSession({refresh_token});
      if(data.session)return saveSession(json({configured:true,google,profile:profile(data.user)}),data.session);
    }
    return json({configured:true,google,profile:null});
  }
  if(action==='google'&&request.method==='GET'){
    if(!await googleAvailable(config))return redirect(request,'/loop.html?auth=google#login');
    const {data,error}=await client.auth.signInWithOAuth({provider:'google',options:{
      redirectTo:callback.href,skipBrowserRedirect:true,
    }});
    if(error||!data.url)return redirect(request,'/loop.html?auth=google#login');
    return saveVerifier(redirect(request,data.url),memory);
  }
  if(action==='callback'&&request.method==='GET'){
    const code=url.searchParams.get('code');
    const recovery=url.searchParams.get('flow')==='recovery';
    if(!code||!memory.has(verifierKey))return redirect(request,'/loop.html?auth=expired#login');
    const {data,error}=await client.auth.exchangeCodeForSession(code);
    if(error||!data.session)return redirect(request,'/loop.html?auth=expired#login');
    const response=saveSession(redirect(request,recovery?'/loop.html#reset-password':'/loop.html#my'),data.session);
    putCookie(response,verifierCookie,'',0);
    return response;
  }
  if(request.method!=='POST')return json({message:'지원하지 않는 요청입니다.'},405);
  if(!sameOrigin(request))return json({message:'같은 사이트에서 다시 시도해 주세요.'},403);

  if(action==='logout'){
    const token=cookie(request,accessCookie);
    if(token)await client.auth.admin.signOut(token,'local').catch(()=>{});
    const response=json({profile:null});
    for(const name of [accessCookie,refreshCookie,verifierCookie])putCookie(response,name,'',0);
    return response;
  }
  if(!request.headers.get('content-type')?.startsWith('application/json'))return json({message:'요청 형식을 확인해 주세요.'},415);
  const raw=await request.text();
  if(raw.length>4096)return json({message:'요청 정보가 너무 깁니다.'},413);
  let input;
  try{input=JSON.parse(raw);}catch{return json({message:'입력 내용을 확인해 주세요.'},400);}
  const email=typeof input?.email==='string'?input.email.trim():'';
  const password=typeof input?.password==='string'?input.password:'';

  if(action==='recover'){
    callback.searchParams.set('flow','recovery');
    const {error}=await client.auth.resetPasswordForEmail(email,{redirectTo:callback.href});
    if(error)return authError(error);
    return saveVerifier(json({message:'등록된 이메일이라면 비밀번호 재설정 링크를 보냈습니다.'}),memory);
  }
  if(action==='login'||action==='signup'){
    if(!email||email.length>254||!password||password.length>128)return json({message:'이메일과 비밀번호를 확인해 주세요.'},400);
    const nickname=postNickname(input?.nickname);
    if(action==='signup'&&(!nickname||[...nickname].length<2||password.length<8))return json({message:'닉네임은 2~24자, 비밀번호는 8자 이상으로 입력해 주세요.'},400);
    const {data,error}=action==='login'?await client.auth.signInWithPassword({email,password})
      :await client.auth.signUp({email,password,options:{emailRedirectTo:callback.href,data:{nickname}}});
    if(error)return authError(error);
    const response=saveSession(json({profile:data.session?profile(data.user):null,confirmation:!data.session}),data.session);
    return saveVerifier(response,memory);
  }
  if(action==='reset'||action==='profile'){
    const current=await userFor(client,request);
    if(!current)return json({message:'먼저 로그인해 주세요.'},401);
    const session=await client.auth.setSession({access_token:cookie(request,accessCookie),refresh_token:cookie(request,refreshCookie)});
    if(session.error||!session.data.session)return json({message:'다시 로그인해 주세요.'},401);
    const nickname=postNickname(input?.nickname);
    if(action==='profile'&&(!nickname||[...nickname].length<2))return json({message:'닉네임은 2~24자로 입력해 주세요.'},400);
    if(action==='reset'&&(password.length<8||password.length>128))return json({message:'비밀번호는 8~128자로 입력해 주세요.'},400);
    const {data,error}=await client.auth.updateUser(action==='reset'?{password}:{data:{nickname}});
    return error?authError(error):saveSession(json({profile:profile(data.user)}),session.data.session);
  }
  return json({message:'요청을 찾을 수 없습니다.'},404);
}
