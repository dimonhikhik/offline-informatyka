import { el } from '../../components/ui.js';
import { toolSymbol } from './icons.js';
import { svg,objectNode } from './svg.js';
import { clone,paintMode } from './model.js';
import { setPreset } from './geometry.js';

const glyphs={
  'Копіювати':'Copy','Дублювати':'CopyPlus','Вирізати':'Scissors','Вставити':'Clipboard','Видалити':'Trash2','Текст…':'Type',
  'Згрупувати':'Group','Розгрупувати':'Ungroup','На передній план':'BringToFront','На задній план':'SendToBack',
  'На крок уперед':'ArrowUp','На крок назад':'ArrowDown','Ліворуч':'AlignStartVertical','Центр ↔':'AlignCenterVertical',
  'Праворуч':'AlignEndVertical','Угорі':'AlignStartHorizontal','Центр ↕':'AlignCenterHorizontal','Унизу':'AlignEndHorizontal',
  'Центри ↔':'AlignHorizontalDistributeCenter','Центри ↕':'AlignVerticalDistributeCenter',
  'Проміжки ↔':'AlignHorizontalDistributeCenter','Проміжки ↕':'AlignVerticalDistributeCenter',
  'Віддзеркалити ↔':'FlipHorizontal2','Віддзеркалити ↕':'FlipVertical2',
  'Стиль':'Palette','Дії':'SlidersHorizontal','Шари':'Layers','Полотно':'Ratio',
  'Новий':'FilePlus','Відкрити SVG':'FolderOpen','Експорт SVG':'FilePenLine','Експорт PNG':'FileImage',
  'Експорт шару SVG':'Layers','Растрове зображення як шар':'Image','Застосувати':'Check',
  'Завершити':'Check','Закрити контур':'Waypoints','Шар':'Plus','Вище':'ArrowUp','Нижче':'ArrowDown',
  'Перенести вибране сюди':'Move','Видалити шар':'Trash2','Готово':'Check','Скасувати':'X',
  'Об’єднання':'Group','Виключення':'Ungroup','Різниця':'Shapes','Перетин':'Blend',
  'Копіювати стиль':'Paintbrush','Вставити стиль':'PaintBucket','Наблизити вибране':'ScanSearch',
  'Виділити все':'Scan','Історія змін':'History','Поділитися':'Share2','Обрати застосунок':'Share2',
  'Зберегти':'Save','Завантажити':'Download','Вибрати інструмент':'Shapes'
};
export function button(text,onClick,attrs={}){
  const key=typeof text==='string'&&Object.hasOwn(glyphs,text)&&glyphs[text];
  return el('button',{type:'button',onClick,...attrs},key?[toolSymbol(key),el('span',{},text)]:text);
}
export const icon=(key,label,onClick,attrs={})=>button(toolSymbol(key),onClick,{title:label,'aria-label':label,...attrs});
export const labeled=(key,label,fn,attrs={})=>button([toolSymbol(key),el('span',{},label)],fn,{'aria-label':label,title:label,...attrs});
export const field=(label,control)=>el('label',{},el('span',{},label),control);
export const prefs={
  get(k,fallback){try{return JSON.parse(localStorage.getItem('vector.studio.'+k))??fallback;}catch{return fallback;}},
  set(k,v){try{localStorage.setItem('vector.studio.'+k,JSON.stringify(v));}catch{/* Private browsing */}}
};

export function dialog(host,title,...content){
  const box=el('dialog',{className:'vs-dialog','aria-label':title},
    el('header',{},el('h2',{},title),icon('X','Закрити',()=>box.close())),...content);
  box.addEventListener('click',e=>{
    if(e.target!==box)return;
    const r=box.getBoundingClientRect();
    if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)box.close();
  });
  box.addEventListener('close',()=>box.remove(),{once:true});
  host.append(box);box.showModal();return box;
}

export function swatchPreview(o){
  const size=Math.max(o.w,o.h)*.11;
  const preview=svg('svg',{viewBox:[-size,-size,o.w+2*size,o.h+2*size].join(' '),class:'vs-thumb','aria-hidden':'true'});
  const graphic=objectNode({...o,x:0,y:0,angle:0,shadow:false,bevel:false,arrowStart:'none',arrowEnd:'none',
    fillMode:'solid',strokeMode:'solid',strokeWidth:o.strokeWidth?Math.max(o.strokeWidth,size*.5):0});
  graphic.removeAttribute('data-id');preview.append(graphic);
  return preview;
}

// Drafts are keyed by object ID because validation replaces object instances.
// The undefined key represents the style for new shapes. Only fill properties
// are staged, so other edits and autosave can keep using the real document.
export function createFillDraft(){
  const drafts=new Map();
  const matches=items=>items.length===drafts.size&&items.every(o=>drafts.has(o.id));
  function view(object){
    const draft=drafts.get(object.id);
    return draft?{...object,...draft}:object;
  }
  function edit(items,action){
    if(!matches(items))drafts.clear();
    for(const o of items){
      if(!drafts.has(o.id)){
        const fields=Object.entries(o).filter(([k])=>k.startsWith('fill')||k==='meshColors');
        drafts.set(o.id,clone(Object.fromEntries(fields)));
      }
      const draft=drafts.get(o.id);
      action(draft);
      if(!o.closed&&(o.type==='curve'||o.type==='line'&&o.points.length>2))draft.fillOpen=draft.fill!=='none';
    }
  }
  function apply(items){
    if(matches(items))for(const o of items)Object.assign(o,drafts.get(o.id));
    drafts.clear();
  }
  return {get active(){return !!drafts.size;},view,edit,apply,matches,cancel:()=>drafts.clear(),
    get:id=>drafts.get(id)};
}

export function styleTools({selected,defaults,change,editText,tool,openStyle,fillDraft,previewFill}){
  const current=()=>fillDraft.view(selected()[0]??defaults);
  const palette=['#ff744c','#ffb638','#e34782','#805ad6','#349aca','#23ad85','#ffe2b1','#ea9877','#a39ad7','#378180','#263965','#182838'];
  const saved=prefs.get('recent',[]);
  let recent=Array.isArray(saved)?saved.filter(c=>/^#[a-f0-9]{6}$/i.test(c)).slice(0,6):[],kind='fill';
  const panel=el('div',{className:'vs-quick'}),footer=el('div',{className:'vs-palette vs-strip'});
  const samples=el('div',{className:'vs-palette'}),history=el('div',{className:'vs-palette vs-recent'});
  const shapeOptions=el('div',{className:'vector-fields vs-params'});
  const fill=button('Заливка',()=>{kind='fill';sync();}),stroke=button('Контур',()=>{kind='stroke';sync();});
  const picker=el('input',{type:'color','aria-label':'Свій колір',onChange:()=>paint(picker.value)});
  const hex=el('input',{type:'text','aria-label':'Код кольору',maxlength:7,autocomplete:'off',
    onInput:()=>{const value=validHex();if(kind==='fill'&&value)paint(value);},
    onChange:()=>{if(kind==='stroke'&&validHex())paint(validHex());else sync();}});
  function validHex(){
    const value=hex.value.trim().replace(/^#/,'');
    return /^[a-f0-9]{6}$/i.test(value)?'#'+value.toLowerCase():null;
  }
  const range=(title,max,get,set,unit)=>{
    const out=el('output',{}),input=el('input',{type:'range',min:0,max,step:1,'aria-label':title,
      onInput:()=>{out.textContent=input.value+unit;},onChange:()=>apply(o=>set(o,+input.value))});
    return {row:el('label',{className:'vs-slider'},el('span',{},title),input,out),update(){
      const v=get(current());input.value=v;out.textContent=v+unit;
    }};
  };
  const width=range('Контур',50,o=>o.strokeWidth,(o,v)=>{o.strokeWidth=v;if(v&&o.stroke==='none')o.stroke='#28354b';},' px');
  const alpha=range('Непрозорість',100,o=>Math.round(o.opacity*100),(o,v)=>o.opacity=v/100,'%');
  const remember=value=>{
    if(!/^#[a-f0-9]{6}$/i.test(value))return;
    recent=[value,...recent.filter(v=>v!==value)].slice(0,6);
    prefs.set('recent',recent);
  };
  function apply(action){
    change(()=>{const list=selected();for(const o of list.length?list:[defaults])action(o);});
  }
  function paint(value,channel=kind){
    if(channel==='fill'){
      kind='fill';
      previewFill(o=>{o.fill=value;o.fillMode='solid';o.fillOpacity=1;});
      return;
    }
    remember(value);
    apply(o=>{
      o.stroke=value;o.strokeMode='solid';o.strokeOpacity=1;
      if(!o.strokeWidth&&value!=='none')o.strokeWidth=2;
    });
  }
  const openLine=o=>!o.fillOpen&&(o.type==='line'||o.type==='curve'&&!o.closed);
  const footerChannel=()=>openLine(current())?'stroke':'fill';
  function mainColor(o,key){
    const mode=paintMode(o,key);
    if(o[key]==='none')return 'none';
    if(mode==='mesh')return o.meshColors?.[0]??o[key];
    if(mode==='linear'||mode==='radial')return o[key+'Stops']?.[0]?.color??o[key];
    return o[key];
  }
  function swatch(value,strip=false){
    const b=button('',e=>paint(value,strip?(e.shiftKey?'stroke':footerChannel()):kind),{title:value,'aria-label':'Колір '+value});
    b.style.setProperty('--color',value);b.dataset.color=value;
    return b;
  }
  footer.append(...palette.map(v=>swatch(v,true)));
  samples.append(...palette.map(v=>swatch(v)));
  panel.append(shapeOptions,el('div',{className:'vs-ink'},fill,stroke,hex,picker),
    samples,history,width.row,alpha.row);
  function sync(){
    const o=current(),list=selected(),one=list.length===1?o:null;
    const line=one&&(one.type==='line'||one.type==='curve'&&!one.closed);
    const signature=(one?.id||'')+tool();
    if(panel.dataset.signature!==signature){
      panel.dataset.signature=signature;
      kind=one&&openLine(one)||!list.length&&['arrow','line','spiral','pencil','bezier','polyline','calligraphy'].includes(tool())?'stroke':'fill';
    }
    for(const [control,key] of [[fill,'fill'],[stroke,'stroke']]){
      const color=mainColor(o,key);
      control.setAttribute('aria-pressed',String(kind===key));control.style.setProperty('--color',color==='none'?'transparent':color);
    }
    const value=mainColor(o,kind)??'none',stripColor=mainColor(o,footerChannel());
    if(document.activeElement!==hex||validHex()!==value)hex.value=value==='none'?'—':value.toUpperCase();
    picker.value=value==='none'?'#ffffff':value;
    history.replaceChildren(...recent.map(v=>swatch(v)));history.hidden=!recent.length;
    for(const b of [...panel.querySelectorAll('[data-color]'),...footer.children]){
      b.classList.toggle('chosen',b.dataset.color===(footer.contains(b)?stripColor:value));
    }
    width.update();alpha.update();
    shapeOptions.replaceChildren();
    function numeric(title,val,min,max,set){
      const input=el('input',{type:'number',min,max,value:val,step:1,onChange:()=>{
        if(!input.value||!input.validity.valid)return sync();
        apply(target=>set(target,Number(input.value)));
      }});
      shapeOptions.append(field(title,input));
    }
    if(one?.type==='rect')numeric('Радіус кутів',one.radius??0,0,Math.ceil(Math.min(o.w,o.h)/2),(t,v)=>t.radius=v);
    if(one?.preset){
      const spiral=o.preset==='spiral';
      numeric(spiral?'Витки':o.preset==='star'?'Промені':'Сторони',o.sides,spiral?1:3,spiral?8:48,(t,v)=>setPreset(t,t.preset,v));
    }
    if(line&&!one.preset)for(const [key,label] of [['arrowStart','Початок'],['arrowEnd','Кінець']]){
      const menu=el('select',{onChange:()=>apply(t=>t[key]=menu.value)},
        ...Object.entries({none:'Немає',triangle:'Стрілка',open:'Відкрита',dot:'Коло',square:'Квадрат'}).map(([value,text])=>el('option',{value},text)));
      menu.value=o[key]||'none';shapeOptions.append(field(label,menu));
    }
    if(one?.type==='text')shapeOptions.append(labeled('Type','Редагувати текст',editText));
    shapeOptions.hidden=!shapeOptions.childElementCount;
  }
  const stripe=icon('Palette','Кольори та стиль',openStyle);
  return {panel,footer:el('div',{className:'vs-foot-paint'},stripe,footer),sync,remember};
}

export function copyAppearance(o){
  const props={};
  for(const key of Object.keys(o))if(/^(fill|stroke|shadow)|^(opacity|bevel|meshColors|gradient)$/.test(key))props[key]=o[key];
  return clone(props);
}
