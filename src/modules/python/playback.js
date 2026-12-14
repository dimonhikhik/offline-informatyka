import { el } from '../../components/ui.js';
import { block,compact } from './studio.js';
import { icon } from './icons.js';

// Explain simple numeric updates using the values Python actually reported.
export function describeUpdate(line,old,v){
  const fallback=v.name+' = '+v.value;
  const before=old.get(v.name);
  if(!before||v.type!=='int'||before.type!=='int')return fallback;
  const match=line?.match(/^\s*([\p{L}_]\w*)\s*([+*-])=\s*(\w+)(?:\s*([*])\s*(\w+))?\s*(?:#.*)?$/u);
  if(!match||match[1]!==v.name)return fallback;
  const number=s=>/^\d+$/.test(s)?s:old.get(s)?.type==='int'?old.get(s).value:undefined;
  const a=number(match[3]),b=number(match[5]??'');
  if(!a||(match[5]&&!b))return fallback;
  const formula=before.value+' '+(match[2]==='*'?'×':match[2])+' '+a+(b?' × '+b:'')+' = '+v.value;
  return formula.length<26?formula:fallback;
}

// Only replay snapshots. Re-executing a step would repeat input and file writes.
export function createPlayback({points,source,display,finish}){
  let frames=[],index=-1;
  const counter=el('span',{}),change=el('code',{});
  const slider=el('input',{type:'range',min:1,'aria-label':'Крок виконання',onInput:()=>go(slider.valueAsNumber-1)});
  const back=compact('ChevronLeft','Попередній крок',()=>go(index-1));
  const next=compact('ChevronRight','Наступний крок',()=>go(index+1));
  const skip=compact('SkipForward','До наступної точки зупинки або кінця',forward);
  const bar=block('py-row py-playback',back,counter,next,slider,change,skip,compact('X','Завершити перегляд',end));
  const list=block('py-vars-list');
  const vars=block('py-vars',block('py-row',icon('Braces'),el('strong',{},'Змінні')),list);
  function go(i){
    if(i>=frames.length)return end();
    if(i<0)return;
    index=i;
    const frame=frames[i],old=new Map(frames[i-1]?.vars.map(v=>[v.name,v]));
    back.disabled=!i;slider.value=i+1;
    counter.textContent='Крок '+(i+1)+' з '+frames.length;
    change.textContent='';
    const line=source(frame.file)?.split('\n')[frame.line-1];
    list.replaceChildren(...frame.vars.map(v=>{
      const prev=old.get(v.name);
      const changed=!prev||prev.value!==v.value||prev.type!==v.type;
      const text=changed&&prev?prev.value+' → '+v.value:v.value;
      if(changed)change.textContent=describeUpdate(line,old,v);
      return block('py-var'+(changed?' py-changed':''),el('code',{},v.name),el('small',{},v.type),el('code',{},text));
    }));
    if(!list.childElementCount)list.append('Поки немає значень.');
    display(frame);
  }
  function forward(){
    const i=frames.findIndex((f,i)=>i>index&&points.get(f.file)?.includes(f.line));
    if(i<0)end();else go(i);
  }
  function reset(){
    frames=[];index=-1;vars.hidden=bar.hidden=true;list.replaceChildren();
  }
  function end(){reset();finish();}
  function start(data,seek){
    frames=data;index=-1;
    vars.hidden=bar.hidden=false;
    slider.max=data.length;
    if(seek)forward();else go(0);
  }
  reset();
  return {bar,vars,start,reset,end,forward,next:()=>go(index+1),current:()=>frames[index]};
}
