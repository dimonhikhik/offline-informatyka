import { el,notify } from '../../components/ui.js';
import { icon } from './icons.js';

const indent='    ';
const keywords=new Set('and as assert async await break class continue def del elif else except finally for from global if import in is lambda nonlocal not or pass raise return try while with yield match case True False None'.split(' '));
const signatures=new Map(Object.entries({
  print:'значення, …, sep=" ", end="\\n"',input:'підказка',range:'[початок,] кінець[, крок]',len:'послідовність',
  int:'значення[, основа]',float:'значення',str:'об’єкт',bool:'значення',abs:'число',round:'число[, знаки]',
  min:'значення, …',max:'значення, …',sum:'числа[, початок]',sorted:'дані, key=None, reverse=False',
  list:'[дані]',dict:'[дані]',set:'[дані]',tuple:'[дані]',type:'об’єкт',zip:'послідовності',
  open:'назва, mode="r", encoding=None',enumerate:'дані[, початок]',map:'функція, дані',filter:'функція, дані',
  chr:'код',ord:'символ',any:'дані',all:'дані',reversed:'послідовність',pow:'число, степінь',
  isinstance:'об’єкт, тип',help:'об’єкт',bin:'число',hex:'число',oct:'число',dir:'[об’єкт]'
}));
const templates={
  if:['if умова:\n    pass','умова'],
  for:['for i in range(10):\n    print(i)','10'],
  while:['while умова:\n    pass','умова'],
  def:['def функція():\n    pass','функція']
};
const closes=new Map([['(',')'],['[',']'],['{','}'],['"', '"'],["'","'"]]);
const literals=/#.*|"""[\s\S]*?(?:"""|$)|'''[\s\S]*?(?:'''|$)|"(?:\\.|[^"\\\n])*"?|'(?:\\.|[^'\\\n])*'?/g;
const tokens=new RegExp(literals.source+'|[\\p{L}_][\\p{L}\\p{M}\\p{N}_]*|(?:0[xob][a-f\\d_]+|\\d[\\d_]*(?:\\.\\d+)?(?:e[+-]?\\d+)?)|[(){}\\[\\]]','giu');
const lineStart=(text,i)=>i?text.lastIndexOf('\n',i-1)+1:0;
const lineEnd=(text,i)=>{const end=text.indexOf('\n',i);return end<0?text.length:end;};
const leading=line=>line.match(/^[ \t]*/)[0];
const lineCount=text=>text.split('\n').length;
const beforeCursor=(text,i)=>text.slice(lineStart(text,i),i);

// Work on entire touched lines. A trailing newline belongs to the preceding
// selected line, so the first character of the next line stays untouched.
export function blockEdit(text,start,end,mode){
  if(mode==='indent'&&start===end)return {text:text.slice(0,start)+indent+text.slice(end),start:start+4,end:end+4};
  const from=lineStart(text,start);
  const to=lineEnd(text,end>start?end-1:end);
  const lines=text.slice(from,to).split('\n');
  const uncomment=mode==='comment'&&lines.some(s=>s.trim())&&lines.every(s=>!s.trim()||/^\s*#/.test(s));
  let cursor=from,first=start,last=end;
  const body=lines.map(line=>{
    const initial=leading(line);
    let offset=0,remove=0,insert='';
    if(mode==='indent')insert=indent;
    if(mode==='outdent')remove=(line.match(/^(?:\t| {1,4})/)?.[0]??'').length;
    if(mode==='comment'&&(line.trim()||lines.length===1)){
      offset=initial.length;
      if(uncomment)remove=line[offset+1]===' '?2:1;
      else insert='# ';
    }
    const at=cursor+offset;
    const adjust=pos=>pos<at?0:insert.length-Math.min(pos-at,remove);
    if(start!==from||start===end)first+=adjust(start);
    last+=adjust(end);
    cursor+=line.length+1;
    return line.slice(0,offset)+insert+line.slice(offset+remove);
  }).join('\n');
  return {text:text.slice(0,from)+body+text.slice(to),start:first,end:last};
}

export function newlineEdit(text,start,end){
  const prefix=beforeCursor(text,start),base=leading(prefix);
  const code=prefix.replace(literals,x=>x[0]==='#'?'':'_').trimEnd();
  const open=code.at(-1);
  const deeper=open===':'||'([{'.includes(open);
  const extra=deeper&&closes.get(open)===text[end]&&open!==':'?'\n'+base:'';
  const insertion='\n'+base+(deeper?indent:'');
  return {text:text.slice(0,start)+insertion+extra+text.slice(end),start:start+insertion.length,end:start+insertion.length};
}

// One lexical pass for colouring, bracket pairing and names. String contents
// and comments never enter the bracket stack or the completion dictionary.
export function scanCode(text){
  const marks=[],pairs=new Map(),stack=[],names=new Set(),calls=new Map(signatures);
  for(const match of text.matchAll(tokens)){
    const value=match[0],at=match.index;
    let kind;
    if(value[0]==='#')kind='comment';
    else if(/^['"]/.test(value))kind='string';
    else if(/^\d/.test(value))kind='number';
    else if(keywords.has(value))kind='keyword';
    else if(signatures.has(value))kind='builtin';
    else if(closes.has(value))stack.push(at);
    else if(')]}'.includes(value)){
      const open=stack.at(-1);
      if(open!==undefined&&closes.get(text[open])===value){
        pairs.set(open,at);pairs.set(at,stack.pop());
      }
    }else names.add(value);
    if(kind)marks.push({at,end:at+value.length,kind});
  }
  for(const m of text.matchAll(/^\s*(?:async\s+)?def\s+([\p{L}_][\p{L}\p{M}\p{N}_]*)\s*\(([^()\n]*)\)/gmu)){
    calls.set(m[1],m[2]);
  }
  return {marks,pairs,names,calls};
}

export function shiftBreakpoints(old,next,points){
  if(!points.length)return [];
  const delta=lineCount(next)-lineCount(old);
  if(!delta)return points.slice();
  let i=0;
  while(i<old.length&&old[i]===next[i])i++;
  const first=lineCount(old.slice(0,i));
  const after=first+(lineStart(old,i)===i?0:1);
  return [...new Set(points.map(n=>n<after?n:n+delta).filter(n=>n>0&&n<=lineCount(next)))];
}

const action=(name,label,fn,inner)=>el('button',{type:'button',title:label,'aria-label':label,onClick:fn},inner??icon(name));
const div=(cls,...children)=>el('div',{className:cls},...children);
const snapshot=(text,start,end,breakpoints)=>({text,start,end,breakpoints:[...breakpoints]});

export function createCode({onChange,onBreakpoints,onCursor,onFocus}={}){
  const editor=el('textarea',{className:'python-source','aria-label':'Код програми',wrap:'off',spellcheck:'false',
    autocapitalize:'off',autocorrect:'off',autocomplete:'off',maxlength:160000});
  const ink=el('pre',{className:'python-highlight','aria-hidden':'true'});
  const gutter=el('div',{className:'pyc-gutter','aria-label':'Номери рядків'});
  const marker=div('pyc-marker'),popup=div('pyc-popup');
  marker.hidden=popup.hidden=true;
  const surface=div('pyc-surface',ink,editor);
  const board=div('pyc-board',marker,gutter,surface,popup);
  const strip=el('div',{className:'python-keys','aria-label':'Символи Python'});
  const widget=div('pyc-widget');
  const measure=el('span',{className:'pyc-measure','aria-hidden':'true'},'0123456789');
  const files=new Map();
  let filename='',python=true,breakpointsEnabled=false,undoStack=[],redoStack=[],points=[],previous='',before;
  let row=28,cell=10,pad=10,top=10,mark=0,kind='',starts=[0],scan=scanCode('');
  let edits=null,frame=0,focused=false,disposed=false,releaseTab=false;
  let choices=[],index=-1,prefix='',ended=-1,composing=false;
  const selected=()=>editor.selectionDirection==='backward'?editor.selectionStart:editor.selectionEnd;
  const capture=()=>snapshot(editor.value,editor.selectionStart,editor.selectionEnd,points);
  const getPosition=()=>({start:editor.selectionStart,end:editor.selectionEnd,top:editor.scrollTop,left:editor.scrollLeft});
  function lineAt(pos){
    let low=0,high=starts.length;
    while(low+1<high){
      const mid=(low+high)>>>1;
      if(starts[mid]>pos)high=mid;else low=mid;
    }
    return low+1;
  }
  function coords(pos){
    const line=lineAt(pos),src=editor.value.slice(starts[line-1],pos);
    let columns=0;
    for(const char of src)columns+=char==='\t'?4-columns%4:1;
    return {line,column:src.length+1,x:pad+columns*cell,y:top+(line-1)*row};
  }
  function reveal(pos){
    const {x,y}=coords(pos),w=editor.clientWidth,h=editor.clientHeight;
    if(!w||!h)return;
    if(y<editor.scrollTop)editor.scrollTop=Math.max(0,y-top);
    if(y+row>editor.scrollTop+h)editor.scrollTop=y+row+top-h;
    if(x<editor.scrollLeft+pad)editor.scrollLeft=Math.max(0,x-4*cell);
    if(x+cell>editor.scrollLeft+w)editor.scrollLeft=x+4*cell-w;
    sync();
  }
  function positionAt(line,column=1){
    const i=Math.max(1,Math.min(starts.length,Number(line)||1))-1;
    return Math.min(starts[i]+Math.max(0,(Number(column)||1)-1),(starts[i+1]??editor.value.length+1)-1);
  }
  function select(a,b=a){
    editor.setSelectionRange(a,b);
    reveal(b);
  }
  function jump(line,column=1){
    dismiss();
    editor.focus({preventScroll:true});
    select(positionAt(line,column));
    refresh();
  }
  function highlight(line,mode='step'){
    mark=Number(line)||0;kind=mode==='error'?'error':'step';
    marker.hidden=mark<1||mark>starts.length;
    marker.dataset.kind=kind;
    if(!marker.hidden){
      const y=top+(mark-1)*row;
      if(y<editor.scrollTop||y+row>editor.scrollTop+editor.clientHeight){
        editor.scrollTop=Math.max(0,y-(editor.clientHeight-row)/2);
      }
    }
    sync();
  }
  function setPoints(next){
    const ordered=[...new Set(next)].sort((a,b)=>a-b);
    if(ordered.join(',')===points.join(','))return;
    points=ordered;
    onBreakpoints?.([...points]);
  }
  function toggle(line){
    if(!breakpointsEnabled||!python||line<1||line>starts.length)return;
    setPoints(points.includes(line)?points.filter(n=>n!==line):[...points,line]);
    sync();
  }
  // Recycle only visible line numbers, even for long imported text files.
  function sync(){
    const y=editor.scrollTop;
    ink.style.transform='translate('+-editor.scrollLeft+'px,'+-y+'px)';
    marker.style.top=(top+(mark-1)*row-y)+'px';
    const canMark=python&&breakpointsEnabled;
    const first=Math.max(1,Math.floor((y-top)/row)+1);
    const count=Math.min(starts.length-first+1,Math.ceil(editor.clientHeight/row)+2);
    while(gutter.childElementCount>Math.max(0,count))gutter.lastElementChild.remove();
    for(let i=0;i<count;i++){
      const n=first+i;
      let key=gutter.children[i];
      if(!key){
        key=el('button',{type:'button',tabindex:'-1',className:'pyc-number'});
        gutter.append(key);
      }
      if(key.dataset.line!==String(n)||key.disabled===canMark){
        key.textContent=n;key.dataset.line=n;key.disabled=!canMark;
        key.title=canMark?'Точка зупинки · рядок '+n:'Рядок '+n;
        key.setAttribute('aria-label',key.title);
      }
      if(canMark)key.setAttribute('aria-pressed',String(points.includes(n)));
      else key.removeAttribute('aria-pressed');
      key.style.top=(top+(n-1)*row-y)+'px';
      key.dataset.mark=mark===n?kind:'';
    }
  }
  gutter.addEventListener('click',event=>{
    const key=event.target.closest('[data-line]');
    if(key)toggle(+key.dataset.line);
  });
  gutter.addEventListener('wheel',e=>{
    if(e.ctrlKey||e.metaKey)return;
    e.preventDefault();editor.scrollTop+=e.deltaY*(e.deltaMode===1?row:1);
  },{passive:false});
  function metrics(){
    if(disposed)return;
    const style=getComputedStyle(editor);
    row=Math.round(parseFloat(style.fontSize)*1.78)||28;
    widget.style.setProperty('--pyc-row',row+'px');
    cell=measure.getBoundingClientRect().width/10||10;
    top=parseFloat(style.paddingTop)||0;pad=parseFloat(style.paddingLeft)||0;
    sync();placePopup();
  }
  const observer=new ResizeObserver(metrics);
  observer.observe(measure);observer.observe(editor);
  editor.addEventListener('scroll',()=>{sync();placePopup();});
  function analyse(){
    const src=editor.value;
    starts=[0];
    for(let i=src.indexOf('\n');i>=0;i=src.indexOf('\n',i+1))starts.push(i+1);
    widget.style.setProperty('--pyc-digits',String(Math.max(2,String(starts.length).length)));
    scan=scanCode(python&&src.length<=45000?src:'');
    paint();sync();
  }
  let renderedPair='';
  function paint(){
    const src=editor.value,caret=selected();
    const brace=focused&&editor.selectionStart===editor.selectionEnd?
      scan.pairs.has(caret)?caret:scan.pairs.has(caret-1)?caret-1:-1:-1;
    renderedPair=''+brace;
    if(!python||src.length>45000){ink.textContent=src+'\n';return;}
    const marks=scan.marks.slice();
    if(brace>=0)for(const at of [brace,scan.pairs.get(brace)])marks.push({at,end:at+1,kind:'pair'});
    for(const m of src.matchAll(/^[ \t]+/gm)){
      if(m[0].includes('\t')||m[0].length>=4)marks.push({at:m.index,end:m.index+m[0].length,kind:'guide'});
    }
    marks.sort((a,b)=>a.at-b.at);
    const fragment=document.createDocumentFragment();
    let end=0;
    for(const m of marks){
      if(end>m.at)continue;
      if(end<m.at)fragment.append(src.slice(end,m.at));
      fragment.append(el('span',{className:'pyc-'+m.kind},src.slice(m.at,m.end)));
      end=m.end;
    }
    fragment.append(src.slice(end),'\n');ink.replaceChildren(fragment);
  }
  function refresh(){
    if(!focused||disposed)return;
    const pos=selected();
    const {line,column}=coords(pos);
    onCursor?.(line,column);
    if(ended!==pos&&choices.length)dismiss();
    const brace=editor.selectionStart===editor.selectionEnd?
      scan.pairs.has(pos)?pos:scan.pairs.has(pos-1)?pos-1:-1:-1;
    if(renderedPair!==String(brace))paint();
    if(!choices.length&&ended!==pos)hint(false);
  }
  const selectionChange=()=>{
    if(!focused||frame)return;
    frame=requestAnimationFrame(()=>{frame=0;refresh();});
  };
  document.addEventListener('selectionchange',selectionChange);
  editor.addEventListener('focus',()=>{
    focused=true;widget.classList.add('pyc-focused');onFocus?.(true);selectionChange();
  });
  editor.addEventListener('blur',()=>{
    focused=false;dismiss();widget.classList.remove('pyc-focused');onFocus?.(false);
    if(renderedPair!=='-1')paint();
  });

  function commit(prev,group=''){
    const value=editor.value;
    before=undefined;
    if(prev.text===value)return;
    const now=performance.now();
    const merge=group&&group===edits?.group&&now-edits.time<650&&prev.start===prev.end&&prev.start===edits.end;
    if(!merge){
      undoStack.push(prev);
      const limit=Math.min(120,Math.max(5,Math.floor(1500000/Math.max(value.length,1))));
      if(undoStack.length>limit)undoStack.splice(0,undoStack.length-limit);
    }
    edits={time:now,group,end:editor.selectionEnd};redoStack.length=0;
    previous=value;
    setPoints(shiftBreakpoints(prev.text,value,points));
    dismiss();highlight(0);analyse();onChange?.(value);
    if(!finder.hidden)countMatches();
    if(!composing&&focused)hint(group==='insertText');
    selectionChange();
  }
  function write(next,{focus=true,scroll=true}={}){
    if(editor.readOnly)return false;
    if(editor.maxLength>=0&&next.text.length>editor.maxLength){
      notify('Забагато символів для цього файла.');return false;
    }
    const prev=capture();
    if(focus)editor.focus({preventScroll:true});
    editor.value=next.text;editor.setSelectionRange(next.start,next.end);
    commit(prev);
    if(scroll)reveal(next.end);
    return true;
  }
  function travel(back){
    const from=back?undoStack:redoStack,to=back?redoStack:undoStack;
    if(editor.readOnly||!from.length)return;
    if(editor.maxLength>=0&&from.at(-1).text.length>editor.maxLength){
      notify('Недостатньо вільного місця у проєкті.');return;
    }
    to.push(capture());
    const entry=from.pop();
    edits=before=undefined;previous=entry.text;
    editor.focus({preventScroll:true});editor.value=previous;
    editor.setSelectionRange(entry.start,entry.end);
    dismiss();setPoints(entry.breakpoints);highlight(0);
    analyse();reveal(entry.end);onChange?.(previous);selectionChange();
    if(!finder.hidden)countMatches();
  }
  function replace(start,end,value,a=value.length,b=a){
    return write({text:editor.value.slice(0,start)+value+editor.value.slice(end),start:start+a,end:start+b});
  }
  function insert(value,offset){
    dismiss();
    return replace(editor.selectionStart,editor.selectionEnd,value,offset);
  }
  function pair(left){
    const a=editor.selectionStart,b=editor.selectionEnd;
    const content=editor.value.slice(a,b);
    return replace(a,b,left+content+closes.get(left),1,1+content.length);
  }
  function newline(){write(newlineEdit(editor.value,editor.selectionStart,editor.selectionEnd));}
  function command(name){
    if(['indent','outdent','comment'].includes(name)){
      write(blockEdit(editor.value,editor.selectionStart,editor.selectionEnd,name));return;
    }
    if(name==='breakpoint'){toggle(lineAt(selected()));return;}
    if(name==='complete'){editor.focus({preventScroll:true});hint(true,true);return;}
    if(name==='replace'){find(true);return;}
    if(name==='templates'){editor.focus({preventScroll:true});list(Object.keys(templates),'',true);return;}
    if(Object.hasOwn(templates,name)){
      const [snippet,field]=templates[name],at=editor.selectionStart,prefix=beforeCursor(editor.value,at);
      const base=leading(prefix);
      const offset=prefix.trim()?'\n'+base:'';
      const value=offset+snippet.replaceAll('\n','\n'+base);
      const i=value.indexOf(field);
      replace(at,editor.selectionEnd,value,i,i+field.length);
      more(false);
    }
  }

  function special(key){
    if(!python||editor.readOnly)return false;
    const a=editor.selectionStart,b=editor.selectionEnd,value=editor.value;
    const left=value[a-1],right=value[b];
    if(key==='Enter'){newline();return true;}
    if(key==='Backspace'&&a===b&&left&&right&&closes.get(left)===right){
      replace(a-1,b+1,'');return true;
    }
    if(key==='Backspace'&&a===b&&/^ +$/.test(beforeCursor(value,a))){
      const n=beforeCursor(value,a).length;
      replace(a-(n%4||4),b,'');return true;
    }
    if(a===b&&right===key&&')]}\'"'.includes(key)){select(a+1);return true;}
    if(!closes.has(key))return false;
    if(a===b){
      if(scan.marks.some(m=>['string','comment'].includes(m.kind)&&m.at<a&&a<m.end))return false;
      if(left==='\\'||right&&/[\p{L}\p{N}_]/u.test(right))return false;
      if(['"',"'"].includes(key)&&left&&/[\p{L}\p{N}_]/u.test(left)&&!/\b[frbu]{1,2}$/i.test(value.slice(0,a)))return false;
    }
    pair(key);return true;
  }
  editor.addEventListener('beforeinput',event=>{
    before=capture();
    if(!event.cancelable||event.isComposing||composing)return;
    const type=event.inputType;
    if(type==='historyUndo'||type==='historyRedo'){
      event.preventDefault();travel(type==='historyUndo');return;
    }
    const key=type==='insertLineBreak'||type==='insertParagraph'?'Enter':
      type==='deleteContentBackward'?'Backspace':type==='insertText'?event.data:null;
    if(key&&special(key))event.preventDefault();
  });
  editor.addEventListener('compositionstart',()=>{composing=true;dismiss();});
  editor.addEventListener('compositionend',()=>{composing=false;hint(true);});
  editor.addEventListener('input',event=>{
    const prev=before??snapshot(previous,Math.min(previous.length,editor.selectionStart),Math.min(previous.length,editor.selectionEnd),points);
    const group=['insertText','deleteContentBackward','deleteContentForward','insertCompositionText'].includes(event.inputType)?event.inputType:'';
    commit(prev,group);
  });

  let templateList=false;
  function dismiss(){
    popup.hidden=true;choices=[];index=-1;ended=selected();templateList=false;
    editor.removeAttribute('aria-activedescendant');
  }
  function placePopup(){
    if(popup.hidden)return;
    const {x,y}=coords(selected());
    const y0=y-editor.scrollTop;
    const up=y0>editor.clientHeight-y0-row;
    const space=Math.max(32,up?y0:editor.clientHeight-y0-row);
    popup.style.maxHeight=Math.min(185,space)+'px';
    popup.style.left=Math.max(0,Math.min(board.clientWidth-popup.offsetWidth,gutter.offsetWidth+x-editor.scrollLeft))+'px';
    popup.style.top=Math.max(0,Math.min(board.clientHeight-popup.offsetHeight,up?y0-popup.offsetHeight:y0+row))+'px';
  }
  function list(values,typed,templatesOnly=false){
    choices=values;prefix=typed;index=-1;ended=selected();templateList=templatesOnly;
    popup.replaceChildren(...values.map((word,n)=>{
      const hint=templatesOnly?'шаблон':scan.calls.has(word)?'функція':keywords.has(word)?'команда':'ім’я';
      return el('button',{type:'button',id:'pyc-suggest-'+n,'aria-label':word,'data-choice':n,
        onClick:()=>choose(n)},el('span',{},word),el('small',{},hint));
    }));
    popup.classList.remove('pyc-tip');
    popup.hidden=false;popup.scrollTop=0;placePopup();
  }
  function choose(i){
    const word=choices[i],at=selected(),start=at-prefix.length,isTemplate=templateList;
    dismiss();
    if(!word)return;
    if(isTemplate){command(word);return;}
    const fn=scan.calls.has(word)&&editor.value[at]!=='(';
    replace(start,at,fn?word+'()':word,word.length+(fn?1:0));
  }
  function hint(suggest,forced=false){
    if(!focused||!python||composing)return;
    const pos=selected(),value=editor.value;
    dismiss();
    if(!forced&&editor.selectionStart!==editor.selectionEnd)return;
    const line=beforeCursor(value,pos);
    const name=line.match(/[\p{L}_][\p{L}\p{M}\p{N}_]*$/u)?.[0]??'';
    const literal=scan.marks.find(m=>m.at<pos&&pos<=m.end&&['string','comment'].includes(m.kind));
    const inside=literal&&(literal.kind==='comment'||pos<literal.end||value[literal.at]!==value[pos-1]);
    if(suggest&&!inside&&(forced||name.length>=2)){
      const words=new Set([...scan.calls.keys(),...keywords,...scan.names]);
      const found=[...words].filter(v=>v!==name&&v.startsWith(name)).slice(0,8);
      if(found.length){list(found,name);return;}
    }
    const call=line.match(/([\p{L}_][\p{L}\p{M}\p{N}_]*)\s*\([^()]*$/u)?.[1];
    if(call&&scan.calls.has(call)&&!inside&&editor.clientHeight>76){
      popup.textContent=call+'('+scan.calls.get(call)+')';
      popup.classList.add('pyc-tip');popup.hidden=false;placePopup();
    }
  }
  popup.addEventListener('pointerdown',e=>e.preventDefault());
  editor.addEventListener('keydown',event=>{
    if(event.isComposing||composing)return;
    const cmd=event.ctrlKey||event.metaKey,key=event.key;
    const letter=/^Key[A-Z]$/.test(event.code)?event.code.slice(3):key.toUpperCase();
    const take=()=>{event.preventDefault();event.stopPropagation();};
    if(cmd&&!event.altKey){
      if(letter==='F'||letter==='H'){take();find(letter==='H');return;}
      if(letter==='Z'||letter==='Y'){take();travel(letter==='Z'&&!event.shiftKey);return;}
      if(key==='/'||event.code==='Slash'){take();command('comment');return;}
      if(key===' '||event.code==='Space'){take();command('complete');return;}
      return;
    }
    if(event.altKey||cmd)return;
    if(key==='Escape'){
      take();dismiss();releaseTab=true;more(false);
      if(!finder.hidden)closeFind();
      return;
    }
    if(key==='Tab'&&releaseTab){releaseTab=false;return;}
    releaseTab=false;
    if(key==='F9'&&breakpointsEnabled){take();command('breakpoint');return;}
    if(choices.length&&!event.shiftKey){
      if(key==='ArrowDown'||key==='ArrowUp'){
        take();
        const n=choices.length;
        index=(index<0?(key==='ArrowDown'?0:n-1):(index+(key==='ArrowDown'?1:-1)+n)%n);
        for(const [i,node] of [...popup.children].entries())node.classList.toggle('active',i===index);
        const item=popup.children[index];
        if(item.offsetTop<popup.scrollTop)popup.scrollTop=item.offsetTop;
        if(item.offsetTop+item.offsetHeight>popup.scrollTop+popup.clientHeight)popup.scrollTop=item.offsetTop+item.offsetHeight-popup.clientHeight;
        editor.setAttribute('aria-activedescendant',item.id);return;
      }
      if(key==='Tab'||key==='Enter'&&index>=0){take();choose(Math.max(0,index));return;}
    }
    if(key==='Tab'){take();command(event.shiftKey?'outdent':'indent');return;}
    if(special(key))take();
  });

  const needle=el('input',{type:'search',placeholder:'Знайти','aria-label':'Знайти в коді',spellcheck:'false'});
  const replacement=el('input',{type:'text',placeholder:'Замінити на','aria-label':'Замінити на',spellcheck:'false'});
  const count=el('output',{'aria-live':'polite'});
  const expand=action('ChevronDown','Заміна',()=>showReplace(replaceRow.hidden));
  const searchRow=div('pyc-find-row',expand,needle,count,
    action('ArrowUp','Попередній збіг',()=>findNext(-1)),action('ArrowDown','Наступний збіг',()=>findNext(1)),action('X','Закрити пошук',closeFind));
  const replaceRow=div('pyc-find-row',replacement,
    action('Replace','Замінити поточний збіг',()=>substitute(false)),action('ReplaceAll','Замінити всі збіги',()=>substitute(true)));
  const finder=div('pyc-finder',searchRow,replaceRow);
  finder.hidden=replaceRow.hidden=true;
  let matches=[],matchIndex=-1;
  function showReplace(visible){
    replaceRow.hidden=!visible;expand.setAttribute('aria-expanded',String(visible));
    if(visible)replacement.focus({preventScroll:true});
  }
  function countMatches(){
    const value=editor.value,word=needle.value;
    matches=[];matchIndex=-1;
    if(word){
      for(let i=value.indexOf(word);i>=0;i=value.indexOf(word,i+word.length))matches.push(i);
    }
    count.textContent=word?String(matches.length):'';
  }
  function showMatch(i){
    if(!matches.length)return;
    matchIndex=(i+matches.length)%matches.length;
    const offset=matches[matchIndex];
    count.textContent=(matchIndex+1)+'/'+matches.length;
    select(offset,offset+needle.value.length);
  }
  function findNext(delta){
    showMatch(matchIndex<0?(delta<0?-1:0):matchIndex+delta);
  }
  function find(replace=false){
    dismiss();
    const selectedText=editor.value.slice(editor.selectionStart,editor.selectionEnd);
    if(selectedText&&!selectedText.includes('\n'))needle.value=selectedText;
    finder.hidden=false;
    showReplace(replace===true);
    needle.focus({preventScroll:true});needle.select();
    countMatches();showMatch(Math.max(0,matches.findIndex(n=>n>=editor.selectionStart)));
  }
  function substitute(all){
    if(!matches.length||editor.readOnly)return;
    const src=editor.value,word=needle.value,next=replacement.value;
    const at=matches[Math.max(0,matchIndex)];
    if(all&&src.length+(next.length-word.length)*matches.length>editor.maxLength){
      notify('Після заміни файл буде завеликим.');return;
    }
    const text=all?src.replaceAll(word,()=>next):src.slice(0,at)+next+src.slice(at+word.length);
    if(!write({text,start:at,end:at+next.length},{focus:false}))return;
    countMatches();
    if(matches.length&&!all)showMatch(Math.max(0,matches.findIndex(n=>n>=at+next.length)));
  }
  function closeFind(){
    finder.hidden=true;matches=[];editor.focus({preventScroll:true});reveal(selected());
  }
  needle.addEventListener('input',()=>{countMatches();showMatch(0);});
  finder.addEventListener('keydown',e=>{
    e.stopPropagation();
    if(e.key==='Escape'){e.preventDefault();closeFind();}
    else if(e.key==='Enter'&&e.target.tagName==='INPUT'){
      e.preventDefault();
      if(e.target===replacement)substitute(false);else findNext(e.shiftKey?-1:1);
    }
  });

  const primary=div('pyc-keyset'),secondary=div('pyc-keyset');
  const toggleKeys=action('Ellipsis','Інші клавіші',()=>more(secondary.hidden));
  function more(show){
    secondary.hidden=!show;primary.hidden=show;
    toggleKeys.setAttribute('aria-expanded',String(show));
    toggleKeys.replaceChildren(icon(show?'ChevronLeft':'Ellipsis'));
  }
  function move(delta){
    const at=delta<0?editor.selectionStart:editor.selectionEnd;
    const step=editor.selectionStart===editor.selectionEnd?delta:0;
    editor.focus({preventScroll:true});select(Math.max(0,Math.min(editor.value.length,at+step)));
  }
  const key=(label,inner,fn=()=>insert(inner))=>action(null,label,fn,inner);
  primary.append(action('IndentIncrease','Збільшити відступ',()=>command('indent')),
    action('IndentDecrease','Зменшити відступ',()=>command('outdent')),
    key('Двокрапка',':'),key('Круглі дужки','()',()=>pair('(')),key('Лапки','""',()=>pair('"')),
    key('Знак рівності','='),key('Квадратні дужки','[]',()=>pair('[')),key('Підкреслення','_'),
    key('Коментар','#',()=>command('comment')),action('ChevronLeft','Ліворуч',()=>move(-1)),
    action('ChevronRight','Праворуч',()=>move(1)));
  secondary.append(...Object.keys(templates).map(word=>key('Шаблон '+word,word,()=>command(word))),
    action('CodeXml','Підказати команду',()=>command('complete')),action('CornerDownLeft','Новий рядок',newline),
    key('Одинарні лапки',"''",()=>pair("'")),key('Фігурні дужки','{}',()=>pair('{')),
    key('Більше','>'),key('Менше','<'),key('Знак оклику','!'));
  strip.append(primary,secondary,toggleKeys);more(false);
  strip.addEventListener('pointerdown',e=>e.preventDefault());
  widget.append(finder,board,strip,measure);

  function open(text,name,{start=0,end=start,top=0,left=0,breakpoints=[]}={}){
    filename=name;python=/\.py$/i.test(name);
    const state=files.get(name);
    if(!state||state.text!==text)files.set(name,{undo:[],redo:[],text});
    const active=files.get(name);
    undoStack=active.undo;redoStack=active.redo;
    edits=before=undefined;
    points=Array.from(breakpoints??[]);
    editor.value=text;previous=editor.value;
    editor.setAttribute('aria-label',(python?'Код ':'Файл ')+name);
    editor.setSelectionRange(Math.max(0,+start||0),Math.max(+start||0,+end||0));
    dismiss();more(false);finder.hidden=true;strip.hidden=!python;
    analyse();metrics();
    editor.scrollTop=top||0;editor.scrollLeft=left||0;
    highlight(0);
  }
  function remember(){
    const state=files.get(filename);
    if(state)state.text=editor.value;
  }
  function reset(){files.clear();undoStack=[];redoStack=[];points=[];dismiss();highlight(0);}
  function rename(from,to){
    remember();
    const state=files.get(from);
    if(state){files.set(to,state);files.delete(from);}
    if(filename===from)filename=to;
  }
  return {element:widget,editor,open(text,name,pos){remember();open(text,name,pos);},getPosition,highlight,jump,find,insert,command,
    undo:()=>travel(true),redo:()=>travel(false),canUndo:()=>!!undoStack.length,canRedo:()=>!!redoStack.length,
    setBreakpointsEnabled(enabled){
      breakpointsEnabled=enabled;
      gutter.setAttribute('aria-label',enabled?'Точки зупинки':'Номери рядків');
      sync();
    },
    getBreakpoints:()=>[...points],reset,rename,forget:name=>files.delete(name),
    dispose(){
      disposed=true;files.clear();observer.disconnect();cancelAnimationFrame(frame);
      document.removeEventListener('selectionchange',selectionChange);
    }
  };
}
