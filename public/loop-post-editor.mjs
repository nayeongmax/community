import { maxHashtags, readHashtags } from './loop-post-content.mjs';
import { formattedText, maxPostAttachments, normalizePostFormat, photoWidth, postAlignments, postFormatMarkup, postHighlights, postSizes } from './loop-post-format.mjs';

const fontChoices = [12, 14, 16, 18, 24, 28, 32];
const sizeNames = ['x-small', 'small', 'medium', 'large', 'x-large', 'xx-large', 'xxx-large'];

function formatFromEditor(editor) {
  const blocks = [{ align: postAlignments.includes(editor.style.textAlign)?editor.style.textAlign:'left', runs: [] }];
  let current = blocks[0];
  const line = align => { current = { align, runs: [] }; blocks.push(current); };
  function visit(parent, inherited, align) {
    for (const child of parent.childNodes) {
      if (child.nodeType === Node.TEXT_NODE) {
        if (child.data) current.runs.push({ ...inherited, text: child.data.replaceAll('\u00a0',' ') });
        continue;
      }
      if (!(child instanceof HTMLElement)) continue;
      if (child.dataset.postMedia) {
        if (!current.runs.length && blocks.at(-1) === current) blocks.pop();
        blocks.push({media:child.dataset.postMedia,align:child.dataset.mediaAlign});
        line(align);
        continue;
      }
      const tag = child.tagName;
      if (tag === 'BR') {
        if (parent.childNodes.length > 1 || parent === editor) line(align);
        continue;
      }
      const style = child.style, marks = { ...inherited };
      const background = style.backgroundColor.match(/^rgb\((\d+), (\d+), (\d+)\)$/);
      if (background) marks.background = '#'+background.slice(1).map(channel=>Number(channel).toString(16).padStart(2,'0')).join('');
      if (['B','STRONG'].includes(tag) || style.fontWeight === 'bold' || Number(style.fontWeight) >= 600) marks.bold = true;
      if (['I','EM'].includes(tag) || style.fontStyle === 'italic') marks.italic = true;
      if (tag === 'U' || style.textDecorationLine.includes('underline') || style.textDecoration.includes('underline')) marks.underline = true;
      const size = style.fontSize.endsWith('px') ? parseFloat(style.fontSize)
        : fontChoices[sizeNames.indexOf(style.fontSize)] || fontChoices[Number(child.getAttribute('size'))-1];
      if (postSizes.includes(size)) marks.size = size;
      const nextAlign = postAlignments.includes(style.textAlign || child.getAttribute('align'))
        ? (style.textAlign || child.getAttribute('align')) : align;
      if (['DIV','P'].includes(tag)) {
        if (current.runs.length || (child.previousSibling && !child.previousSibling.dataset?.postMedia)) line(nextAlign);
        else current.align = nextAlign;
        visit(child, marks, nextAlign);
      } else visit(child, marks, nextAlign);
    }
  }
  visit(editor, {}, blocks[0].align);
  return normalizePostFormat(blocks);
}

export function mountPostEditor({ node, textarea, initial, assets, onError, trade }) {
  const wrapper = node('div','','post-editor'), toolbar = node('div','','post-editor-tools');
  const editor = node('div','','post-editor-body');
  editor.contentEditable = 'true';
  editor.setAttribute('role','textbox');
  editor.setAttribute('aria-label','내용');
  editor.setAttribute('aria-multiline','true');
  editor.dataset.placeholder = textarea.placeholder;
  const media = new Map(), alignmentButtons = new Map();
  const dropLine=node('div','','post-media-drop-line');
  dropLine.hidden=true;dropLine.setAttribute('aria-hidden','true');
  const mediaNames = {photo:'사진',video:'동영상'};
  function paragraph(text='') {
    const line=node('div',text);
    if(!text)line.append(node('br'));
    return line;
  }
  if (initial) editor.innerHTML = postFormatMarkup(initial, false, (id,align)=>'<div data-post-media="'+id+'" data-media-align="'+align+'"></div>');
  else if(textarea.value)editor.append(...textarea.value.split('\n').map(paragraph));
  let selectedMedia, drag, scrollFrame;
  const alignmentCommands={justifyLeft:'left',justifyCenter:'center',justifyRight:'right'};

  function selectMedia(block) {
    if(selectedMedia!==block){
      selectedMedia?.classList.remove('is-selected');
      selectedMedia=block;
      selectedMedia?.classList.add('is-selected');
    }
    for(const [align,button] of alignmentButtons){
      if(block)button.setAttribute('aria-pressed',String(block.dataset.mediaAlign===align));
      else button.removeAttribute('aria-pressed');
    }
  }

  function positionBlock(block,x,y) {
    const area=editor.getBoundingClientRect();
    if(x<area.left||x>area.right||y<area.top||y>area.bottom)return null;
    const source=block.getBoundingClientRect();
    if(y>=source.top&&y<=source.bottom)return null;
    for(const target of editor.childNodes){
      if(target===block)continue;
      let rect;
      if(target.nodeType===Node.TEXT_NODE){
        const range=document.createRange();range.selectNode(target);rect=range.getBoundingClientRect();
      }else rect=target.getBoundingClientRect();
      if(y<(rect.top+rect.bottom)/2)return {target,before:true,y:rect.top};
    }
    return {target:null,before:false,y:editor.lastElementChild?.getBoundingClientRect().bottom||area.top};
  }

  function updateDrop(){
    drag.position=positionBlock(drag.block,drag.x,drag.y);
    dropLine.hidden=!drag.position;
    if(drag.position)dropLine.style.top=drag.position.y-wrapper.getBoundingClientRect().top+'px';
  }

  function scrollNearEdge(){
    if(!drag?.moving)return;
    const margin=56;
    const direction=drag.y<margin?-1:drag.y>innerHeight-margin?1:0;
    if(direction){
      window.scrollBy(0,direction*14);
      updateDrop();
    }
    scrollFrame=requestAnimationFrame(scrollNearEdge);
  }

  function beginDrag(event,block) {
    if(event.button!==0||!event.isPrimary)return;
    event.preventDefault();
    selectMedia(block);
    block.focus({preventScroll:true});
    drag={block,id:event.pointerId,startX:event.clientX,startY:event.clientY};
    event.currentTarget.setPointerCapture(event.pointerId);
  }

  function moveDrag(event){
    if(drag?.id!==event.pointerId)return;
    if(!drag.moving){
      if(Math.hypot(event.clientX-drag.startX,event.clientY-drag.startY)<5)return;
      drag.moving=true;
      drag.block.classList.add('is-moving');
      scrollFrame=requestAnimationFrame(scrollNearEdge);
    }
    drag.x=event.clientX;drag.y=event.clientY;
    updateDrop();
  }

  function endDrag(event,commit){
    if(drag?.id!==event.pointerId)return;
    const {block,moving}=drag;
    const position=commit&&moving?positionBlock(block,event.clientX,event.clientY):null;
    if(position?.target)position.target.before(block);
    else if(position)editor.append(block);
    drag=null;cancelAnimationFrame(scrollFrame);dropLine.hidden=true;
    block.classList.remove('is-moving');
    if(moving&&position)block.focus({preventScroll:true});
  }

  function insertAt(block, savedRange) {
    const range = savedRange?.cloneRange();
    const anchor = range?.startContainer;
    if (!anchor || !editor.contains(anchor) || block.contains(anchor)) {
      if(!block.isConnected) editor.append(block);
      return;
    }
    if (anchor === editor) {
      editor.insertBefore(block,editor.childNodes[range.startOffset]||null);
      return;
    }
    let line = anchor;
    while (line.parentNode !== editor) line=line.parentNode;
    if (line.dataset?.postMedia) { line.after(block); return; }
    if(line.nodeType===Node.TEXT_NODE) {
      const before=line.data.slice(0,range.startOffset), after=line.data.slice(range.startOffset);
      line.replaceWith(...(before?[paragraph(before)]:[]),block,...(after?[paragraph(after)]:[]));
      return;
    }
    const after = line.cloneNode(false);
    range.collapse(true);
    range.setEnd(line,line.childNodes.length);
    after.append(range.extractContents());
    if (after.textContent) line.after(block,after);
    else line.after(block);
    if (!line.textContent) line.remove();
  }

  function mediaBlock(kind, asset, placeholder) {
    const id=asset.id||crypto.randomUUID();
    const block=node('div','','post-editor-media');
    block.contentEditable='false';block.dataset.postMedia=id;
    block.dataset.mediaAlign=placeholder?.dataset.mediaAlign||'left';
    block.tabIndex=0;block.setAttribute('role','group');block.setAttribute('aria-label',mediaNames[kind]+' 첨부물');
    block.onfocus=()=>selectMedia(block);
    const frame=node('div','','post-editor-media-frame');
    const player=node(kind==='photo'?'img':'video');
    player.draggable=false;
    if(kind==='photo')player.alt='첨부 이미지';
    else {player.controls=true;player.playsInline=true;player.preload='metadata';}
    const src=asset.file?URL.createObjectURL(asset.file):asset.src;
    if(src)player.src=src;
    frame.append(player);
    block.append(frame);
    const surface=kind==='photo'?player:node('div','','post-video-drag-surface');
    if(kind==='video'){
      surface.setAttribute('aria-hidden','true');
      frame.append(surface);
      player.onfocus=()=>selectMedia(block);
    }
    surface.classList.add('post-media-drag-surface');
    surface.onpointerdown=event=>beginDrag(event,block);
    surface.onpointermove=moveDrag;
    surface.onpointerup=event=>endDrag(event,true);
    surface.onlostpointercapture=event=>endDrag(event,false);
    block.onkeydown=event=>{
      if(event.target!==block||!['ArrowUp','ArrowDown'].includes(event.key))return;
      event.preventDefault();
      if(event.key==='ArrowUp')block.previousSibling?.before(block);
      else block.nextSibling?.after(block);
      block.focus({preventScroll:true});
    };
    const actions=node('div','','post-editor-media-actions');
    const remove=node('button','×');remove.type='button';
    remove.title=mediaNames[kind]+' 삭제';remove.setAttribute('aria-label',remove.title);
    remove.onclick=()=>{
      if(asset.file)URL.revokeObjectURL(src);
      if(selectedMedia===block)selectMedia(null);
      media.delete(id);block.remove();editor.focus();remember();
    };
    actions.append(remove);frame.append(actions);
    if(kind==='photo'){
      const handle=node('button','↘','post-image-resize');
      handle.type='button';handle.setAttribute('aria-label','이미지 크기 조절');
      let drag;
      function resize(value) {
        asset.width=Math.max(80,Math.min(1200,Math.round(value)));
        frame.style.width=asset.width+'px';
        handle.title=asset.width+'px';
      }
      if(photoWidth(asset.width))resize(asset.width);
      handle.onpointerdown=event=>{
        if(event.button!==0)return;
        event.preventDefault();
        drag={x:event.clientX,width:frame.getBoundingClientRect().width};
        handle.setPointerCapture(event.pointerId);
      };
      handle.onpointermove=event=>{if(drag)resize(Math.min(editor.clientWidth,drag.width+event.clientX-drag.x));};
      handle.onlostpointercapture=()=>{drag=null;};
      handle.onkeydown=event=>{
        if(!['ArrowLeft','ArrowRight'].includes(event.key))return;
        event.preventDefault();resize(frame.getBoundingClientRect().width+(event.key==='ArrowRight'?10:-10));
      };
      frame.append(handle);
    }
    Object.assign(asset,{id,kind,url:src,block});
    media.set(id,asset);
    if(placeholder)placeholder.replaceWith(block);
    else {
      insertAt(block,priorSelection);
      if(!block.nextSibling)block.after(paragraph());
      const selection=getSelection();
      const after=document.createRange();
      const next=block.nextSibling;
      if(next.nodeType===Node.TEXT_NODE||!next.dataset?.postMedia)after.setStart(next,0);
      else after.setStartAfter(block);
      after.collapse(true);
      editor.focus();selection.removeAllRanges();selection.addRange(after);remember();
    }
  }

  function toolbarUpload(kind, accept) {
    const input=node('input'),button=node('button',kind==='photo'?'사진':'동영상');
    input.type='file';input.accept=accept;input.hidden=true;input.multiple=true;
    button.type='button';button.setAttribute('aria-label',mediaNames[kind]+' 첨부');
    button.onmousedown=event=>event.preventDefault();
    button.onclick=()=>{remember();input.click();};
    input.onchange=()=>{
      const files=[...input.files];
      input.value='';
      if(!files.length)return;
      const count=[...editor.querySelectorAll('[data-post-media]')].length;
      if(count+files.length>maxPostAttachments){onError('한 글에 사진과 동영상을 합쳐 최대 '+maxPostAttachments+'개까지 첨부할 수 있어요.');return;}
      const fallback={png:'image/png',jpg:'image/jpeg',jpeg:'image/jpeg',webp:'image/webp',mp4:'video/mp4',webm:'video/webm'};
      const selected=files.map(file=>({file,mime:file.type||fallback[file.name.split('.').pop().toLowerCase()]}));
      const limit=kind==='photo'?2*1024*1024:50_000_000;
      if(selected.some(({file,mime})=>!accept.split(',').includes(mime)||!file.size||file.size>limit)) {
        onError(kind==='photo'?'사진은 2MB 이내의 PNG·JPG·WebP를 첨부해 주세요.':'동영상은 50MB 이내의 MP4·WebM을 첨부해 주세요.');
        return;
      }
      onError('');
      for(const asset of selected)mediaBlock(kind,asset);
    };
    toolbar.append(button,input);
    return button;
  }

  let priorSelection;
  function remember() {
    const selection = getSelection();
    if (selection?.rangeCount && editor.contains(selection.getRangeAt(0).commonAncestorContainer)) {
      priorSelection = selection.getRangeAt(0).cloneRange();
    }
  }
  function apply(command, value) {
    const align=alignmentCommands[command];
    if(align&&selectedMedia?.isConnected){
      selectedMedia.dataset.mediaAlign=align;
      selectMedia(selectedMedia);
      return;
    }
    editor.focus();
    if (priorSelection && editor.contains(priorSelection.commonAncestorContainer)) {
      const selection = getSelection(); selection.removeAllRanges(); selection.addRange(priorSelection);
    }
    document.execCommand('styleWithCSS', false, true);
    document.execCommand(command, false, value);
    remember();
  }
  for (const [text,label,command] of [
    ['B','진하게','bold'], ['I','기울기','italic'], ['U','밑줄','underline'],
    ['왼쪽','왼쪽 정렬','justifyLeft'], ['가운데','가운데 정렬','justifyCenter'], ['오른쪽','오른쪽 정렬','justifyRight'],
  ]) {
    const control=node('button',text);control.type='button';control.title=label;control.setAttribute('aria-label',label);
    control.onmousedown=event=>event.preventDefault();
    control.onclick=()=>apply(command);
    if(alignmentCommands[command])alignmentButtons.set(alignmentCommands[command],control);
    toolbar.append(control);
  }
  function select(label, entries, applyValue) {
    const control=node('select','','post-editor-font-size');
    control.setAttribute('aria-label',label);
    control.append(node('option','크기'));control.firstElementChild.value='';
    for (const [value,name] of entries) { const option=node('option',name);option.value=value;control.append(option); }
    control.onpointerdown=remember;
    control.onchange=()=>{if(control.value)applyValue(control.value);control.value='';};
    toolbar.append(control);
  }
  select('글자 크기',fontChoices.map((size,index)=>[index+1,size+'px']),value=>apply('fontSize',value));
  const palette=node('div','','post-editor-palette');
  palette.setAttribute('role','group');palette.setAttribute('aria-label','글자 배경색');
  for(const [index,color] of [...postHighlights,'transparent'].entries()){
    const label=['노란색','분홍색','하늘색','초록색','배경색 지우기'][index];
    const chip=node('button','','post-editor-swatch'); chip.type='button';
    chip.title=label;chip.setAttribute('aria-label',label);chip.style.setProperty('--swatch',color);
    chip.onmousedown=event=>event.preventDefault();
    chip.onclick=()=>apply('hiliteColor',color);
    palette.append(chip);
  }
  toolbar.append(palette);
  toolbarUpload('photo','image/png,image/jpeg,image/webp');
  const videoButton=toolbarUpload('video','video/mp4,video/webm');
  videoButton.hidden=trade;
  const placeholders=[...editor.querySelectorAll('[data-post-media]')];
  for(const asset of assets||[]){
    const placeholder=placeholders.find(item=>item.dataset.postMedia===asset.id)||node('div');
    if(!placeholder.parentNode)editor.append(placeholder);
    mediaBlock(asset.kind,asset,placeholder);
  }
  for(const item of placeholders)if(item.parentNode)item.remove();
  editor.addEventListener('pointerdown',event=>{
    if(!event.target.closest('[data-post-media]'))selectMedia(null);
  });
  editor.addEventListener('focusin',event=>{
    if(event.target===editor)selectMedia(null);
  });
  editor.addEventListener('pointerup',remember);
  editor.addEventListener('keyup',remember);
  editor.addEventListener('focusout',remember);
  editor.addEventListener('paste',event=>{
    event.preventDefault();
    document.execCommand('insertText',false,event.clipboardData?.getData('text/plain')||'');
  });
  editor.addEventListener('dragover',event=>event.preventDefault());
  editor.addEventListener('drop',event=>event.preventDefault());
  textarea.required=false;textarea.hidden=true;
  textarea.after(wrapper);wrapper.append(toolbar,editor,dropLine);
  return {
    focus:()=>editor.focus(),
    setTrade:trade=>{videoButton.hidden=trade;},
    read:()=>{
      const format=formatFromEditor(editor);
      if(!format)return null;
      const text=formattedText(format).trim();
      const styled=format.some(block=>block.media||block.align!=='left'||block.runs.some(run=>Object.keys(run).length>1));
      return {text,format:styled?format:null,assets:format.filter(block=>block.media).map(block=>media.get(block.media)).filter(Boolean)};
    },
  };
}


export function mountPostTags({node, initial=[]}) {
  const section=node('section','','compose-tags'), label=node('label','해시태그'), input=node('input');
  const row=node('div','','compose-tags-input'), list=node('ul','','compose-tag-list'), error=node('p','','compose-tag-error');
  const add=node('button','+'), help=node('span','선택 · 최대 '+maxHashtags+'개');
  input.id='compose-tags-input';input.placeholder='예: 등원준비';input.maxLength=208;input.autocomplete='off';
  label.htmlFor=input.id;label.append(help);
  add.type='button';add.setAttribute('aria-label','해시태그 추가');
  error.setAttribute('role','status');list.setAttribute('aria-label','추가한 해시태그');
  let tags=[...readHashtags(initial).tags];
  function draw() {
    list.replaceChildren(...tags.map(tag=>{
      const item=node('li','#'+tag), remove=node('button','×');
      remove.type='button';remove.setAttribute('aria-label',tag+' 태그 삭제');
      remove.onclick=()=>{tags=tags.filter(value=>value!==tag);draw();input.focus();};
      item.append(remove);return item;
    }));
    add.disabled=!input.value.trim();
  }
  function commit() {
    const parsed=readHashtags([...tags,input.value]);
    if(parsed.invalid||parsed.tooMany) {
      error.textContent='해시태그는 각각 24자 이내로 최대 '+maxHashtags+'개까지 추가할 수 있어요.';
      input.focus();return false;
    }
    tags=parsed.tags;input.value='';error.textContent='';draw();return true;
  }
  input.oninput=()=>{add.disabled=!input.value.trim();error.textContent='';};
  input.onkeydown=event=>{
    if(event.isComposing||!['Enter',',',' '].includes(event.key))return;
    event.preventDefault();commit();
  };
  add.onclick=()=>{commit();input.focus();};
  row.append(input,add);section.append(label,row,list,error);draw();
  return {section,read:()=>commit()?tags:null};
}
