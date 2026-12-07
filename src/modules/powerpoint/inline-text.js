import { appendRichText,readRichText } from './rich-text.js';

const textLimit=5000;
const formatControl='[data-ppt-format]';

export function bindInlineText(stage,{getObject,onCommit,onDone,onInput}){
  let session=null,blurTimer;

  function rememberSelection(){
    if(!session)return;
    const selection=document.getSelection();
    if(selection?.rangeCount&&session.node.contains(selection.anchorNode)&&session.node.contains(selection.focusNode)){
      session.range=selection.getRangeAt(0).cloneRange();
    }
  }

  function restoreSelection(){
    if(!session)return false;
    session.node.focus({preventScroll:true});
    const selection=document.getSelection();
    if(!selection)return false;
    const range=session.range||document.createRange();
    if(!session.range){range.selectNodeContents(session.node);range.collapse(false);}
    selection.removeAllRanges();selection.addRange(range);
    return true;
  }

  function value(){
    return session?readRichText(session.node,session.object):null;
  }

  function changed(){
    if(!session)return;
    rememberSelection();
    onInput?.(session.index,value());
  }

  function insertPlainText(text){
    if(!session||!restoreSelection())return;
    const selection=document.getSelection();
    const existing=value().text.length,selected=selection.toString().length;
    const insertion=String(text).replace(/\r\n?/g,'\n').slice(0,Math.max(0,textLimit-existing+selected));
    if(!document.execCommand('insertText',false,insertion)){
      const range=selection.getRangeAt(0);
      range.deleteContents();
      const node=document.createTextNode(insertion);
      range.insertNode(node);range.setStartAfter(node);range.collapse(true);
      selection.removeAllRanges();selection.addRange(range);
    }
    changed();
  }

  function paste(event){
    if(!session)return;
    event.preventDefault();
    insertPlainText(event.clipboardData?.getData('text/plain')||'');
  }

  function drop(event){
    if(!session)return;
    event.preventDefault();
    insertPlainText(event.dataTransfer?.getData('text/plain')||'');
  }

  function beforeInput(event){
    if(!session||event.isComposing||!event.inputType?.startsWith('insert'))return;
    const length=value().text.length-(document.getSelection()?.toString().length||0);
    const extra=event.data?.length||1;
    if(length+extra>textLimit)event.preventDefault();
  }

  function keyDown(event){
    if(event.key==='Escape'||(event.key==='Enter'&&(event.ctrlKey||event.metaKey))){
      event.preventDefault();event.stopPropagation();commit();
      stage.focus({preventScroll:true});
    }
  }

  function blur(event){
    if(event.relatedTarget?.closest?.(formatControl))return;
    clearTimeout(blurTimer);
    blurTimer=setTimeout(()=>{
      if(session&&!session.node.contains(document.activeElement)&&!document.activeElement?.closest?.(formatControl))commit();
    },0);
  }

  function detach(current){
    clearTimeout(blurTimer);
    current.node.removeEventListener('input',changed);
    current.node.removeEventListener('beforeinput',beforeInput);
    current.node.removeEventListener('paste',paste);
    current.node.removeEventListener('drop',drop);
    current.node.removeEventListener('keydown',keyDown);
    current.node.removeEventListener('blur',blur);
    current.node.removeAttribute('contenteditable');
    current.node.removeAttribute('role');
    current.node.removeAttribute('aria-multiline');
    current.node.removeAttribute('aria-label');
    current.node.removeAttribute('tabindex');
    current.node.classList.remove('is-editing-text');
    current.wrapper.classList.remove('is-editing-text');
    stage.classList.remove('is-editing-text');
  }

  function commit(){
    if(!session)return false;
    const current=session,patch=value();
    session=null;detach(current);
    if(JSON.stringify(patch)!==current.initial)onCommit(current.index,patch);
    onDone?.(current.index);
    return true;
  }

  function cancel(){
    if(!session)return false;
    const current=session;
    session=null;detach(current);
    current.node.replaceChildren();
    appendRichText(current.node,current.original);
    const patch={text:current.original.text,runs:current.original.runs||[]};
    onInput?.(current.index,patch);
    onDone?.(current.index);
    return true;
  }

  function start(index,{selectAll=false}={}){
    if(session?.index===index){restoreSelection();return true;}
    commit();
    const object=getObject(index);
    const wrapper=stage.querySelector(`[data-object="${index}"]`);
    const node=wrapper?.querySelector('.slide-text-content');
    if(object?.type!=='text'||!node)return false;
    session={index,object,node,wrapper,original:structuredClone(object),range:null,
      initial:JSON.stringify(readRichText(node,object))};
    node.setAttribute('contenteditable','true');
    node.setAttribute('role','textbox');node.setAttribute('aria-multiline','true');
    node.setAttribute('aria-label','Текст на слайді');node.setAttribute('tabindex','0');
    node.classList.add('is-editing-text');wrapper.classList.add('is-editing-text');stage.classList.add('is-editing-text');
    node.spellcheck=true;
    node.addEventListener('input',changed);
    node.addEventListener('beforeinput',beforeInput);
    node.addEventListener('paste',paste);
    node.addEventListener('drop',drop);
    node.addEventListener('keydown',keyDown);
    node.addEventListener('blur',blur);
    node.focus({preventScroll:true});
    const range=document.createRange();range.selectNodeContents(node);
    if(!selectAll)range.collapse(false);
    const selection=document.getSelection();selection.removeAllRanges();selection.addRange(range);
    rememberSelection();
    return true;
  }

  function flush(){
    if(session)onInput?.(session.index,value());
  }

  function format(command,argument){
    if(!session||!restoreSelection())return false;
    document.execCommand('styleWithCSS',false,true);
    let applied;
    if(command==='fontSize'||command==='size'){
      const size=Math.max(10,Math.min(120,Number(argument)));
      if(!Number.isFinite(size))return false;
      document.execCommand('styleWithCSS',false,false);
      applied=document.execCommand('fontSize',false,'7');
      for(const font of session.node.querySelectorAll('font[size="7"]')){
        font.style.fontSize=size/9.6+'cqw';font.removeAttribute('size');
      }
    }else{
      const name={font:'fontName',color:'foreColor'}[command]||command;
      if(!['bold','italic','underline','fontName','foreColor','removeFormat'].includes(name))return false;
      applied=document.execCommand(name,false,argument??null);
    }
    rememberSelection();changed();
    return Boolean(applied);
  }

  document.addEventListener('selectionchange',rememberSelection);
  return {start,commit,cancel,flush,format,isEditing:()=>Boolean(session),activeIndex:()=>session?.index??-1,
    dispose(){commit();document.removeEventListener('selectionchange',rememberSelection);clearTimeout(blurTimer);}};
}
