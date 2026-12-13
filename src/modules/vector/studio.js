import { el } from '../../components/ui.js';
import { toolSymbol } from './icons.js';
import { svg,objectNode } from './svg.js';
import { clone } from './model.js';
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

export function styleTools({selected,defaults,change,editText,tool,openStyle}){
  const current=()=>selected()[0]??defaults;
  const palette=['#ff744c','#ffb638','#e34782','#805ad6','#349aca','#23ad85','#ffe2b1','#ea9877','#a39ad7','#378180','#263965','#182838'];
  const saved=prefs.get('recent',[]);
  let recent=Array.isArray(saved)?saved.filter(c=>/^#[a-f0-9]{6}$/i.test(c)).slice(0,6):[],kind='fill';
  const panel=el('div',{className:'vs-quick'}),footer=el('div',{className:'vs-palette vs-strip'});
  const samples=el('div',{className:'vs-palette'}),history=el('div',{className:'vs-palette vs-recent'});
  const shapeOptions=el('div',{className:'vector-fields vs-params'});
  const fill=button('Заливка',()=>{kind='fill';sync();}),stroke=button('Контур',()=>{kind='stroke';sync();});
  const picker=el('input',{type:'color','aria-label':'Свій колір',onChange:()=>paint(picker.value)});
  const hex=el('input',{type:'text','aria-label':'Код кольору',maxlength:7,onChange:()=>{
    const text=hex.value.trim().replace(/^#/,'');if(/^[a-f0-9]{6}$/i.test(text))paint('#'+text);else sync();
  }});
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
    remember(value);
    apply(o=>{
      o[channel]=value;o[channel+'Mode']='solid';o[channel+'Opacity']=1;
      if(channel==='stroke'&&!o.strokeWidth&&value!=='none')o.strokeWidth=2;
    });
  }
  const footerChannel=()=>current().type==='line'||current().type==='curve'&&!current().closed?'stroke':'fill';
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
      kind=line||!list.length&&['arrow','line','spiral','pencil','bezier','polyline','calligraphy'].includes(tool())?'stroke':'fill';
    }
    for(const [control,key] of [[fill,'fill'],[stroke,'stroke']]){
      control.setAttribute('aria-pressed',String(kind===key));control.style.setProperty('--color',o[key]==='none'?'transparent':o[key]);
    }
    const value=o[kind]??'none';
    hex.value=value==='none'?'—':value.toUpperCase();picker.value=value==='none'?'#ffffff':value;
    history.replaceChildren(...recent.map(v=>swatch(v)));history.hidden=!recent.length;
    for(const b of [...panel.querySelectorAll('[data-color]'),...footer.children]){
      b.classList.toggle('chosen',b.dataset.color===(footer.contains(b)?o[footerChannel()]:value));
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
