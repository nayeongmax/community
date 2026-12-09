import { preparePhoto } from '/loop-profile.mjs';

const targetKey = 'loop-activity-targets-v1';
const readKey = 'loop-notifications-read-v1';
const endpoint = '/api/loop-activity';
const dateFormat = new Intl.DateTimeFormat('ko-KR', { dateStyle:'medium', timeStyle:'short', timeZone:'Asia/Seoul' });
const dateGroup = new Intl.DateTimeFormat('ko-KR', { year:'numeric', month:'long', day:'numeric', timeZone:'Asia/Seoul' });
const categories = [
  ['all','전체'],['comment','댓글'],['reply','답글'],['like','공감'],
];

function stored(key) {
  try {
    const value = JSON.parse(localStorage.getItem(key));
    return Array.isArray(value)?value:[];
  } catch { return []; }
}

function save(key, items) {
  try { localStorage.setItem(key, JSON.stringify(items)); } catch {}
}

export function rememberActivity(path) {
  const [,kind,id] = path.match(/^\/api\/public-(posts|samples)\/([^/]+)\/discussion$/) || [];
  if (!id) return;
  save(targetKey, [...new Set([...stored(targetKey),kind==='samples'?'sample:'+id:id])]);
  window.dispatchEvent(new Event('loop:activity'));
}

function node(tag, text, className) {
  const element = document.createElement(tag);
  if (text) element.textContent = text;
  if (className) element.className = className;
  return element;
}

function link(text, href, className) {
  const element = node('a',text,className);
  element.href = href;
  return element;
}

function button(text, action, className, pressed) {
  const control = node('button',text,className);
  control.type = 'button';
  control.addEventListener('click',action);
  if (pressed!==undefined) control.setAttribute('aria-pressed',String(pressed));
  return control;
}

function icon(type) {
  const element = node('span',type==='like'?'♡':'','loop-account-icon '+type);
  element.setAttribute('aria-hidden','true');
  return element;
}

function timestamp(value) {
  const time = node('time',value?dateFormat.format(value):'');
  if (value) time.dateTime = new Date(value).toISOString();
  return time;
}

function ordered(items) {
  return items.sort((a,b)=>(b.createdAt||0)-(a.createdAt||0));
}

export function createAccountViews({ header, getLocal, getClaims, getProfile, saveProfile, loggedIn, online, logout }) {
  let notificationFilter = 'all';
  let activityFilter = 'posts';
  let entries = [];
  let active;
  let lastRefresh = 0;
  let pending = false;
  let discovered = false;
  let hasSession = false;
  let error = '';
  let read = new Set(stored(readKey));

  const notifications = () => ordered(entries.flatMap(entry=>entry.notifications.map(item=>({...item,title:entry.title,href:entry.href}))));
  const unread = items => items.filter(item=>!read.has(item.id)).length;
  const saveRead = () => save(readKey,[...read]);

  const bell = link('','#notifications','loop-header-bell');
  const badge = node('span','','loop-header-badge');
  bell.append(icon('bell'),badge);
  const profile = link('','#my','loop-header-profile');
  profile.setAttribute('aria-label','마이페이지');
  header.append(bell,profile);
  let headerPhoto;

  function avatar(photo) {
    if (!photo) return icon('profile');
    const image = node('img','','loop-avatar-photo');
    image.alt = '';
    image.src = photo;
    return image;
  }

  function updateHeader() {
    header.hidden = !loggedIn();
    const photo = loggedIn() ? getProfile().photo : '';
    if (headerPhoto!==photo) {
      headerPhoto = photo;
      profile.replaceChildren(avatar(photo),node('span','마이페이지'));
    }
    const count = unread(notifications());
    badge.textContent = count>99?'99+':String(count);
    badge.hidden = !count;
    bell.setAttribute('aria-label',count?'알림, 안 읽은 알림 '+count+'개':'알림');
    for (const item of [bell,profile]) {
      if (item.hash===location.hash) item.setAttribute('aria-current','page');
      else item.removeAttribute('aria-current');
    }
  }

  async function refresh(force = false) {
    if (pending||!loggedIn()||!online()||(!force&&Date.now()-lastRefresh<45000)) return;
    pending = true;
    lastRefresh = Date.now();
    try {
      if (!hasSession) {
        const response = await fetch(endpoint);
        if (!response.ok) throw new Error();
        hasSession = true;
      }
      const response = await fetch(endpoint,{
        method:'POST',headers:{'Content-Type':'application/json'},
        body:JSON.stringify({ posts:await getClaims(),targets:stored(targetKey),discover:!discovered }),
      });
      if (!response.ok) throw new Error();
      const { entries: next } = await response.json();
      if (!loggedIn()) return;
      save(targetKey,[...new Set([...stored(targetKey),...next.map(entry=>entry.id)])]);
      discovered = true;
      const changed = error || JSON.stringify(entries)!==JSON.stringify(next);
      entries = next;
      error = '';
      if (changed || active?.loading) redraw();
    } catch {
      error = '활동을 불러오지 못했어요.';
      hasSession = false;
      if (loggedIn()) redraw();
    } finally { pending = false; }
  }

  function redraw() {
    updateHeader();
    if (!active?.view.isConnected||!loggedIn()||location.hash!==active.route||active.editingName||active.choosingPhoto) return;
    active.loading = false;
    draw(active.view,active.route);
  }

  function panel(view, title, back) {
    view.replaceChildren();
    const page = node('section','','loop-account-page');
    page.append(link('← '+back[0],back[1],'loop-account-back'),node('h1',title));
    view.append(page);
    return page;
  }

  function resultMessage(page, empty, count) {
    if (active.loading) {
      page.append(node('p','활동을 불러오는 중이에요.','loop-account-empty'));
    } else if (error) {
      const box = node('div','','loop-account-empty');
      box.append(node('p',error),button('다시 불러오기',()=>refresh(true)));
      page.append(box);
    } else if (!count) page.append(node('p',empty,'loop-account-empty'));
  }

  function drawNotifications(view) {
    const page = panel(view,'알림',['홈','#']);
    const items = notifications();
    const count = unread(items);
    const overview = node('div','','loop-notification-overview');
    const summary = node('div','','loop-notification-summary');
    summary.append(node('span','안 읽은 알림'),node('strong',count+'개'));
    const allRead = button('모두 읽음',()=>{
      for (const item of items) read.add(item.id);
      saveRead();redraw();
    },'loop-account-primary');
    allRead.disabled = !count;
    overview.append(icon('bell'),summary,allRead);
    page.append(overview);
    const filters = node('div','','loop-account-filters');
    filters.setAttribute('aria-label','알림 유형');
    for (const [id,label] of categories) {
      const total = id==='all'?count:unread(items.filter(item=>item.kind===id));
      filters.append(button(label+(total?' '+total:''),()=>{ notificationFilter=id;redraw(); },'',notificationFilter===id));
    }
    page.append(filters);
    const visible = items.filter(item=>notificationFilter==='all'||item.kind===notificationFilter);
    resultMessage(page,'표시할 알림이 없어요.',visible.length);
    let groupLabel, list;
    for (const item of visible) {
      const group = dateGroup.format(item.createdAt);
      if (group!==groupLabel) {
        groupLabel = group;
        list = node('ul','','loop-account-list');
        page.append(node('h2',group,'loop-notification-date'),list);
      }
      const row = link('',item.href,'loop-account-row loop-notification-row');
      row.addEventListener('click',()=>{read.add(item.id);saveRead();updateHeader();});
      const copy = node('div','','loop-account-row-copy');
      copy.append(node('strong',item.message),node('span',item.body||item.title,'loop-account-preview'),timestamp(item.createdAt));
      row.append(icon(item.kind==='like'?'like':'comment'),copy);
      if (!read.has(item.id)) {
        const dot = node('span','','loop-unread-dot');
        dot.setAttribute('aria-label','읽지 않음');
        row.append(dot);
      }
      const li = node('li');
      li.append(row);
      list.append(li);
    }
  }

  function drawProfile(view) {
    const page = panel(view,'마이페이지',['홈','#']);
    const local = getLocal();
    const lists = {
      posts:ordered(local.posts),
      comments:ordered([...local.comments,...entries.flatMap(entry=>entry.comments.map(item=>({...item,title:entry.title,href:entry.href})))]),
      likes:ordered([...local.likes,...entries.flatMap(entry=>entry.likes.map(item=>({...item,title:entry.title,href:entry.href})))]),
    };
    page.append(profileCard());
    const filters = node('div','','loop-account-filters');
    filters.setAttribute('aria-label','내 활동');
    for (const [id,title] of [['posts','작성 글'],['comments','댓글·답글'],['likes','공감']]) {
      filters.append(button(title+' '+lists[id].length,()=>{activityFilter=id;redraw();},'',activityFilter===id));
    }
    page.append(filters);
    const items = lists[activityFilter];
    resultMessage(page,{posts:'아직 작성한 글이 없어요.',comments:'아직 작성한 댓글이나 답글이 없어요.',likes:'아직 공감한 글이나 댓글이 없어요.'}[activityFilter],items.length);
    if (!items.length) return;
    const list = node('ul','','loop-account-list');
    for (const item of items) {
      const row = link('',item.href,'loop-account-row');
      const copy = node('div','','loop-account-row-copy');
      copy.append(node('strong',item.title));
      if (item.body||item.message) copy.append(node('span',item.body||item.message,'loop-account-preview'));
      row.append(copy,timestamp(item.createdAt));
      const li = node('li');
      li.append(row);
      list.append(li);
    }
    page.append(list);
  }

  function profileCard() {
    const overview = node('div','','loop-profile-overview');
    const state = active;
    const photoControl = node('label','','loop-profile-avatar-control');
    const photoPreview = node('span','','loop-profile-avatar-preview');
    const picker = node('input');
    picker.type = 'file';
    picker.accept = 'image/jpeg,image/png,image/webp';
    picker.setAttribute('aria-label','프로필 사진 변경');
    const camera = node('span','','loop-profile-camera');
    camera.setAttribute('aria-hidden','true');
    photoControl.append(photoPreview,picker,camera);

    const content = node('div','','loop-profile-identity');
    const nameRow = node('div','','loop-profile-name-row');
    const name = node('strong','','loop-profile-name');
    const pencil = button('',()=>showNameEditor(true),'loop-profile-pencil');
    pencil.setAttribute('aria-label','닉네임 수정');
    pencil.title = '닉네임 수정';
    nameRow.append(name,pencil);

    const form = node('form','','loop-profile-inline-form');
    const field = node('input');
    field.type = 'text';
    field.autocomplete = 'nickname';
    field.required = true;
    field.minLength = 2;
    field.maxLength = 24;
    field.setAttribute('aria-label','새 닉네임');
    const save = node('button','저장','loop-profile-save');
    save.type = 'submit';
    form.append(field,save,button('취소',()=>showNameEditor(false),'loop-profile-cancel'));
    form.hidden = true;
    const meta = node('div','','loop-profile-meta');
    const reset = button('기본 사진으로',()=>savePhoto(''),'loop-profile-reset');
    meta.append(node('span','이 브라우저의 활동'),reset);
    const status = node('p','','loop-profile-status');
    status.setAttribute('role','status');
    content.append(nameRow,form,meta,status);
    const actions = node('div','','loop-profile-actions');
    actions.append(link('알림','#notifications','loop-account-link'),button('로그아웃',logout,'loop-account-link'));
    overview.append(photoControl,content,actions);

    function displayProfile() {
      const profile = getProfile();
      name.textContent = profile.nickname;
      photoPreview.replaceChildren(avatar(profile.photo));
      reset.hidden = !profile.photo;
      updateHeader();
    }

    function feedback(text,isError=false) {
      status.textContent = text;
      status.classList.toggle('error',isError);
    }

    function showNameEditor(editing) {
      state.editingName = editing;
      nameRow.hidden = editing;
      form.hidden = !editing;
      feedback('');
      if (editing) {
        field.value = getProfile().nickname;
        field.focus();
        field.select();
      } else pencil.focus();
    }

    form.addEventListener('submit',async event=>{
      event.preventDefault();
      try {
        await saveProfile({...getProfile(),nickname:field.value});
        displayProfile();
        showNameEditor(false);
        feedback('닉네임을 저장했어요.');
      } catch(error) { feedback(error.message,true); }
    });
    form.addEventListener('keydown',event=>{
      if (event.key==='Escape') {
        event.preventDefault();
        showNameEditor(false);
      }
    });

    async function savePhoto(photo) {
      if (!overview.isConnected||!loggedIn()) return;
      try {
        await saveProfile({...getProfile(),photo});
        displayProfile();
        feedback(photo?'프로필 사진을 저장했어요.':'기본 사진으로 바꿨어요.');
      } catch(error) { feedback(error.message,true); }
    }

    picker.addEventListener('click',()=>{ state.choosingPhoto=true; });
    picker.addEventListener('cancel',()=>{ state.choosingPhoto=false; });
    picker.addEventListener('change',async ()=>{
      const file = picker.files[0];
      if (!file) { state.choosingPhoto=false;return; }
      picker.disabled = true;
      reset.disabled = true;
      photoControl.setAttribute('aria-busy','true');
      feedback('사진을 불러오는 중이에요.');
      try { savePhoto(await preparePhoto(file)); }
      catch(error) { if (overview.isConnected) feedback(error.message,true); }
      finally {
        picker.value = '';
        picker.disabled = false;
        reset.disabled = false;
        state.choosingPhoto = false;
        photoControl.removeAttribute('aria-busy');
      }
    });
    displayProfile();
    return overview;
  }

  function draw(view, route) {
    if (route==='#notifications') drawNotifications(view);
    else drawProfile(view);
  }

  window.addEventListener('loop:activity',()=>refresh(true));
  window.addEventListener('storage',event=>{
    if (event.key===readKey) {read=new Set(stored(readKey));redraw();}
    if (event.key===targetKey) refresh(true);
  });
  document.addEventListener('visibilitychange',()=>{if(!document.hidden)refresh();});
  setInterval(()=>{if(!document.hidden)refresh();},45000);
  return {
    sync() { updateHeader();refresh(); },
    open(view,route) {
      active={view,route,loading:online()&&!discovered&&!error};
      draw(view,route);
      refresh();
    },
  };
}
