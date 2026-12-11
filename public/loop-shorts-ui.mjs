import { categoryShortsGroups, curatedCategoryShorts, curatedShorts, seoulDay, shortsGroupFor, shortsSlots, youtubeId } from '/loop-shorts-data.mjs';

const dayRequests=new Map();

function dailyFeed(day,sectionId) {
  const key=sectionId||'home';
  let dayRequest=dayRequests.get(key);
  if (dayRequest?.day !== day || dayRequest.expires <= Date.now()) {
    const data = fetch('/api/loop-shorts'+(sectionId?'?section='+encodeURIComponent(sectionId):'')).then(async response => {
      if (!response.ok) return null;
      const feed = await response.json();
      return feed.day===day && Array.isArray(feed.items) && (sectionId?feed.items.length<=shortsSlots:feed.items.length===shortsSlots*2)
        && feed.items.every(item=>youtubeId.test(item.id)) ? feed : null;
    }).catch(() => null);
    dayRequest = { day, expires:Date.now()+(sectionId?30000:180000), data };
    dayRequests.set(key,dayRequest);
  }
  return dayRequest.data;
}

export function homeShorts({ node, button, openDialog, dialog, sectionId, name }) {
  const group=shortsGroupFor(sectionId);
  const day = seoulDay();
  const section = node('section','','loop-shorts');
  section.setAttribute('aria-labelledby','loop-shorts-heading');
  const header = node('div','','loop-shorts-head');
  const heading = node('h2',"TODAY'S ÜBERVIA");
  heading.id = 'loop-shorts-heading';
  header.append(heading,node('span',name?name+' · YouTube':'YouTube'));
  const grid = node('div','','loop-shorts-grid');
  section.append(header,grid);

  function play(item) {
    const wrap = node('div','','loop-shorts-player');
    const frame = node('iframe');
    frame.title = item.title;
    frame.src = 'https://www.youtube-nocookie.com/embed/'+item.id+'?autoplay=1&playsinline=1';
    frame.referrerPolicy = 'strict-origin-when-cross-origin';
    frame.allow = 'autoplay; encrypted-media; picture-in-picture; fullscreen';
    frame.allowFullscreen = true;
    wrap.append(frame);
    const close = button('×',()=>dialog.close(),'loop-shorts-close');
    close.setAttribute('aria-label','쇼츠 닫기');
    close.autofocus = true;
    dialog.prepend(close);
    dialog.classList.add('loop-shorts-dialog');
    dialog.addEventListener('close', () => {
      frame.remove();
      close.remove();
      dialog.classList.remove('loop-shorts-dialog');
    }, { once:true });
    openDialog(item.title,[wrap],[],false);
  }

  function draw(items) {
    const selected=items.filter(item=>!group||item.group===group);
    section.hidden=!selected.length;
    grid.replaceChildren(...selected.map(item => {
      const card = button('',()=>play(item),'loop-shorts-card');
      const thumbnail = node('div','','loop-shorts-thumb');
      const img = node('img');
      img.src = 'https://i.ytimg.com/vi/'+item.id+'/hqdefault.jpg';
      img.alt = '';
      img.decoding = 'async';
      img.loading = 'lazy';
      img.referrerPolicy = 'no-referrer';
      img.addEventListener('error',()=>img.remove(),{once:true});
      const playIcon = node('span','','loop-shorts-play');
      playIcon.setAttribute('aria-hidden','true');
      thumbnail.append(img,playIcon);
      const copy = node('div','','loop-shorts-copy');
      const topic = node('div','','loop-shorts-labels');
      topic.append(node('span',item.topic,'loop-shorts-topic'));
      if(item.promotion)topic.append(node('span','홍보','loop-shorts-promo'));
      copy.append(topic,node('strong',item.title),node('span',item.channel,'loop-shorts-channel'));
      card.append(thumbnail,copy);
      return card;
    }));
  }

  const curated = group?curatedCategoryShorts(day,group,name).slice(0,shortsSlots):curatedShorts(day);
  draw(curated);
  dailyFeed(day,sectionId).then(feed => {
    if (section.isConnected && feed?.items.length &&
        feed.items.some((item,index)=>item.promotion||item.id!==curated[index]?.id)) draw(feed.items);
  });
  return section;
}

export function manageShorts({ node, button, operatorSession=false, sections=[] }) {
  const panel=node('section','','panel loop-shorts-admin');
  const form=node('form');
  const status=node('p','','sub');
  status.setAttribute('role','status');
  const cards=node('div','','loop-shorts-admin-grid');
  const fields={};
  for(const [group,name] of Object.entries(categoryShortsGroups(sections))){
    const category=node('fieldset');
    category.append(node('legend',name));
    fields[group]=Array.from({length:shortsSlots},(_,index)=>{
      const label=node('label',index+1+'번 영상 링크');
      const input=node('input');
      input.type='url';
      input.placeholder='https://www.youtube.com/shorts/…';
      input.maxLength=512;
      label.append(input);
      category.append(label);
      return input;
    });
    cards.append(category);
  }
  const operatorLabel=node('label','쇼츠 운영자 키');
  const operatorKey=node('input');
  operatorKey.type='password';
  operatorKey.required=true;
  operatorKey.autocomplete='off';
  operatorLabel.append(operatorKey);
  const save=node('button','홍보 쇼츠 저장','primary');
  save.type='submit';
  const reload=button('다시 불러오기',load);
  const controls=node('div','','actions');
  controls.append(save,reload);
  let version='';
  let enabled=false;
  function busy(value){
    save.disabled=value||!enabled;
    reload.disabled=value;
    for(const input of Object.values(fields).flat())input.disabled=value;
  }
  function setFields(values){
    version=values.version;
    for(const [group,inputs] of Object.entries(fields)){
      inputs.forEach((input,index)=>{const id=values.groups[group]?.[index]?.id;input.value=id?'https://www.youtube.com/shorts/'+id:'';});
    }
  }
  async function load(){
    busy(true);
    status.textContent='홍보 쇼츠 설정을 불러오는 중이에요.';
    try{
      const response=await fetch('/api/loop-shorts',{cache:'no-store'});
      if(!response.ok)throw new Error();
      const current=await response.json();
      if(!current.promotions)throw new Error();
      enabled=operatorSession||current.adminEnabled;
      setFields(current.promotions);
      status.textContent=enabled?'':'Netlify에서 LOOP_SHORTS_ADMIN_KEY를 설정하면 변경을 저장할 수 있어요.';
    }catch{
      enabled=false;
      status.textContent='홍보 쇼츠 설정을 불러오지 못했어요.';
    }finally{busy(false);}
  }
  form.onsubmit=async event=>{
    event.preventDefault();
    if(save.disabled)return;
    const groups=Object.fromEntries(Object.entries(fields).map(([group,inputs])=>[group,inputs.map(input=>input.value)]));
    busy(true);
    try{
      const response=await fetch('/api/loop-shorts',{
        method:'PUT',headers:{'Content-Type':'application/json',...(!operatorSession&&{Authorization:'Bearer '+operatorKey.value.trim()})},
        body:JSON.stringify({version,groups}),
      });
      const current=await response.json();
      if(!response.ok)throw new Error(current.message);
      dayRequests.clear();
      setFields(current);
      status.textContent='홍보 쇼츠를 저장했어요.';
    }catch(error){status.textContent=error.message||'홍보 쇼츠를 저장할 수 없어요.';}
    finally{operatorKey.value='';busy(false);}
  };
  form.append(cards);
  if(!operatorSession)form.append(operatorLabel);
  form.append(controls,status);
  panel.append(node('h2','홍보 쇼츠'),node('p','등록한 영상은 해당 상위 카테고리에 먼저 표시됩니다. 추천 영상이 있으면 빈 자리를 채웁니다.','sub'),form);
  load();
  return panel;
}
