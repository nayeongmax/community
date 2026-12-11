import { operatorRequest } from '/loop-operator-ui.mjs';

const endpoint='/api/loop-auth';

export const loadLoopMember=()=>operatorRequest(endpoint+'/session');
export const logoutLoopMember=()=>operatorRequest(endpoint+'/logout','POST',{});
export const saveLoopMember=nickname=>operatorRequest(endpoint+'/profile','POST',{nickname});

export function liveAuthForm({node,button,mode,configured,google,onLogin,onOperatorLogin,onSignupConfirmation}) {
  const form=node('form','','auth flow');
  const status=node('p','','hint');
  status.setAttribute('role','status');
  if(configured===null){form.append(node('p','회원 로그인 설정을 확인하는 중입니다.','hint'));return form;}
  const login=mode==='login', signup=mode==='signup', reset=mode==='reset-password', recovery=mode==='recover', lookup=mode==='lookup';
  if(!configured&&!login){form.append(node('p','회원 로그인은 인증 서버가 연결되면 사용할 수 있습니다. 공개 게시판은 계속 이용할 수 있어요.','hint'));return form;}
  function field(label,type,autocomplete){
    const wrap=node('label',label), input=node('input');
    input.type=type;input.required=true;input.autocomplete=autocomplete;
    wrap.append(input);form.append(wrap);return input;
  }
  if(lookup){
    form.append(node('p','가입에 사용한 이메일이 로그인 아이디입니다. Google로 가입했다면 같은 Google 계정으로 로그인하세요.','hint'),button('로그인으로',()=>{location.hash='login'},'textbtn'));
    return form;
  }
  const email=reset?null:field('이메일',login?'text':'email',login?'username':'email');
  if(email){email.maxLength=254;email.inputMode='email';email.autocapitalize='none';email.spellcheck=false;}
  const nickname=signup?field('닉네임','text','nickname'):null;
  if(nickname){nickname.maxLength=24;nickname.minLength=2;}
  const password=recovery?null:field(reset?'새 비밀번호':'비밀번호','password',login?'current-password':'new-password');
  if(password)password.maxLength=128;
  const confirmation=signup||reset?field('비밀번호 확인','password','new-password'):null;
  if(confirmation){confirmation.minLength=password.minLength=8;confirmation.maxLength=128;}
  const submit=node('button',login?'로그인':signup?'가입 링크 받기':reset?'비밀번호 저장':'재설정 링크 받기','primary');
  submit.type='submit';
  form.append(status,submit);
  if((login||signup)&&google){
    const google=node('a','Google로 계속하기','loop-google-signin');
    google.href=endpoint+'/google';
    form.append(google);
  }
  const links=node('div','','links');
  if(login)links.append(button('회원가입',()=>{location.hash='signup'},'textbtn'),button('비밀번호 찾기',()=>{location.hash='recover'},'textbtn'));
  else links.append(button('로그인으로',()=>{location.hash='login'},'textbtn'));
  form.append(links);
  const authError=new URLSearchParams(location.search).get('auth');
  if(login&&authError)status.textContent=authError==='google'?'Google 인증을 시작하지 못했습니다.':'인증 링크가 만료됐거나 다른 브라우저에서 열렸습니다. 다시 로그인해 주세요.';
  form.onsubmit=async event=>{
    event.preventDefault();
    if(confirmation&&password.value!==confirmation.value){status.textContent='비밀번호 확인이 일치하지 않습니다.';return;}
    if(submit.disabled)return;
    submit.disabled=true;
    try{
      const identity=email?.value.trim();
      if(login&&!identity.includes('@')){
        const session=await operatorRequest('/api/loop-operator','POST',{username:identity,key:password.value});
        form.reset();onOperatorLogin(session);return;
      }
      if(!configured)throw new Error('회원 로그인은 인증 서버가 연결되면 사용할 수 있습니다.');
      const action=reset?'reset':mode;
      const result=await operatorRequest(endpoint+'/'+action,'POST',{email:identity,password:password?.value,nickname:nickname?.value});
      if(result.profile)onLogin(result.profile);
      else if(signup&&result.confirmation){
        form.reset();
        status.textContent='가입 이메일로 보낸 링크를 열어 인증해 주세요.';
        if(form.isConnected)onSignupConfirmation();
      }
      else status.textContent=result.message;
    }catch(error){status.textContent=error.message;}
    finally{submit.disabled=false;}
  };
  return form;
}
