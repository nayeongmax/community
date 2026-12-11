import { formattedText, normalizePostFormat, photoWidth, postAlignments, postFormatMarkup, postHighlights, postSizes } from './loop-post-format.mjs';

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
        if (current.runs.length || child.previousSibling) line(nextAlign);
        else current.align = nextAlign;
        visit(child, marks, nextAlign);
      } else visit(child, marks, nextAlign);
    }
  }
  visit(editor, {}, blocks[0].align);
  return normalizePostFormat(blocks);
}

export function mountPostEditor({ node, textarea, initial }) {
  const wrapper = node('div','','post-editor'), toolbar = node('div','','post-editor-tools');
  const editor = node('div','','post-editor-body');
  editor.contentEditable = 'true';
  editor.setAttribute('role','textbox');
  editor.setAttribute('aria-label','내용');
  editor.setAttribute('aria-multiline','true');
  editor.dataset.placeholder = textarea.placeholder;
  if (initial) editor.innerHTML = postFormatMarkup(initial, false);
  else editor.textContent = textarea.value;
  let priorSelection;
  function remember() {
    const selection = getSelection();
    if (selection?.rangeCount && editor.contains(selection.getRangeAt(0).commonAncestorContainer)) {
      priorSelection = selection.getRangeAt(0).cloneRange();
    }
  }
  function apply(command, value) {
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
    toolbar.append(control);
  }
  function select(label, entries, applyValue) {
    const control=node('select');
    control.setAttribute('aria-label',label);
    control.append(node('option',label));control.firstElementChild.value='';
    for (const [value,name] of entries) { const option=node('option',name);option.value=value;control.append(option); }
    control.onpointerdown=remember;
    control.onchange=()=>{if(control.value)applyValue(control.value);control.value='';};
    toolbar.append(control);
  }
  select('글자 크기',fontChoices.map((size,index)=>[index+1,size+'px']),value=>apply('fontSize',value));
  select('글자 배경색',postHighlights.map((color,index)=>[color,['노랑','분홍','하늘','초록'][index]]),value=>apply('hiliteColor',value));
  editor.addEventListener('pointerup',remember);
  editor.addEventListener('keyup',remember);
  editor.addEventListener('focusout',remember);
  editor.addEventListener('paste',event=>{
    event.preventDefault();
    document.execCommand('insertText',false,event.clipboardData?.getData('text/plain')||'');
  });
  editor.addEventListener('drop',event=>event.preventDefault());
  textarea.required=false;textarea.hidden=true;
  textarea.after(wrapper);wrapper.append(toolbar,editor);
  return {
    focus:()=>editor.focus(),
    read:()=>{
      const format=formatFromEditor(editor);
      if(!format)return null;
      const text=formattedText(format).trim();
      const styled=format.some(block=>block.align!=='left'||block.runs.some(run=>Object.keys(run).length>1));
      return {text,format:styled?format:null};
    },
  };
}

export function mountPostImageSizer({ node, inputs, initialSrc, initialWidth, remove, keepPhotoWithVideo }) {
  const panel=node('div','','post-image-size'), frame=node('div','','post-image-preview');
  const image=node('img'), handle=node('button','↘','post-image-resize'), range=node('input'), caption=node('output');
  image.alt='첨부 이미지 미리보기';image.draggable=false;
  handle.type='button';handle.setAttribute('aria-label','이미지 크기 조절');
  range.type='range';range.min='80';range.max='1200';range.step='1';range.setAttribute('aria-label','첨부 이미지 너비');
  frame.append(image,handle);
  panel.append(node('p','모서리를 드래그하거나 슬라이더로 이미지 크기를 조절하세요.','compose-hint'),frame,range,caption);
  let objectUrl, chosenWidth=photoWidth(initialWidth), drag;
  function draw(width) {
    frame.style.width=width+'px';
    range.value=width;
    caption.textContent=width+'px';
  }
  function resize(width) {
    chosenWidth=Math.max(80,Math.min(1200,Math.round(width)));
    draw(chosenWidth);
  }
  function refresh() {
    if(objectUrl) URL.revokeObjectURL(objectUrl);
    const files=inputs.filter(input=>!input.disabled).map(input=>input.files[0]).filter(Boolean);
    const file=files.find(item=>/^image\/(png|jpeg|webp)$/.test(item.type)||(!item.type&&/\.(png|jpe?g|webp)$/i.test(item.name)));
    panel.hidden=!file&&(!initialSrc||remove.checked||(!keepPhotoWithVideo&&files.length));
    if(panel.hidden){image.removeAttribute('src');return;}
    chosenWidth=file?undefined:photoWidth(initialWidth);
    image.src=file?(objectUrl=URL.createObjectURL(file)):initialSrc;
    draw(chosenWidth||Math.min(420,frame.parentElement.clientWidth||420));
  }
  image.onload=()=>{
    if(chosenWidth===undefined)draw(Math.max(80,Math.min(1200,image.naturalWidth,panel.clientWidth)));
    if(objectUrl){URL.revokeObjectURL(objectUrl);objectUrl=undefined;}
  };
  handle.onpointerdown=event=>{
    if(event.button!==0)return;
    event.preventDefault();
    drag={x:event.clientX,width:frame.getBoundingClientRect().width};
    handle.setPointerCapture(event.pointerId);
  };
  handle.onpointermove=event=>{if(drag)resize(Math.min(panel.clientWidth,drag.width+event.clientX-drag.x));};
  handle.onlostpointercapture=()=>{drag=undefined;};
  handle.onkeydown=event=>{
    if(!['ArrowLeft','ArrowRight'].includes(event.key))return;
    event.preventDefault();resize(Number(range.value)+(event.key==='ArrowRight'?10:-10));
  };
  range.oninput=()=>resize(Number(range.value));
  for(const input of inputs)input.addEventListener('change',refresh);
  remove.addEventListener('change',refresh);
  return { panel, refresh, read:()=>panel.hidden?undefined:chosenWidth };
}
