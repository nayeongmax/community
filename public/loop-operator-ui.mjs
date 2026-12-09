export async function operatorRequest(path, method = 'GET', data) {
  const response = await fetch(path,{method, cache:'no-store', ...(data ? {
    headers:{'Content-Type':'application/json'}, body:JSON.stringify(data),
  } : {})});
  const result = await response.json();
  if (!response.ok) throw new Error(result.message || '변경을 저장하지 못했습니다.');
  return result;
}

const bannersPath = '/api/loop-post-banners';
let bannerRequest;
let displayed = { route:'', id:'' };
const lastBannerKey = 'loop-post-banner-last';

function loadPostBanners() {
  bannerRequest ??= operatorRequest(bannersPath).finally(()=>{bannerRequest=undefined;});
  return bannerRequest;
}

export async function mountPostBanner(slot) {
  if (!slot || !['https:','http:'].includes(location.protocol)) return;
  try {
    const {banners}=await loadPostBanners();
    if (!banners.length) { slot.replaceChildren(); slot.hidden=true; return; }
    const route=location.href;
    let previous;
    try { previous=sessionStorage.getItem(lastBannerKey); } catch {}
    const current=displayed.route===route?banners.findIndex(banner=>banner.id===displayed.id):-1;
    const prior=banners.findIndex(banner=>banner.id===previous);
    const start=current>=0?current:prior>=0?(prior+1)%banners.length:Math.floor(Math.random()*banners.length);
    function display(offset){
      if(offset>=banners.length){slot.hidden=true;return;}
      const banner=banners[(start+offset)%banners.length];
      displayed={route,id:banner.id};
      try { sessionStorage.setItem(lastBannerKey,banner.id); } catch {}
      const target=document.createElement(banner.link?'a':'div');
      if(banner.link){target.href=banner.link;target.target='_blank';target.rel='sponsored noopener noreferrer';}
      const label=document.createElement('span'),image=document.createElement('img');
      label.textContent='광고';image.alt=banner.title;image.width=1200;image.height=320;
      image.addEventListener('error',()=>display(offset+1),{once:true});
      image.src=banner.imagePath;
      target.append(image,label);
      slot.replaceChildren(target);
      slot.hidden=false;
    }
    display(0);
  } catch {}
}

function localDate(timestamp) {
  if (!timestamp) return '';
  const date=new Date(timestamp);
  return new Date(timestamp-date.getTimezoneOffset()*60000).toISOString().slice(0,16);
}

async function bannerImage(file) {
  if (file.size>5*1024*1024 || !['image/png','image/jpeg','image/webp'].includes(file.type)) throw new Error('PNG, JPG, WebP 이미지를 5MB 이내로 선택해 주세요.');
  const bitmap=await createImageBitmap(file);
  try {
    const canvas=document.createElement('canvas');
    canvas.width=Math.min(1200,bitmap.width);
    canvas.height=Math.max(1,Math.round(bitmap.height*canvas.width/bitmap.width));
    if(canvas.height>1200)throw new Error('가로형 배너 이미지를 선택해 주세요.');
    canvas.getContext('2d').drawImage(bitmap,0,0,canvas.width,canvas.height);
    const image=canvas.toDataURL('image/webp',0.86);
    if(image.length>820000)throw new Error('이미지를 더 작게 만들어 다시 시도해 주세요.');
    return image;
  } finally { bitmap.close(); }
}

export function managePostBanners({node,button}) {
  const panel=node('section','','panel loop-admin-panel'), listing=node('div','','loop-admin-banner-list');
  const status=node('p','','sub');
  status.setAttribute('role','status');
  const editor=node('div');
  panel.append(node('h2','게시글 하단 배너'),node('p','한 건씩 노출 · 새로고침마다 교체 · 권장 1200 × 320px','sub'),status,listing,editor);
  let banners=[];
  const formatDate=new Intl.DateTimeFormat('ko-KR',{month:'short',day:'numeric',hour:'2-digit',minute:'2-digit',hourCycle:'h23'});
  function draw(current=null) {
    listing.replaceChildren();
    for(const banner of banners){
      const card=node('div','','loop-admin-banner-card'), image=node('img'), heading=node('strong',banner.title);
      image.src=banner.imagePath+'?manage=1';image.alt='';
      const now=Date.now();
      const valid=(!banner.start||banner.start<=now)&&(!banner.end||banner.end>now);
      const schedule=[banner.start?'시작 '+formatDate.format(banner.start):'',banner.end?'종료 '+formatDate.format(banner.end):'종료일 없음'].filter(Boolean).join(' · ');
      card.append(image,heading,node('span',valid?'노출 중':banner.start>now?'노출 예정':'노출 종료','sub'),button('편집',()=>draw(banner)),node('span',schedule,'sub loop-banner-schedule'));
      listing.append(card);
    }
    if(!banners.length)listing.append(node('p','등록된 배너가 없습니다.','sub'));
    const form=node('form','','form-panel loop-admin-banner-editor');
    function field(text,type,value=''){
      const wrapper=node('label',text), input=node('input');
      input.type=type;
      if(value)input.value=value;
      wrapper.append(input);
      form.append(wrapper);
      return input;
    }
    const name=field('광고 이름','text',current?.title),link=field('연결 주소 (선택)','url',current?.link);
    const file=field(current?'이미지 교체 (선택)':'배너 이미지','file');
    const start=field('노출 시작 (선택)','datetime-local',localDate(current?.start)),end=field('노출 종료 (선택)','datetime-local',localDate(current?.end));
    name.required=true;name.maxLength=90;file.required=!current;file.accept='image/png,image/jpeg,image/webp';link.placeholder='https://';
    const save=node('button',current?'변경 저장':'배너 등록','primary');
    save.type='submit';
    const actions=node('div','','loop-admin-actions');
    actions.append(save);
    if(current){
      actions.append(button('새 배너 등록',()=>draw()),button('삭제',async()=>{
        if(!window.confirm('이 배너를 삭제할까요?'))return;
        try{
          ({banners}=await operatorRequest(current.imagePath,'DELETE'));
          status.textContent='배너를 삭제했습니다.';
          draw();
        }catch(error){status.textContent=error.message;}
      },'danger'));
    }
    form.append(actions);
    form.onsubmit=async event=>{
      event.preventDefault();
      if(save.disabled)return;
      save.disabled=true;status.textContent='';
      try{
        const image=file.files[0]?await bannerImage(file.files[0]):undefined;
        const data={id:current?.id,title:name.value,link:link.value,image,start:start.value?Date.parse(start.value):0,end:end.value?Date.parse(end.value):0};
        ({banners}=await operatorRequest(bannersPath,'PUT',data));
        status.textContent='배너를 저장했습니다.';
        draw();
      }catch(error){status.textContent=error.message;}
      finally{save.disabled=false;}
    };
    editor.replaceChildren(node('h3',current?'배너 편집':'배너 추가'),form);
  }
  operatorRequest(bannersPath+'?manage=1').then(result=>{banners=result.banners;draw();}).catch(error=>{status.textContent=error.message;});
  return panel;
}
