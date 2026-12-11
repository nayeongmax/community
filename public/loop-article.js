import { mountPostViews } from '/loop-view-simulation.mjs';
import { mountPostBanner } from '/loop-operator-ui.mjs';
import { rememberActivity } from '/loop-account-ui.mjs';

export async function postAuthorToken(actor,id) {
  const bytes=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(actor+'|'+id));
  return Array.from(new Uint8Array(bytes),byte=>byte.toString(16).padStart(2,'0')).join('');
}

const hiddenKey='ubervia-hidden-posts-v1';
function hiddenPosts(){
  try{return new Set(JSON.parse(localStorage.getItem(hiddenKey)||'[]'));}catch{return new Set();}
}
export function isPostHidden(id){return hiddenPosts().has(id);}

function reportPost(article,id,feedback) {
  const dialog=document.createElement('dialog');
  dialog.className='post-report-dialog';
  dialog.setAttribute('aria-label','게시글 신고');
  dialog.innerHTML='<form><h2>게시글 신고</h2><label>신고 사유<select required><option value="">사유를 선택해 주세요</option><option>광고·도배</option><option>욕설·괴롭힘</option><option>개인정보 노출</option><option>부적절한 콘텐츠</option><option>기타</option></select></label><p role="status"></p><div class="post-report-buttons"><button type="button">취소</button><button type="submit">신고 접수</button></div></form>';
  const form=dialog.querySelector('form'), submit=form.querySelector('[type=submit]');
  form.querySelector('[type=button]').onclick=()=>dialog.close();
  dialog.addEventListener('close',()=>dialog.remove(),{once:true});
  form.onsubmit=async event=>{
    event.preventDefault();submit.disabled=true;
    try{
      const response=await fetch('/api/loop-post-reports',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({postId:id,reason:form.querySelector('select').value})});
      const data=await response.json();
      if(!response.ok)throw new Error(data.message||'신고를 접수하지 못했습니다.');
      feedback.textContent=data.duplicate?'이미 신고한 게시글입니다.':'신고가 접수됐습니다.';
      dialog.close();
    }catch(error){form.querySelector('[role=status]').textContent=error.message||'신고를 접수하지 못했습니다.';}
    finally{submit.disabled=false;}
  };
  article.append(dialog);dialog.showModal();
}

export function mountPostActions(menu,id,hideId=id) {
  const ownerActions=[...menu.querySelectorAll('[data-author-action][hidden]')];
  if(ownerActions.length&&id){
    (async()=>{
      let actor;
      try{actor=localStorage.getItem('loop-preview-actor-v1');}catch{}
      const headers=actor?{'X-Loop-Edit-Token':await postAuthorToken(actor,id)}:{};
      const response=await fetch('/api/public-posts/'+encodeURIComponent(id)+'/manage',{headers});
      if(response.ok&&(await response.json()).canManage)for(const action of ownerActions)action.hidden=false;
    })().catch(()=>{});
  }
  const article=menu.closest('.loop-detail'), summary=menu.querySelector('summary');
  const feedback=article.querySelector('.loop-feedback');
  const copy=menu.querySelector('[data-copy-url]');
  const report=menu.querySelector('[data-report-post]');
  const hide=menu.querySelector('[data-hide-post]');
  const notice=document.createElement('div');
  notice.className='post-hidden-notice';
  const text=document.createElement('p');text.textContent='이 게시글을 숨겼습니다.';
  const undo=document.createElement('button');undo.type='button';undo.textContent='숨기기 해제';
  notice.append(text,undo);menu.after(notice);
  function drawHidden(hidden){
    article.classList.toggle('is-post-hidden',hidden);
    hide.textContent=hidden?'숨기기 해제':'숨기기';
    notice.hidden=!hidden;
  }
  function toggleHidden(){
    const hidden=hiddenPosts();
    const next=!hidden.has(hideId);
    if(next)hidden.add(hideId);else hidden.delete(hideId);
    try{localStorage.setItem(hiddenKey,JSON.stringify([...hidden]));}
    catch{feedback.textContent='이 브라우저에 숨기기 설정을 저장할 수 없습니다.';return;}
    drawHidden(next);menu.open=false;summary.focus();
  }
  drawHidden(isPostHidden(hideId));
  hide.onclick=toggleHidden;
  undo.onclick=toggleHidden;
  copy.onclick=async()=>{
    menu.open=false;summary.focus();
    try{
      await navigator.clipboard.writeText(copy.dataset.copyUrl);
      feedback.textContent='게시글 URL을 복사했습니다.';
    }catch{
      const field=document.createElement('input');
      field.value=copy.dataset.copyUrl;field.readOnly=true;field.setAttribute('aria-label','게시글 URL');
      feedback.replaceChildren(field);field.select();
    }
  };
  if(report)report.onclick=()=>{menu.open=false;reportPost(article,report.dataset.reportPost,feedback);};
  menu.addEventListener('keydown',event=>{
    if(event.key==='Escape'&&menu.open){event.preventDefault();menu.open=false;summary.focus();}
  });
  menu.addEventListener('focusout',event=>{if(!menu.contains(event.relatedTarget))menu.open=false;});
}

export function commentComposer(field, submit, label, placeholder) {
  const row = document.createElement('div');
  row.className = 'comment-composer';
  field.setAttribute('aria-label', label);
  field.placeholder = placeholder;
  submit.type = 'submit';
  submit.className = 'comment-send';
  submit.setAttribute('aria-label', submit.textContent);
  submit.title = submit.textContent + ' (Ctrl+Enter)';
  submit.innerHTML = '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M22 2 9.5 14.5M22 2l-7 20-5.5-7.5L2 9l20-7Z"/></svg>';
  field.addEventListener('keydown', event => {
    if (event.key !== 'Enter' || !(event.ctrlKey || event.metaKey) || event.isComposing) return;
    event.preventDefault();
    if (!submit.disabled && !event.repeat) field.form?.requestSubmit(submit);
  });
  row.append(field, submit);
  return row;
}

export function mountDiscussion(article, endpoint, initializeSession = false, viewPost) {
  const status = article.querySelector('.loop-feedback');
  const list = article.querySelector('[data-comment-list]');
  const sort = article.querySelector('[data-comment-sort]');
  const dateFormat = new Intl.DateTimeFormat('ko-KR', {
    dateStyle: 'medium', timeStyle: 'short', timeZone: 'Asia/Seoul',
  });
  let discussion;
  let setViews;
  let pending = false;
  let actions = Promise.resolve();

  function element(tag, text, className) {
    const item = document.createElement(tag);
    if (text) item.textContent = text;
    if (className) item.className = className;
    return item;
  }

  function button(text, action, className) {
    const item = element('button', text, className);
    item.type = 'button';
    item.addEventListener('click', action);
    return item;
  }

  async function request(action) {
    const response = await fetch(endpoint, action ? {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(action),
    } : undefined);
    if (!response.ok) {
      const error = await response.json().catch(() => ({}));
      throw new Error(error.message || '댓글과 반응을 불러오지 못했습니다.');
    }
    return response.json();
  }

  function drawCounts() {
    for (const item of article.querySelectorAll('[data-count]')) {
      if (viewPost && item.dataset.count === 'views') {
        if (setViews) setViews(discussion.views);
        else setViews = mountPostViews(item,viewPost.id,viewPost.startedAt,discussion.views);
      } else item.textContent = discussion[item.dataset.count];
    }
    for (const item of article.querySelectorAll('[data-vote]')) {
      if (item.dataset.vote === 'like') {
        const liked = discussion.liked ?? discussion.vote === 'like';
        item.classList.toggle('is-reacted', liked);
        item.firstElementChild.textContent = liked ? '♥' : '♡';
      } else item.setAttribute('aria-pressed', String(discussion.vote === 'dislike'));
    }
  }

  function change(action, after, repeatable = false, feedback = status) {
    if (!repeatable && pending) return;
    if (!repeatable) pending = true;
    actions = actions.then(async () => {
      try {
        await loaded;
        if (!discussion) return;
        feedback.textContent = '';
        discussion = await request(typeof action === 'function' ? action() : action);
        rememberActivity(endpoint);
        drawCounts();
        after?.();
      } catch (error) {
        feedback.textContent = error.message || '잠시 후 다시 시도해 주세요.';
      } finally {
        if (!repeatable) pending = false;
      }
    });
  }

  function passwordField(existing) {
    const label = element('label', '댓글 비밀번호');
    const input = element('input');
    input.type = 'password';
    input.autocomplete = existing ? 'current-password' : 'new-password';
    input.required = true;
    input.minLength = 4;
    input.maxLength = 128;
    label.append(input);
    return { label, input };
  }

  function commentForm(options = {}) {
    const { parent, editing } = options;
    const form = element('form', '', 'comment-form');
    const author = element('input');
    const authorLabel = element('label', '닉네임');
    author.maxLength = 24;
    author.required = true;
    authorLabel.append(author);
    author.oninput=()=>author.setCustomValidity('');
    const password = (editing ? editing.passwordProtected : !discussion.memberComment) ? passwordField(Boolean(editing)) : null;
    if (password) {
      const credentials = element('div', '', 'comment-credentials');
      if (!editing) credentials.append(authorLabel);
      credentials.append(password.label);
      form.append(credentials);
    }
    const feedback = element('p', '', 'loop-feedback');
    feedback.setAttribute('role', 'status');
    const label = editing ? '댓글 수정' : parent ? '답글 쓰기' : '댓글 쓰기';
    const field = element('textarea');
    field.rows = 2;
    field.maxLength = 800;
    field.required = true;
    field.value = editing?.body || '';
    const submit = element('button', editing ? '수정 저장' : parent ? '답글 등록' : '댓글 등록');
    form.append(commentComposer(field, submit, label, parent ? '답글을 남겨주세요.' : '댓글을 남겨주세요.'));
    if (parent || editing) form.append(button('취소', () => form.remove(), 'comment-action'));
    form.append(feedback);
    form.addEventListener('submit', event => {
      event.preventDefault();
      if (!field.value.trim()) {
        field.focus();
        return;
      }
      if(!editing&&password&&!author.value.trim()){author.setCustomValidity('닉네임을 입력해 주세요.');author.reportValidity();return;}
      const action = editing
        ? { type: 'edit', id: editing.id, body: field.value, password: password?.input.value }
        : { type: 'comment', parent, author: author.value, body: field.value, password: password?.input.value };
      change(action, () => {
        field.value = '';
        if (password) password.input.value = '';
        drawComments();
      }, false, feedback);
    });
    return { form, field };
  }

  function commentCard(comment) {
    const card = element('article', '', comment.parent ? 'comment reply' : 'comment');
    if (comment.deleted) {
      card.append(element('p', '삭제된 댓글입니다.', 'published'));
      return card;
    }
    const head = element('div', '', 'comment-head');
    const avatar = element('span', Array.from(comment.author)[0], 'avatar');
    avatar.setAttribute('aria-hidden', 'true');
    const meta = element('p', '', 'desc');
    const date = new Date(comment.createdAt);
    const time = element('time', dateFormat.format(date));
    time.dateTime = date.toISOString();
    meta.append(element('strong', comment.author), time);
    function drawHeart(current) {
      heart.textContent = (current.hearted ? '♥ ' : '♡ ')+current.hearts;
      heart.classList.toggle('is-reacted', current.hearted);
      heart.setAttribute('aria-label', '댓글 공감 '+current.hearts);
    }
    const heart = button('', () => {
      change({ type: 'heart', id: comment.id, active: true }, () => {
        drawHeart(discussion.comments.find(item => item.id === comment.id));
        if (sort.value === 'popular') drawComments();
      }, true);
    }, 'comment-heart');
    drawHeart(comment);
    const quickActions = element('div', '', 'comment-quick-actions');
    quickActions.append(heart);
    if (!comment.parent) quickActions.append(button('답글', () => openEditor({ parent: comment.id }), 'comment-reply-action'));
    head.append(avatar, meta, quickActions);
    card.append(head, element('p', comment.body, 'published'));
    const actions = element('div', '', 'comment-actions');
    if (comment.own || comment.passwordProtected) {
      actions.append(
        button('수정', () => openEditor({ editing: comment }), 'comment-action'),
        button('삭제', () => {
          if (!comment.passwordProtected) {
            if (confirm('이 댓글을 삭제할까요?')) change({ type: 'delete', id: comment.id }, drawComments);
            return;
          }
          card.querySelector(':scope > form')?.remove();
          const form = element('form', '', 'comment-form');
          const {label,input} = passwordField(true);
          const submit = element('button', '삭제 확인', 'primary');
          const feedback = element('p', '', 'loop-feedback');
          feedback.setAttribute('role', 'status');
          form.append(label, submit, button('취소', () => form.remove(), 'comment-action'), feedback);
          form.onsubmit = event => {
            event.preventDefault();
            change({ type: 'delete', id: comment.id, password: input.value }, drawComments, false, feedback);
          };
          card.append(form);
          input.focus();
        }, 'comment-action danger'),
      );
    }
    if (actions.childElementCount) card.append(actions);
    function openEditor(options) {
      card.querySelector(':scope > form')?.remove();
      const editor = commentForm(options);
      card.insertBefore(editor.form, card.querySelector(':scope > .comment-replies'));
      editor.field.focus();
    }
    return card;
  }

  function drawComments() {
    list.replaceChildren();
    const roots = [];
    const replies = new Map();
    for (const comment of discussion.comments) {
      if (!comment.parent) roots.push(comment);
      else {
        if (!replies.has(comment.parent)) replies.set(comment.parent, []);
        if (!comment.deleted) replies.get(comment.parent).push(comment);
      }
    }
    if (sort.value === 'newest') roots.sort((a, b) => (b.createdAt || 0)-(a.createdAt || 0));
    if (sort.value === 'popular') roots.sort((a, b) => (b.hearts || 0)-(a.hearts || 0));
    for (const root of roots) {
      const children = replies.get(root.id) || [];
      if (root.deleted && !children.length) continue;
      const thread = commentCard(root);
      if (children.length) {
        const branch = element('div', '', 'comment-replies');
        branch.setAttribute('role', 'group');
        branch.setAttribute('aria-label', '답글');
        branch.append(...children.map(commentCard));
        thread.append(branch);
      }
      list.append(thread);
    }
    if (!list.childElementCount) list.append(element('p', '아직 댓글이 없습니다.', 'comment-empty'));
  }

  sort.addEventListener('change', () => { if (discussion) drawComments(); });
  for (const item of article.querySelectorAll('[data-vote]')) {
    item.addEventListener('click', () => {
      const vote = item.dataset.vote;
      change(() => ({ type: 'vote', vote: vote === 'dislike' && discussion.vote === 'dislike' ? null : vote }), undefined, true);
    });
  }
  async function load() {
    const viewKey = 'loop-view:'+endpoint;
    if (initializeSession) discussion = await request();
    let countView = true;
    try { countView = !sessionStorage.getItem(viewKey); } catch {}
    if (countView) {
      try {
        discussion = await request({ type: 'view' });
        try { sessionStorage.setItem(viewKey, '1'); } catch {}
      } catch {
        discussion = await request();
      }
    } else if (!discussion) discussion = await request();
    drawCounts();
    drawComments();
    article.querySelector('[data-comment-form]').append(commentForm().form);
  }

  article.querySelector('[data-jump-comments]')?.addEventListener('click', () => {
    const heading = article.querySelector('.loop-comments-heading h2');
    heading.tabIndex = -1;
    heading.focus({ preventScroll: true });
    heading.closest('.loop-comments').scrollIntoView({ block: 'start' });
  });
  const loaded = load().catch(error => { status.textContent = error.message; });
}

const publicArticle = document.querySelector('[data-post-id]');
if (publicArticle?.querySelector('[data-post-actions]')) mountPostActions(publicArticle.querySelector('[data-post-actions]'),publicArticle.dataset.postId);
if (publicArticle) mountPostBanner(publicArticle.querySelector('[data-loop-post-banner]'));
if (publicArticle) mountDiscussion(publicArticle, '/api/public-posts/'+encodeURIComponent(publicArticle.dataset.postId)+'/discussion',false,{id:publicArticle.dataset.postId,startedAt:Number(publicArticle.dataset.viewSince)});
