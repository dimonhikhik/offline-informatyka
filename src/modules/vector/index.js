import { button,icon,labeled,dialog,prefs,styleTools,createFillDraft,copyAppearance,swatchPreview,field } from './studio.js';
import { combinePaths,operations } from './boolean.js';
import { exportDrawing } from './export.js';
import { el,download } from '../../components/ui.js';
import { bindNavigation } from './navigation.js';
import { toolSymbol } from './icons.js';
import { createAutosave } from '../../core/storage/autosave.js';
import { storageError } from '../../core/storage/database.js';
import { guideFor } from '../../practice/guide.js';
import { blank,clone,uid,combined,LIMIT,MAX_LAYERS,validate,objectTransform,paintVector } from './model.js';
import { svg,artwork,serialize,parseProject,sampleColor } from './svg.js';
import { bindCanvas } from './canvas.js';
import { contour,hasNodes,moveNode,nodeRemovalError,removeNodes,setNodeType,setSegmentType,splitPath,joinPath } from './nodes.js';
import { alignSelection,distributeSelection,moveStack,reflectSelection } from './composition.js';
import { formatPanel,editVectorText } from './format-panel.js';

// Load the studio only on this route, independently of the presentation shell cache.
if(typeof document!=='undefined'){
  const link=el('link',{rel:'stylesheet',href:new URL('./studio.css',import.meta.url)});
  await new Promise((resolve,reject)=>{
    link.onload=resolve;link.onerror=reject;document.head.append(link);
  });
  // Earlier cached shells imported the previous vector layout from main.css.
  for(const sheet of document.styleSheets){
    if(sheet.href?.split('?')[0]!==new URL('../../styles/main.css',import.meta.url).href)continue;
    const index=Array.from(sheet.cssRules).findIndex(rule=>rule.href==='./vector.css');
    if(index>=0)sheet.deleteRule(index);
  }
}

const href=(label,target,attrs={})=>el('a',{className:'button',href:target,...attrs},label);
const nodeCaption=(key,label)=>[toolSymbol(key),el('span',{},label)];
const nodeButton=(key,label,title,onClick)=>button(nodeCaption(key,label),onClick,{
  className:'vector-node-button','data-vector-node-action':key,title,'aria-label':title
});
const section=(title,...body)=>el('details',{},el('summary',{},title),...body);
const actionRow=(...actions)=>el('div',{className:'vector-small-actions'},...actions);
const safeName=value=>value.trim().replace(/[\\/\x00-\x1f]/g,' ').trim();
const toolChoices=[
  ['select','Вибір'],['nodes','Вузли'],['rect','Прямокутник'],['ellipse','Еліпс'],
  ['bezier','Безьє'],['text','Текст'],['pencil','Олівець'],['line','Пряма'],
  ['eyedropper','Піпетка'],['hand','Рука'],['select-area','Рамка'],['lasso','Ласо'],
  ['polyline','Ламана'],['polygon-pen','Довільний багатокутник'],['polygon','Багатокутник'],
  ['star','Зірка'],['spiral','Спіраль'],['arrow','Стрілка'],['calligraphy','Каліграфія']
];
const symbol=key=>({star:'Star',arrow:'ArrowUpRight'}[key]||key);
const shortcuts={v:'select',h:'hand',r:'rect',e:'ellipse',b:'bezier',n:'nodes',t:'text'};
const toolHelp={
  bezier:'Безьє: клацай для кутів або тягни, щоб задати вигин. Enter — завершити.',
  calligraphy:'Каліграфія: веди пером або пальцем, щоб намалювати широкий штрих.',
  nodes:'Вузли: вибери фігуру й пересувай точки її контуру.'
};
const isEndpoint=(object,index)=>Boolean(object&&!object.closed&&['line','curve'].includes(object.type)&&
  (index===0||index===object.points.length-1));

export function mount(root,{filesystem:fs,notify,fileId,rememberWork,resume}) {
  let doc=blank(),committed=clone(doc),record,zoom=1,tool='select',busy=false,disposed=false,gestures;
  let layerId=doc.layers[0].id,selectedIds=new Set(),undo=[],redo=[],activeNode=null,markedNode,clipboard=[];
  let multiSelect=false,editingPaint,panelTab='style',textDialog,navigation,resizeFrame,zoomFrame,autoFit=true;
  const options={pin:false,constrain:false,snap:true,gridSnap:false,step:20,grid:false};
  let copiedStyle=null,fullscreen=false,viewSize;
  const coarse=matchMedia('(pointer:coarse)');
  const optionsButtons=new Map();
  const historyNames=new WeakMap();
  const nodeSelection=new Set();
  const defaults={fill:'#b69aef',fill2:'#79aaff',fillMode:'solid',fillSpread:'pad',fillPattern:'diagonal',
    stroke:'#28354b',stroke2:'#79aaff',strokeMode:'solid',strokeSpread:'pad',strokeWidth:3,
    strokeDash:'solid',strokeCap:'round',strokeJoin:'round',opacity:1,bevel:false,shadow:false,shadowColor:'#000000'};
  const fillDraft=createFillDraft();
  const host=el('section',{className:'vector-editor vector-studio','aria-label':'Векторний редактор'});
  const name=el('input',{value:'Мій малюнок.svg',maxlength:180,'aria-label':'Назва малюнка'});
  const status=el('p',{className:'vector-status','aria-live':'polite'},'Автозбереження на пристрої');
  const canvas=svg('svg',{viewBox:'0 0 960 640',tabindex:0,role:'img','aria-label':'Векторне полотно'});
  const viewport=el('div',{className:'vector-viewport'},canvas);
  const zoomLabel=el('output',{},'100%');
  const toolHint=el('span',{className:'vector-navigation-hint','aria-live':'polite'});
  const layer=()=>doc.layers.find(item=>item.id===layerId)??doc.layers[0];
  const selectable=object=>!object.hidden&&!object.locked&&doc.layers.some(item=>item.id===object.layer&&!item.hidden&&!item.locked);
  const selected=()=>doc.objects.filter(object=>selectedIds.has(object.id)&&selectable(object));
  const getPosition=()=>{
    const view=viewport.getBoundingClientRect(),art=canvas.getBoundingClientRect();
    return {zoom,layerId,scrollLeft:viewport.scrollLeft,scrollTop:viewport.scrollTop,fit:autoFit,
      centerX:(view.left+viewport.clientLeft+viewport.clientWidth/2-art.left)/zoom,
      centerY:(view.top+viewport.clientTop+viewport.clientHeight/2-art.top)/zoom};
  };
  function filename(){
    const value=name.value.trim();
    const output=/\.svg$/i.test(value)?value:value+'.svg';
    if(!value||output.length>180||safeName(value)!==value)throw new Error('Введи назву до 180 символів без слешів.');
    return output;
  }

  let saveMessage=status.textContent;
  function syncStatus(){
    const preview=fillDraft.active&&status.dataset.phase!=='error';
    const message=preview?'Заливку ще не застосовано':saveMessage;
    if(status.textContent!==message)status.textContent=message;
  }
  const autosave=createAutosave(async()=>{
    record=await fs.saveFile({...record,name:filename(),blob:serialize(committed),moduleId:'vector'});
    rememberWork?.(record,{position:getPosition()});
  },(phase,error)=>{
    if(disposed)return;
    status.dataset.phase=phase;
    saveMessage={dirty:'Є зміни…',saving:'Зберігаємо…',saved:'Збережено на пристрої'}[phase]??storageError(error);
    syncStatus();
  },750);
  function historyName(before,after){
    const added=after.objects.find(o=>!before.objects.some(b=>o.id===b.id));
    if(added)return 'Додано · '+added.label;
    if(after.objects.length<before.objects.length)return 'Видалено об’єкти';
    if(before.width!==after.width||before.height!==after.height||before.background!==after.background||before.transparent!==after.transparent)return 'Полотно';
    const i=after.objects.findIndex((o,i)=>JSON.stringify(o)!==JSON.stringify(before.objects[i]));
    if(i<0)return 'Шари';
    const a=before.objects[i],b=after.objects[i];
    const action=a.id!==b.id?'Порядок':a.group!==b.group?'Група':a.text!==b.text?'Напис':
      a.w!==b.w||a.h!==b.h?'Розмір':a.x!==b.x||a.y!==b.y?'Переміщення':a.angle!==b.angle?'Поворот':
      JSON.stringify(a.points)!==JSON.stringify(b.points)?'Контур':'Властивості';
    return action+' · '+b.label;
  }
  function commit(before){
    if(JSON.stringify(before)===JSON.stringify(doc))return false;
    try{doc=validate(doc);}
    catch{doc=before;notify('Зміна виходить за межі малюнка.');return false;}
    historyNames.set(before,historyName(before,doc));undo.push(before);
    while(undo.length>40||undo.length>1&&undo.reduce((n,state)=>n+state.layers.reduce((sum,item)=>sum+(item.image?.length??0),0),0)>18000000)undo.shift();
    redo=[];markedNode=undefined;committed=clone(doc);autosave.change();return true;
  }
  function change(action){
    if(busy||disposed)return;
    gestures?.interrupt();
    const before=clone(doc);
    try{action();commit(before);}catch(error){doc=before;notify(storageError(error));}
    render();
  }
  function fillPending(){
    if(!fillDraft.active)return false;
    notify('Спочатку застосуй або скасуй заливку внизу.');
    return true;
  }
  async function run(action,{flush=true}={}){
    if(busy||disposed||fillPending())return;
    if(!endPath())return;
    gestures.interrupt();busy=true;host.inert=true;
    try{if(flush)await autosave.flush();await action();}
    catch(error){if(!disposed)notify(storageError(error));}
    finally{busy=false;if(!disposed){host.inert=false;render();}}
  }
  function clearNodes(){activeNode=null;nodeSelection.clear();}
  function setNode(index,add=false){
    if(!add)nodeSelection.clear();
    if(index==null){activeNode=null;return;}
    if(add&&nodeSelection.has(index))nodeSelection.delete(index);else nodeSelection.add(index);
    activeNode=nodeSelection.has(index)?index:[...nodeSelection].at(-1)??null;
  }
  function select(id,add=false,withinGroup=false){
    if(!id||!selectedIds.has(id))clearNodes();
    if(!add)selectedIds.clear();
    const object=doc.objects.find(item=>item.id===id&&selectable(item));
    if(!object)return;
    const group=object.group&&!withinGroup?doc.objects.filter(item=>item.group===object.group&&selectable(item)):[object];
    const remove=add&&selectedIds.has(id);
    for(const item of group)remove?selectedIds.delete(item.id):selectedIds.add(item.id);
    if(!add)layerId=object.layer;
  }
  function selectArea(ids,add=false){
    clearNodes();
    if(!add)selectedIds.clear();
    const hit=doc.objects.filter(object=>ids.includes(object.id)&&selectable(object));
    const groups=new Set(hit.map(object=>object.group).filter(Boolean));
    for(const item of doc.objects){
      if(selectable(item)&&(ids.includes(item.id)||groups.has(item.group)))selectedIds.add(item.id);
    }
  }
  function canDraw(){
    if(layer().hidden||layer().locked||layer().image){notify('Вибери видимий розблокований векторний шар.');return false;}
    return true;
  }
  const toolButtons=new Map();
  const tools=el('div',{className:'vector-tools',role:'toolbar','aria-label':'Інструменти'});
  const moreTools=el('div',{className:'vs-more-tools',hidden:true});
  const moreBtn=icon('Ellipsis','Усі інструменти',()=>{
    const open=moreTools.hidden;closeMenus();
    moreTools.hidden=!open;moreBtn.setAttribute('aria-expanded',String(open));
  },{'aria-expanded':'false'});
  function setTool(value){
    if(value==='select'&&(tool==='nodes'||tool==='add-node')){
      const [object]=selected();
      if(object?.group)select(object.id);
      clearNodes();
    }
    tool=value;
    if(value!=='gradient')editingPaint=undefined;
    syncToolButtons();
    canvas.style.cursor=value==='hand'?'grab':['select','nodes'].includes(value)?'default':'crosshair';
    host.dataset.tool=value;
  }
  function syncToolButtons(){
    const value=tool,shown=value==='add-node'?'nodes':value;
    for(const [key,controls] of toolButtons)for(const control of controls)control.setAttribute('aria-pressed',String(shown===key));
    toolHint.textContent=toolChoices.find(([key])=>key===value)?.[1]??(value==='add-node'?'Додати вузол':'Напрям градієнта');
    const secondary=toolButtons.has(shown)&&!toolButtons.get(shown)[0].offsetWidth;
    moreBtn.setAttribute('aria-pressed',String(secondary));
    moreBtn.replaceChildren(toolSymbol(secondary?symbol(shown):'Ellipsis'));
    moreBtn.title=secondary?toolHint.textContent+' · Усі інструменти':'Усі інструменти';
  }
  function endPath(){
    if(!gestures?.hasPath())return true;
    if(gestures.finishPath())return true;
    notify('Заверши контур або натисни ×, щоб скасувати його.');return false;
  }
  function activateTool(key){
    closeMenus();
    if(!endPath())return;
    gestures?.interrupt();setTool(key);
    if(phoneLayout.matches)closePanel();
    render();canvas.focus({preventScroll:true});
  }
  for(const [key,label] of toolChoices){
    const shortcut=Object.keys(shortcuts).find(letter=>shortcuts[letter]===key)?.toUpperCase();
    const attrs={'data-vector-tool':key,'aria-keyshortcuts':shortcut,title:toolHelp[key]??(shortcut?label+' ('+shortcut+')':label)};
    const quick=icon(symbol(key),label,()=>activateTool(key),{...attrs,className:'vector-tool-button'});
    const full=labeled(symbol(key),label,()=>activateTool(key),attrs);
    tools.append(quick);moreTools.append(full);toolButtons.set(key,[quick,full]);
  }
  function option(key,mark,label,full=false){
    const b=(full?labeled:icon)(mark,label,()=>{
      options[key]=!options[key];
      for(const node of optionsButtons.get(key))node.setAttribute('aria-pressed',String(options[key]));
      renderCanvas();
    },{'aria-pressed':String(options[key]),'data-option':key});
    if(!optionsButtons.has(key))optionsButtons.set(key,[]);
    optionsButtons.get(key).push(b);return b;
  }
  const multiple=icon('multiple','Вибирати кілька (Shift)',()=>{
    multiSelect=!multiSelect;multiple.setAttribute('aria-pressed',String(multiSelect));
  },{'aria-pressed':'false',className:'vs-multiple'});
  tools.append(moreBtn);
  const pin=option('pin','Pin','Закріпити інструмент');
  const constrain=option('constrain','Proportions','Зберігати пропорції (Shift)');
  const pathActions=el('div',{className:'vector-path-actions',hidden:true},
    button('Завершити',()=>gestures.finishPath()),
    button('Закрити контур',()=>gestures.finishPath(true)),icon('X','Скасувати контур',()=>gestures.cancel()));
  function pathChanged(count){
    pathActions.hidden=!count;undoButton.disabled=!count&&!undo.length;redoButton.disabled=!!count||!redo.length;
  }
  function focusSelection(){
    const box=combined(selected());
    if(!box)return notify('Спочатку вибери об’єкт на полотні або в шарах.');
    if(phoneLayout.matches)closePanel();
    autoFit=false;
    setZoom(Math.min(64,viewport.clientWidth*.68/box.w,viewport.clientHeight*.64/box.h));
    renderCanvas();centerView(box.x+box.w/2,box.y+box.h/2);canvas.focus({preventScroll:true});
  }
  function setZoom(value){
    viewSize={w:viewport.clientWidth,h:viewport.clientHeight};
    zoom=Math.max(.025,Math.min(64,value));
    viewport.style.setProperty('--vector-gutter-x',Math.max(80,viewport.clientWidth/2)+'px');
    viewport.style.setProperty('--vector-gutter-y',Math.max(80,viewport.clientHeight/2)+'px');
    canvas.style.width=doc.width*zoom+'px';
    canvas.style.height=doc.height*zoom+'px';
    zoomLabel.textContent=Math.round(zoom*100)+'%';
  }
  function centerView(x=doc.width/2,y=doc.height/2){
    const view=viewport.getBoundingClientRect(),art=canvas.getBoundingClientRect();
    viewport.scrollLeft+=art.left+x*zoom-view.left-viewport.clientLeft-viewport.clientWidth/2;
    viewport.scrollTop+=art.top+y*zoom-view.top-viewport.clientTop-viewport.clientHeight/2;
  }
  function changeZoom(value){
    autoFit=false;setZoom(value);
    zoomFrame??=requestAnimationFrame(()=>{
      zoomFrame=undefined;
      if(!disposed&&gestures&&!gestures.active())renderCanvas();
    });
  }
  function zoomAtCenter(value){
    if(busy||gestures?.active())return;
    const view=viewport.getBoundingClientRect();
    navigation?.anchorZoom(value,view.left+viewport.clientLeft+viewport.clientWidth/2,
      view.top+viewport.clientTop+viewport.clientHeight/2);
  }
  function fit(){
    gestures?.interrupt();autoFit=true;
    const style=getComputedStyle(viewport);
    const w=viewport.clientWidth-parseFloat(style.paddingLeft)-parseFloat(style.paddingRight);
    const h=viewport.clientHeight-parseFloat(style.paddingTop)-parseFloat(style.paddingBottom);
    if(w>0&&h>0){
      setZoom(Math.min(1,w/doc.width,h/doc.height));
      if(gestures)renderCanvas();
      centerView();
    }
  }
  function toText(object){
    if(!object||object.type!=='text'||!selectable(object)||textDialog?.open)return;
    textDialog=editVectorText(host,object,style=>change(()=>{
      const actual=doc.objects.find(item=>item.id===object.id);
      if(actual)Object.assign(actual,style);
    }));
  }
  function activateObject(id){
    const object=doc.objects.find(item=>item.id===id);
    if(!object||!selectable(object))return;
    if(object.type==='text'){toText(object);return;}
    if(hasNodes(object)){
      select(id,false,true);
      activateTool('nodes');
    }
  }
  function renderCanvas(){
    canvas.setAttribute('viewBox','0 0 '+doc.width+' '+doc.height);
    setZoom(zoom);
    const clip=svg('clipPath',{id:'vs-page'},svg('rect',{width:doc.width,height:doc.height}));
    const drawing=fillDraft.active?{...doc,objects:doc.objects.map(fillDraft.view)}:doc;
    const content=svg('g',{id:'vector-artwork','clip-path':'url(#vs-page)'},...artwork(drawing));
    canvas.replaceChildren(svg('defs',{},clip),content);
    if(options.grid||options.gridSnap){
      const step=options.step;
      const pattern=svg('pattern',{id:'vs-grid',width:step,height:step,patternUnits:'userSpaceOnUse'},
        svg('path',{d:'M0 '+step+'V0H'+step,stroke:'#606baa','stroke-width':1/zoom,fill:'none'}));
      canvas.append(svg('defs',{},pattern),svg('rect',{width:doc.width,height:doc.height,fill:'url(#vs-grid)',
        opacity:Math.min(.48,step*zoom/30),'pointer-events':'none'}));
    }
    // Wider invisible strokes are for picking thin paths only, never for export.
    for(const node of content.querySelectorAll('[data-id]>polyline,[data-id]>path[fill="none"]')){
      const hit=svg(node.localName,{[node.localName==='path'?'d':'points']:node.getAttribute(node.localName==='path'?'d':'points'),
        fill:'none',stroke:'transparent','stroke-width':(coarse.matches?24:10)/zoom,'data-pick':''});
      node.before(hit);
    }
    const locked=new Set(doc.objects.filter(object=>!selectable(object)).map(object=>object.id));
    for(const node of canvas.querySelectorAll('[data-id]'))if(locked.has(node.dataset.id))node.setAttribute('data-canvas-locked','');
    const items=selected(),box=combined(items),overlay=svg('g',{'data-selection':'true'});
    const unit=1/zoom;
    if(box&&(items.length!==1||tool!=='select'))overlay.append(svg('rect',{x:box.x,y:box.y,width:box.w,height:box.h,fill:'none',stroke:'#6552db',
      'stroke-width':unit,'stroke-dasharray':5*unit+' '+3*unit,'pointer-events':'none'}));
    if(items.length===1){
      const object=items[0],{w,h}=object;
      const group=svg('g',{transform:objectTransform(object)});
      if((tool==='nodes'||tool==='add-node')&&hasNodes(object)){
        const path=contour({...object}),curve=path.type==='curve',last=path.points.length-1,anchors=[];
        const owner=index=>{
          if(!curve)return index;
          const remainder=index%3;
          const anchor=remainder===1?index-1:remainder===2?index+1:index;
          return path.closed&&anchor===last?0:anchor;
        };
        if(activeNode!==null&&path.points[activeNode]){
          const index=owner(activeNode),step=curve?3:1;
          const start=index===last&&path.type!=='polygon'?last-step:index;
          const points=curve?path.points.slice(start,start+4):[path.points[start],path.points[(start+1)%path.points.length]];
          const coords=points.map(([x,y])=>x*w+' '+y*h);
          group.append(svg('path',{d:'M'+coords[0]+(curve?' C':' L')+coords.slice(1).join(' '),
            fill:'none',stroke:'#08778a','stroke-width':3*unit,'stroke-dasharray':4*unit+' '+3*unit,'pointer-events':'none'}));
        }
        path.points.forEach(([x,y],index)=>{
          if(curve&&path.closed&&index===last)return;
          const control=curve&&index%3!==0;
          if(control){
            if(activeNode===null||owner(index)!==owner(activeNode))return;
            const [ax,ay]=path.points[owner(index)];
            group.append(svg('line',{x1:ax*w,y1:ay*h,x2:x*w,y2:y*h,stroke:'#e18745','stroke-width':unit,'pointer-events':'none'}));
          }
          const size=(control?6:coarse.matches?10:8)*unit,marked=markedNode?.id===object.id&&markedNode.index===index;
          if(marked)group.append(svg('circle',{cx:x*w,cy:y*h,r:12*unit,fill:'none',
            stroke:'#ce7c20','stroke-width':2.5*unit,'pointer-events':'none'}));
          const handle=svg(control?'circle':'rect',{
            ...(control?{cx:x*w,cy:y*h,r:size}:{x:x*w-size,y:y*h-size,width:size*2,height:size*2,rx:2*unit}),
            fill:nodeSelection.has(index)?'#c5f277':control?'#f2c46d':'#ffffff',
            stroke:'#6350dc','stroke-width':2*unit,'data-handle':'node','data-node':index,
            'data-node-kind':control?'tangent':'anchor','pointer-events':tool==='add-node'?'none':'all'});
          if(control)group.append(handle);else anchors.push(handle);
        });
        group.append(...anchors);
      }else if(tool==='gradient'&&editingPaint){
        const {x1,y1,x2,y2}=paintVector(fillDraft.view(object),editingPaint);
        group.append(svg('line',{x1:x1*w,y1:y1*h,x2:x2*w,y2:y2*h,stroke:'#402299','stroke-width':2*unit,'pointer-events':'none'}));
        for(const [index,x,y] of [[1,x1,y1],[2,x2,y2]])group.append(svg('circle',{
          cx:x*w,cy:y*h,r:11*unit,fill:'#f8d96b',stroke:'#402299','stroke-width':2*unit,
          'data-handle':'gradient','data-paint':editingPaint,'data-endpoint':index
        }));
      }else if(tool==='select'){
        const min=(coarse.matches?74:38)*unit;
        const x0=Math.min(0,(w-min)/2),y0=Math.min(0,(h-min)/2);
        const tint='#7652e5',size=(coarse.matches?11:8)*unit;
        group.append(svg('rect',{x:x0,y:y0,width:w-2*x0,height:h-2*y0,fill:'none',stroke:tint,
          'stroke-width':1.4*unit,'stroke-dasharray':x0||y0?4*unit+' '+3*unit:null,'pointer-events':'none'}));
        const rotation=y0-(coarse.matches?36:26)*unit;
        group.append(svg('line',{x1:w/2,y1:y0,x2:w/2,y2:rotation,stroke:tint,'stroke-width':unit,'pointer-events':'none'}),
          svg('circle',{cx:w/2,cy:rotation,r:size*.85,fill:'#fff',stroke:tint,'stroke-width':1.7*unit,'data-handle':'rotate'}));
        for(const edge of ['nw','n','ne','w','e','sw','s','se']){
          const x=edge.includes('w')?x0:edge.includes('e')?w-x0:w/2;
          const y=edge.includes('n')?y0:edge.includes('s')?h-y0:h/2;
          group.append(svg('rect',{x:x-size/2,y:y-size/2,width:size,height:size,rx:1.5*unit,fill:'#fff',
            stroke:tint,'stroke-width':1.6*unit,'data-handle':'resize','data-edge':edge}));
        }
      }
      overlay.append(group);
    }
    for(const [axis,v] of Object.entries(gestures?.guides()??{})){
      const coords=axis==='x'?{x1:v,x2:v,y1:0,y2:doc.height}:{y1:v,y2:v,x1:0,x2:doc.width};
      overlay.append(svg('line',{...coords,stroke:'#e43888','stroke-width':unit,'pointer-events':'none'}));
    }
    canvas.append(overlay);gestures?.paintPreview();
  }
  function render(full=true){
    if(fillDraft.active&&!fillDraft.matches(fillTargets())){
      fillDraft.cancel();
      if(editingPaint==='fill')setTool('select');
      full=true;
    }
    renderCanvas();
    if(!full)return;
    pathChanged(gestures?.hasPath());
    const items=selected();
    selectionLabel.textContent=items.length===1?items[0].label:items.length?'Вибрано: '+items.length:layer().name;
    formats.sync();quickStyle.sync();syncFillActions();syncGeometry();pageFields();syncNodeControls(items);
    if(panelTab==='layers'&&!panel.hidden)renderLayers();
    toolHint.textContent=[toolChoices.find(([key])=>key===tool)?.[1]??(tool==='add-node'?'Додати вузол':'Напрям градієнта'),
      items.length?selectionLabel.textContent:doc.width+' × '+doc.height+' px'].join(' · ');
    for(const b of nudgeRow.querySelectorAll('button'))b.disabled=!items.length;
    focusButton.disabled=!items.length;pasteLook.disabled=!copiedStyle||!items.length;
    host.classList.toggle('vs-selected',!!items.length);
    host.classList.toggle('vs-nodes',tool==='nodes'||tool==='add-node');
  }
  function travel(direction,refresh=true){
    if(busy)return;
    if(fillDraft.active){finishFill(false);return;}
    if(gestures.hasPath()){if(direction==='undo')gestures.undoPoint();return;}
    gestures.interrupt();
    const source=direction==='undo'?undo:redo,other=direction==='undo'?redo:undo;
    if(!source.length)return;
    const next=source.pop(),previous=clone(doc);
    historyNames.set(previous,historyNames.get(next));other.push(previous);doc=next;layerId=layer().id;
    if(doc.width!==previous.width||doc.height!==previous.height)fit();
    committed=clone(doc);selectedIds.clear();clearNodes();markedNode=undefined;autosave.change();if(refresh)render();
  }

  const selectionLabel=el('p',{className:'vector-selection-label'});
  const panelBodies=new Map(),panelButtons=[];
  const phoneLayout=window.matchMedia('(max-width:760px), (pointer:coarse) and (max-width:1024px)');
  let mobilePanelOpen=false,desktopPanelOpen=true;
  const panel=el('aside',{className:'vector-inspector',id:'vector-inspector','aria-label':'Властивості малюнка'});
  const panelContent=el('div',{className:'vector-panel-content'});
  function syncPanel(){
    const phone=phoneLayout.matches;
    panel.hidden=!(phone?mobilePanelOpen:desktopPanelOpen);
    host.classList.toggle('vector-panel-open',phone&&mobilePanelOpen);
    host.classList.toggle('vector-inspector-hidden',!phone&&!desktopPanelOpen);
    const body=panelBodies.get(panelTab);
    if(!panel.hidden&&panelTab==='layers')renderLayers();
    if(!panel.hidden&&panelContent.firstElementChild!==body){
      panelContent.replaceChildren(body);
      panelContent.scrollTop=0;
    }
    for(const [id,control,mobile] of panelButtons){
      const active=id===panelTab&&(!mobile||mobilePanelOpen);
      control.setAttribute('aria-pressed',String(active));
      if(mobile)control.setAttribute('aria-expanded',String(active));
    }
    inspectorToggle.setAttribute('aria-pressed',String(!desktopPanelOpen));
    inspectorToggle.setAttribute('aria-expanded',String(desktopPanelOpen));
  }
  function openPanel(tab,show=true){
    const returnFocus=phoneLayout.matches&&!show&&panel.contains(document.activeElement);
    if(show&&tab!=='style'&&!endPath())return;
    panelTab=tab;
    if(phoneLayout.matches)mobilePanelOpen=show;
    else if(show)desktopPanelOpen=true;
    syncPanel();
    if(returnFocus)panelButtons.find(([id,,mobile])=>id===tab&&mobile)[1].focus({preventScroll:true});
  }
  function switchPanelLayout(){
    mobilePanelOpen=false;
    syncPanel();syncToolButtons();
  }
  const phoneNav=el('div',{className:'vector-mobile-tabs','aria-label':'Панелі'});
  const panelNav=el('div',{className:'vector-panel-tabs'});
  const closePanel=()=>openPanel(panelTab,false);
  for(const [id,label] of [['style','Стиль'],['actions','Дії'],['layers','Шари'],['page','Полотно']]){
    for(const target of [panelNav,phoneNav]){
      const mobile=target===phoneNav;
      const control=button(label,()=>openPanel(id,!(mobile&&mobilePanelOpen&&panelTab===id)),{'aria-controls':panel.id});
      panelButtons.push([id,control,mobile]);target.append(control);
    }
  }
  function fillTargets(){
    const items=selected();
    return items.length?items:[defaults];
  }
  function previewFill(action){
    if(disposed||busy)return;
    gestures.interrupt();
    const targets=fillTargets();
    if(targets.every(o=>o.type==='line'&&o.points.length===2)){
      notify('Пряма не має площі для заливки. Її колір змінюється у «Контурі».');
      formats.sync();quickStyle.sync();return;
    }
    fillDraft.edit(targets,action);
    if(editingPaint==='fill'&&!['linear','radial'].includes(fillDraft.view(targets[0]).fillMode))setTool('select');
    render();
  }
  function finishFill(apply){
    if(!fillDraft.active||busy)return;
    gestures.interrupt();
    if(editingPaint==='fill'||tool==='eyedropper')setTool('select');
    if(apply){
      const targets=fillTargets();
      if(fillDraft.matches(targets)){
        const first=fillDraft.view(targets[0]);
        if(first.fillMode==='solid')quickStyle.remember(first.fill);
        change(()=>fillDraft.apply(targets));
      }
    }else{
      fillDraft.cancel();render();
    }
    canvas.focus({preventScroll:true});
  }
  const fillLabel=el('span',{className:'vs-fill-label'});
  const chipId=uid();
  const fillChip=svg('svg',{class:'vs-fill-chip',viewBox:'0 0 32 32','aria-hidden':'true'});
  const fillActions=el('div',{className:'vs-fill-actions',hidden:true,role:'group','aria-label':'Підтвердження заливки'},
    el('div',{className:'vs-fill-preview',role:'status'},fillChip,
      el('div',{},fillLabel,el('small',{},'Перегляд'))),
    button('Скасувати',()=>finishFill(false)),
    button('Застосувати',()=>finishFill(true),{className:'primary'}));
  function syncFillActions(){
    fillActions.hidden=!fillDraft.active;
    host.classList.toggle('vs-fill-pending',fillDraft.active);
    syncStatus();
    if(!fillDraft.active)return;
    const targets=fillTargets(),first=fillDraft.view(targets[0]);
    fillLabel.textContent=targets[0]===defaults?'Нові фігури':targets.length>1?'Заливка × '+targets.length:'Заливка';
    const sample={...fillDraft.get(first.id),id:chipId,type:'rect',x:0,y:0,w:32,h:32,angle:0,stroke:'none'};
    fillChip.replaceChildren(...artwork({transparent:true,objects:[sample]}));
    fillChip.classList.toggle('is-empty',first.fill==='none');
  }
  const formats=formatPanel({defaults,selected,change,fillDraft,previewFill,pickFill:()=>{
    activateTool('eyedropper');closePanel();canvas.focus({preventScroll:true});
    notify('Натисни потрібний колір на малюнку.');
  },editDirection:kind=>{
    if(!endPath())return;
    if(kind==='fill'){
      previewFill(()=>{});
      if(!fillDraft.active)return;
    }
    editingPaint=kind;setTool('gradient');closePanel();render();
  }});
  const quickStyle=styleTools({selected,defaults,change,fillDraft,previewFill,editText:()=>toText(selected()[0]),tool:()=>tool,openStyle:()=>openPanel('style')});
  formats.pane.prepend(quickStyle.panel);
  formats.pane.addEventListener('change',e=>{if(e.target.type==='color'&&!fillDraft.active)quickStyle.remember(e.target.value);});
  panelBodies.set('style',formats.pane);

  const fromSelection=(label,action)=>button(label,()=>change(()=>{
    const items=selected();
    if(!items.length)throw new Error('Спочатку вибери об’єкт.');
    action(items);
  }));
  function remove(objects){
    const ids=new Set(objects.map(object=>object.id));
    doc.objects=doc.objects.filter(object=>!ids.has(object.id));selectedIds.clear();clearNodes();
  }
  function paste(objects,sameLayer){
    if(!objects.length)throw new Error('Скопіюй об’єкт для вставлення.');
    if(!canDraw()&&!sameLayer)return;
    if(doc.objects.length+objects.length>LIMIT)throw new Error('Максимум '+LIMIT+' об’єктів.');
    const groups=new Map();
    const copies=objects.map(source=>{
      const object=clone(source);
      object.id=uid();object.x=Math.min(10000,object.x+18);object.y=Math.min(10000,object.y+18);
      if(object.group){if(!groups.has(object.group))groups.set(object.group,uid());object.group=groups.get(object.group);}
      if(!sameLayer)object.layer=layer().id;
      return object;
    });
    doc.objects.push(...copies);selectedIds=new Set(copies.map(object=>object.id));clearNodes();
  }
  function clip(mode){
    change(()=>{
      if(mode==='paste'){paste(clipboard,false);return;}
      const items=selected();
      if(!items.length)throw new Error('Спочатку вибери об’єкти.');
      clipboard=clone(items);
      if(mode==='cut')remove(items);else notify('Об’єкти скопійовано.');
    });
  }
  const geometry=new Map();
  function geometryField(key,label,type,attrs={}){
    const input=el('input',{type,...attrs,onChange:()=>{
      if(!input.validity.valid||input.value==='')return syncGeometry();
      change(()=>{
        const [object]=selected();
        if(!object)return;
        const value=type==='number'?Number(input.value):input.value;
        if(options.constrain&&(key==='w'||key==='h'))object[key==='w'?'h':'w']*=value/object[key];
        object[key]=value;
      });
    }});
    geometry.set(key,input);
    return el('label',{},label,input);
  }
  const coordinates=el('div',{className:'vs-coordinates vector-fields'});
  for(const axis of ['x','y']){
    const input=el('input',{type:'number',step:'any',min:-10000,max:10000,'aria-label':'Координата '+axis.toUpperCase(),onChange:()=>{
      const [object]=selected();
      if(!object||!input.value||!input.validity.valid)return syncGeometry();
      change(()=>{object[axis]=Number(input.value);});
    }});
    coordinates.append(field(axis.toUpperCase(),input));
  }
  formats.pane.prepend(coordinates);
  const editText=button('Текст…',()=>toText(selected()[0]));
  function syncGeometry(){
    const items=selected(),item=items.length===1?items[0]:undefined;
    for(const [key,input] of geometry){input.disabled=!item;input.value=item?(typeof item[key]==='number'?+item[key].toFixed(3):item[key]):'';}
    coordinates.hidden=!item;
    if(item)coordinates.querySelectorAll('input').forEach((input,i)=>{input.value=+item[i?'y':'x'].toFixed(3);});
    editText.disabled=item?.type!=='text';
  }
  const arrange=section('Вирівнювання і розподіл',actionRow(
    ...[['x',0,'Ліворуч'],['x',.5,'Центр ↔'],['x',1,'Праворуч'],['y',0,'Угорі'],['y',.5,'Центр ↕'],['y',1,'Унизу']]
      .map(([axis,amount,label])=>fromSelection(label,items=>alignSelection(items,axis,amount,doc)))),
    actionRow(...[['x',false,'Центри ↔'],['y',false,'Центри ↕'],['x',true,'Проміжки ↔'],['y',true,'Проміжки ↕']]
      .map(([axis,gaps,label])=>fromSelection(label,items=>distributeSelection(items,axis,gaps)))));
  const ordering=section('Порядок і групи',actionRow(
    ...[['top','На передній план'],['forward','На крок уперед'],['back','На крок назад'],['bottom','На задній план']]
      .map(([mode,label])=>fromSelection(label,items=>moveStack(doc,new Set(items.map(object=>object.id)),mode))),
    fromSelection('Згрупувати',items=>group(items,true)),
    fromSelection('Розгрупувати',items=>group(items,false))));
  function group(items,together){
    if(together){
      if(items.length<2)throw Error('Вибери щонайменше два об’єкти.');
      const id=uid();for(const o of items)o.group=id;
    }else{
      const ids=new Set(items.map(o=>o.group).filter(Boolean));
      for(const o of doc.objects)if(ids.has(o.group))o.group='';
    }
  }
  function copyStyle(){
    if(!selected().length)return notify('Спочатку вибери об’єкт.');
    copiedStyle=copyAppearance(selected()[0]);render();notify('Стиль скопійовано.');
  }
  function applyStyle(){
    if(fillPending())return;
    if(!copiedStyle||!selected().length)return notify('Скопіюй стиль і вибери об’єкт.');
    change(()=>{for(const o of selected()){
      for(const key of Object.keys(copyAppearance(o)))delete o[key];
      Object.assign(o,clone(copiedStyle));
    }});
  }
  const pasteLook=button('Вставити стиль',applyStyle);
  const booleanActions=section('Операції з контурами',
    el('small',{},'Вибери дві або більше фігур. Різниця вирізає верхні фігури з нижньої.'),
    actionRow(...Object.entries(operations).map(([op,title])=>fromSelection(title,items=>{
      const answers=combinePaths(doc,items,op);
      if(doc.objects.length-items.length+answers.length>LIMIT)throw Error('Забагато окремих частин.');
      const ids=new Set(items.map(o=>o.id));
      const first=doc.objects.findIndex(o=>ids.has(o.id)&&o.layer===answers[0].layer);
      remove(items);doc.objects.splice(Math.min(first,doc.objects.length),0,...answers);
      selectedIds=new Set(answers.map(o=>o.id));layerId=answers[0].layer;setTool('select');
    }))));
  function nudge(dx,dy){
    if(!selected().length)return;
    change(()=>{
      const [o]=selected(),index=activeNode;
      if(tool==='nodes'&&index!==null&&hasNodes(o)){
        const path=contour(o),p=path.points[index];if(!p)return;
        const a=-o.angle*Math.PI/180,c=Math.cos(a),s=Math.sin(a);
        moveNode(o,index,{x:p[0]*o.w+(dx*c-dy*s)*(o.flipX?-1:1),y:p[1]*o.h+(dx*s+dy*c)*(o.flipY?-1:1)});
      }else for(const item of selected()){item.x+=dx;item.y+=dy;}
    });
  }
  const nudgeRow=el('div',{className:'vs-nudge'},el('small',{},'1 px'),
    ...[['Left','Ліворуч',-1,0],['Up','Угору',0,-1],['Down','Униз',0,1],['Right','Праворуч',1,0]]
      .map(([mark,title,dx,dy])=>icon('Arrow'+mark,title+' на 1 px',()=>nudge(dx,dy))));
  function nodeAction(key,label,title,action){
    return nodeButton(key,label,title,()=>change(()=>{
      const [object]=selected();
      action(contour(object));
    }));
  }
  function toggleNodeInsertion(){
    if(tool==='add-node'){setTool('nodes');render();return;}
    const items=selected();
    if(items.length!==1||!hasNodes(items[0])){notify('Вибери одну фігуру.');return;}
    gestures.interrupt();setTool('add-node');closePanel();render();
  }
  const addNode=nodeButton('node-add','Додати','Додати вузол на контурі',toggleNodeInsertion);
  const deleteNode=nodeAction('node-delete','Видалити','Видалити вибраний вузол',object=>{
    setNode(removeNodes(object,nodeSelection));
  });
  const nodeTypeButtons=new Map([['corner','Кут','Кутовий вузол'],['smooth','Плавний','Гладкий вузол'],
    ['symmetric','Симетрія','Симетричний вузол']].map(([type,label,title])=>[type,
    nodeAction('node-'+type,label,title,object=>setNode(setNodeType(object,activeNode,type)))]));
  const straight=nodeAction('segment-line','Пряма','Зробити підсвічений сегмент прямим',
    object=>setNode(setSegmentType(object,activeNode,false)));
  const curved=nodeAction('segment-curve','Крива','Зігнути підсвічений сегмент',
    object=>setNode(setSegmentType(object,activeNode,true)));
  const [splitNode,splitSegment]=[[false,'node-split','Розірвати у вузлі'],[true,'segment-split','Розірвати на сегменті']]
    .map(([segment,key,label])=>nodeAction(key,label,label,object=>{
      const extra=splitPath(object,activeNode,segment);
      if(extra){if(doc.objects.length>=LIMIT)throw new Error('Досягнуто межі об’єктів.');doc.objects.push(extra);}
      clearNodes();
    }));
  const markEnd=nodeButton('node-mark','Позначити кінець','Позначити перший кінець контуру',()=>{
    markedNode={id:selected()[0].id,index:activeNode};render();
  });
  const firstEndpoint=object=>{
    if(markedNode){
      const first=doc.objects.find(item=>item.id===markedNode.id&&selectable(item));
      return {first,index:markedNode.index};
    }
    return {first:object,index:[...nodeSelection].find(index=>index!==activeNode&&isEndpoint(object,index))};
  };
  const [joinNodes,mergeNodes]=[[false,'node-join','З’єднати відрізком'],[true,'node-merge','Об’єднати кінці']]
    .map(([merge,key,label])=>nodeAction(key,label,label,object=>{
      const {first,index}=firstEndpoint(object);
      joinPath(first,index,object,activeNode,merge);
      if(first!==object)doc.objects=doc.objects.filter(item=>item.id!==object.id);
      selectedIds=new Set([first.id]);markedNode=undefined;clearNodes();
    }));
  const moreSummary=el('summary',{className:'vector-node-button'},nodeCaption('node-more','Ще'));
  const nodeMore=el('details',{className:'vector-node-more'},moreSummary,
    el('div',{className:'vector-node-menu'},splitNode,splitSegment,markEnd,joinNodes,mergeNodes));
  nodeMore.addEventListener('click',event=>{
    if(event.target.closest('button')){nodeMore.open=false;moreSummary.focus({preventScroll:true});}
  });
  const nodeHint=el('span',{className:'vector-node-hint','aria-live':'polite'});
  const nodeControls=el('div',{className:'vector-node-controls',hidden:true,'aria-label':'Редагування вузлів'},
    el('div',{className:'vector-node-buttons',role:'toolbar','aria-label':'Дії з вузлами'},
      addNode,deleteNode,...nodeTypeButtons.values(),straight,curved,nodeMore),nodeHint);
  function syncNodeControls(items){
    const editing=tool==='nodes'||tool==='add-node';
    const object=items.length===1&&hasNodes(items[0])?items[0]:null;

    nodeControls.hidden=!editing;
    if(!editing){nodeMore.open=false;return;}
    const path=object?contour({...object}):null;
    const curve=path?.type==='curve';
    const anchor=activeNode!==null&&Boolean(path?.points[activeNode])&&(!curve||activeNode%3===0);
    const canUseNode=anchor&&tool!=='add-node';
    addNode.disabled=!object;
    addNode.setAttribute('aria-pressed',String(tool==='add-node'));
    const error=path&&nodeSelection.size?nodeRemovalError(path,nodeSelection):null;
    deleteNode.disabled=!canUseNode||!!error;
    deleteNode.title=error||(nodeSelection.size>1?'Видалити вибрані вузли':'Видалити вибраний вузол');
    deleteNode.setAttribute('aria-label',deleteNode.title);
    const nodeType=curve?path.nodeTypes?.[activeNode/3]??'corner':'corner';
    for(const [type,control] of nodeTypeButtons){
      control.disabled=!canUseNode;control.setAttribute('aria-pressed',String(canUseNode&&type===nodeType));
    }
    straight.disabled=curved.disabled=!canUseNode;
    const end=canUseNode&&isEndpoint(path,activeNode);
    splitNode.disabled=!canUseNode||end;
    splitSegment.disabled=!canUseNode||path.points.length<=(curve?4:2);
    markEnd.disabled=!end;
    const {first,index}=firstEndpoint(object);
    const canJoin=end&&isEndpoint(first,index)&&(first!==object||index!==activeNode);
    joinNodes.disabled=!canJoin;
    mergeNodes.disabled=!canJoin||(first===object&&path.points.length<=(curve?4:2));
    const hint=tool==='add-node'?'Торкнися контуру, щоб додати вузол.':
      markedNode?'Перший кінець позначено. Вибери другий.':
      object?'Торкнися вузла або перетягни його.':'Торкнися фігури, щоб побачити вузли.';
    if(nodeHint.textContent!==hint)nodeHint.textContent=hint;
  }
  const objectActions=el('div',{},nudgeRow,actionRow(button('Копіювати',()=>clip('copy')),button('Вирізати',()=>clip('cut')),
    button('Вставити',()=>clip('paste')),fromSelection('Дублювати',items=>paste(items,true)),fromSelection('Видалити',remove),editText),
    section('Розмір і положення',el('div',{className:'vector-fields'},
      geometryField('x','X','number',{min:-10000,max:10000,step:'any'}),geometryField('y','Y','number',{min:-10000,max:10000,step:'any'}),
      geometryField('w','Ширина','number',{min:1,max:10000,step:'any'}),geometryField('h','Висота','number',{min:1,max:10000,step:'any'}),
      geometryField('angle','Кут','number',{min:-360,max:360,step:'any'}),geometryField('label','Назва','text',{maxlength:80})),
      actionRow(fromSelection('Віддзеркалити ↔',items=>reflectSelection(items,'x')),fromSelection('Віддзеркалити ↕',items=>reflectSelection(items,'y')))),
    arrange,ordering,booleanActions,actionRow(button('Копіювати стиль',copyStyle),pasteLook),actionRow(fromSelection(nodeCaption('contour','У контур'),items=>{
      for(const object of items)contour(object,true);
      clearNodes();setTool('nodes');closePanel();
    })));
  panelBodies.set('actions',objectActions);

  const layerList=el('div',{className:'vector-layer-list'}),objectsList=el('div',{className:'vector-layers'});
  const layerName=el('input',{'aria-label':'Назва шару',maxlength:80,onChange:()=>change(()=>{
    if(layerName.value.trim())layer().name=layerName.value.trim();
  })});
  const layerOpacity=el('input',{type:'range',min:0,max:100,step:1,'aria-label':'Непрозорість шару',
    onChange:()=>change(()=>{layer().opacity=Number(layerOpacity.value)/100;})});
  function replaceLayer(index){
    change(()=>{
      const current=doc.layers.indexOf(layer()),next=current+index;
      if(next<0||next>=doc.layers.length)return;
      [doc.layers[current],doc.layers[next]]=[doc.layers[next],doc.layers[current]];
    });
  }
  function pickObject(object,focus=false){
    if(!endPath())return;
    setTool('select');select(object.id,false,focus);render();
    canvas.focus({preventScroll:true});
    if(focus)focusSelection();
  }
  function renderLayers(){
    const current=layer();
    layerName.value=current.name;layerOpacity.value=Math.round(current.opacity*100);
    layerList.replaceChildren(...[...doc.layers].reverse().map(item=>el('div',{
      className:'vector-layer'+(item.id===current.id?' is-selected':'')},
      button([toolSymbol(item.image?'Image':'Layers'),el('span',{},item.name)],()=>{layerId=item.id;render();},{className:'vector-layer-name','aria-pressed':item.id===current.id}),
      icon(item.hidden?'EyeOff':'Eye',item.hidden?'Показати шар':'Сховати шар',()=>change(()=>{item.hidden=!item.hidden;})),
      icon(item.locked?'Lock':'LockOpen',item.locked?'Розблокувати шар':'Заблокувати шар',()=>change(()=>{item.locked=!item.locked;})))));
    objectsList.replaceChildren(...doc.objects.filter(object=>object.layer===current.id).reverse().map(object=>el('div',
      {className:'vector-layer'+(selectedIds.has(object.id)?' is-selected':'')},
      el('input',{type:'checkbox',checked:selectedIds.has(object.id),disabled:!selectable(object),'aria-label':'Вибрати '+object.label,
        onChange:()=>{setTool('select');select(object.id,true);render();canvas.focus({preventScroll:true});}}),
      button([swatchPreview(object),el('span',{},object.label)],()=>pickObject(object),{className:'vector-layer-name',disabled:!selectable(object),title:object.label}),
      icon('ScanSearch','Наблизити · '+object.label,()=>pickObject(object,true),{disabled:!selectable(object)}),
      icon(object.hidden?'EyeOff':'Eye',object.hidden?'Показати об’єкт':'Сховати об’єкт',()=>change(()=>{object.hidden=!object.hidden;})),
      icon(object.locked?'Lock':'LockOpen',object.locked?'Розблокувати об’єкт':'Заблокувати об’єкт',()=>change(()=>{object.locked=!object.locked;})))));
  }
  const objectsPane=section('Об’єкти шару',objectsList);
  objectsPane.open=true;
  panelBodies.set('layers',el('div',{},layerList,objectsPane,el('div',{className:'vector-fields'},
    el('label',{},'Назва',layerName),el('label',{},'Непрозорість',layerOpacity)),
    actionRow(button('Шар',()=>change(()=>{
      if(doc.layers.length>=MAX_LAYERS)throw new Error('Максимум '+MAX_LAYERS+' шарів.');
      layerId=uid();doc.layers.push({id:layerId,name:'Векторний шар '+(doc.layers.length+1),hidden:false,locked:false,opacity:1});
      selectedIds.clear();
    })),button('Вище',()=>replaceLayer(1)),button('Нижче',()=>replaceLayer(-1)),
    fromSelection('Перенести вибране сюди',items=>{if(canDraw())for(const object of items)object.layer=layer().id;}),
    button('Видалити шар',()=>change(()=>{
      if(doc.layers.length===1)throw new Error('Залиш хоча б один шар.');
      if(doc.objects.some(object=>object.layer===layerId)&&!confirm('Видалити шар разом з об’єктами?'))return;
      doc.objects=doc.objects.filter(object=>object.layer!==layerId);
      doc.layers=doc.layers.filter(item=>item.id!==layerId);
      layerId=layer().id;selectedIds.clear();clearNodes();
    })))));

  const pageW=el('input',{type:'number',min:160,max:2400,'aria-label':'Ширина полотна'}),
    pageH=el('input',{type:'number',min:160,max:2400,'aria-label':'Висота полотна'});
  const background=el('input',{type:'color','aria-label':'Колір фону',onChange:()=>change(()=>{doc.background=background.value;})});
  const transparent=el('input',{type:'checkbox','aria-label':'Прозорий фон',onChange:()=>change(()=>{doc.transparent=transparent.checked;})});
  const pagePanel=el('div',{});
  function pageFields(){template.value=String(presets.findIndex(([,w,h])=>w===doc.width&&h===doc.height));if(template.selectedIndex<0)template.value='';pageW.value=doc.width;pageH.value=doc.height;background.value=doc.background==='none'?'#ffffff':doc.background;transparent.checked=doc.transparent;}
  const undoButton=icon('Undo2','Скасувати дію',()=>travel('undo')),redoButton=icon('Redo2','Повторити дію',()=>travel('redo'));
  const gridStep=el('input',{type:'number',value:options.step,min:2,max:500,'aria-label':'Крок сітки, px',
    onChange:()=>{
      if(gridStep.value&&gridStep.validity.valid){options.step=+gridStep.value;renderCanvas();}
      else gridStep.value=options.step;
    }});
  const presets=[['А4 · книжкова',794,1123],['А4 · альбомна',1123,794],['Квадрат',1080,1080],
    ['Листівка',1200,800],['Логотип',512,512],['Класичне',960,640]];
  const template=el('select',{'aria-label':'Шаблон полотна',onChange:()=>{
    const preset=presets[Number(template.value)];
    if(template.value!==''&&preset){pageW.value=preset[1];pageH.value=preset[2];}
  }},el('option',{value:''},'Власний розмір'),...presets.map(([name,w,h],i)=>el('option',{value:i},name+' · '+w+' × '+h)));
  pagePanel.append(field('Шаблон полотна',template),el('div',{className:'vector-fields'},el('label',{},'Ширина',pageW),el('label',{},'Висота',pageH),
    el('label',{},'Колір фону',background),el('label',{},'Прозорий фон',transparent)),
    button('Застосувати',()=>change(()=>{
      if(!pageW.value||!pageH.value||!pageW.validity.valid||!pageH.validity.valid)throw new Error('Розмір полотна від 160 до 2400 пікселів.');
      doc.width=Number(pageW.value);doc.height=Number(pageH.value);fit();
    })));
  pagePanel.append(section('Сітка й напрямні',field('Крок сітки, px',gridStep),actionRow(
    option('grid','Grid3X3','Сітка',true),option('gridSnap','Grid3X3','Прив’язка до сітки',true),
    option('snap','Magnet','Прив’язка до об’єктів',true))));
  pagePanel.lastChild.open=true;
  panelBodies.set('page',pagePanel);
  panel.append(el('header',{className:'vector-panel-header'},selectionLabel,icon('X','Закрити панель',closePanel,{className:'vector-panel-close'})),
    panelNav,panelContent);
  function reset(next,stored,filename,position){
    doc=next;committed=clone(doc);record=stored;name.value=filename;
    layerId=doc.layers.some(item=>item.id===position?.layerId)?position.layerId:doc.layers[0].id;
    selectedIds.clear();clearNodes();markedNode=undefined;undo=[];redo=[];setTool('select');
    if(Number.isFinite(position?.zoom)&&position.fit!==true){autoFit=false;setZoom(position.zoom);centerView(position.centerX,position.centerY);}
    else fit();
    if(stored)rememberWork?.(stored,{position:getPosition()});else autosave.change();
  }
  const input=el('input',{type:'file',accept:'.svg,image/svg+xml',hidden:true,onChange:()=>{
    const file=input.files[0];input.value='';
    if(file)run(async()=>reset(await parseProject(file),undefined,file.name));
  }});
  const imageInput=el('input',{type:'file',accept:'.png,.jpg,.jpeg,.gif,.bmp,.webp',hidden:true,onChange:()=>{
    const file=imageInput.files[0];imageInput.value='';
    if(!file)return;
    run(async()=>{
      if(doc.layers.length>=MAX_LAYERS||file.size>20000000)throw new Error('Зменш файл до 20 МБ або звільни місце для шару.');
      const url=URL.createObjectURL(file);
      try{
        const bitmap=new Image();
        await new Promise((resolve,reject)=>{
          bitmap.onload=resolve;bitmap.onerror=()=>reject(new Error('Не вдалося прочитати зображення.'));bitmap.src=url;
        });
        if(bitmap.naturalWidth*bitmap.naturalHeight>30000000)throw new Error('Зменш зображення перед імпортуванням.');
        const surface=document.createElement('canvas');
        const scale=Math.min(1,doc.width/bitmap.naturalWidth,doc.height/bitmap.naturalHeight);
        surface.width=Math.max(1,Math.round(bitmap.naturalWidth*scale));
        surface.height=Math.max(1,Math.round(bitmap.naturalHeight*scale));
        surface.getContext('2d').drawImage(bitmap,0,0,surface.width,surface.height);
        const image=surface.toDataURL('image/png');
        const before=clone(doc);
        doc.layers.unshift({id:uid(),name:safeName(file.name).slice(0,80)||'Растрове тло',opacity:1,hidden:false,locked:false,image});
        commit(before);
      }finally{URL.revokeObjectURL(url);}
    });
  }});
  const save=()=>run(async()=>{if(!record&&!autosave.dirty())autosave.change();await autosave.flush();},{flush:false});
  function exportFile(){
    if(fillPending()||!endPath())return;
    try{exportDrawing(host,doc,filename());}catch(error){notify(error.message);}
  }
  function showHistory(){
    if(fillPending()||!endPath())return;
    const current=undo.length;
    const entries=['Початок історії',...undo.map(o=>historyNames.get(o)),...redo.slice().reverse().map(o=>historyNames.get(o))];
    const list=el('div',{className:'vs-history'});
    const box=dialog(host,'Історія змін',list);
    entries.forEach((title,i)=>list.append(labeled(i===current?'Check':i<current?'Undo2':'Redo2',i+' · '+title,()=>{
      box.close();
      for(let n=0;n<Math.abs(current-i);n++)travel(current>i?'undo':'redo',false);
      render();fit();
    },{'aria-pressed':String(i===current)})));
    list.children[current].scrollIntoView({block:'nearest'});
  }
  const github=location.protocol==='https:'&&location.hostname.endsWith('.github.io');
  const theme=icon('Moon','Змінити тему',()=>applyTheme(host.dataset.theme!=='dark'),{className:'vs-theme'});
  function applyTheme(dark){
    host.dataset.theme=dark?'dark':'light';theme.replaceChildren(toolSymbol(dark?'Sun':'Moon'));
    theme.title=dark?'Світла тема':'Темна тема';theme.setAttribute('aria-label',theme.title);prefs.set('dark',dark);
  }
  applyTheme(prefs.get('dark',false));
  function setFull(value){
    fullscreen=value;host.classList.toggle('vs-full',value);
    fullBtn.setAttribute('aria-pressed',String(value));fullBtn.replaceChildren(toolSymbol(value?'Minimize':'Maximize'));
    fullBtn.title=value?'Повернути панелі':'На весь екран';fullBtn.setAttribute('aria-label',fullBtn.title);
    if(!value&&document.fullscreenElement===host)document.exitFullscreen?.().catch(()=>{});
    if(value){closeMenus();closePanel();host.requestFullscreen?.().catch(()=>{});}
  }
  const fullBtn=icon('Maximize','На весь екран',()=>setFull(!fullscreen),{className:'vs-full-button'});
  host.addEventListener('fullscreenchange',()=>{if(!document.fullscreenElement&&fullscreen)setFull(false);});
  const menuBox=el('div',{className:'vector-file-actions'},
    button('Новий',()=>run(()=>reset(blank(),undefined,'Мій малюнок.svg'))),
    button('Відкрити SVG',()=>input.click()),button('Растрове зображення як шар',()=>imageInput.click()),
    button('Зберегти',save),button('Історія змін',showHistory),
    button('Експорт SVG',()=>run(()=>download(serialize(doc),filename()),{flush:false})),
    button('Експорт шару SVG',()=>run(()=>{
      const item=layer(),title=safeName(item.name)||'Шар';
      download(serialize({...doc,transparent:true,layers:[item],objects:doc.objects.filter(object=>object.layer===item.id)}),title+'.svg');
    },{flush:false})),
    button('Експорт PNG',exportFile),github?button('Поділитися',exportFile):null,
    labeled('Maximize','На весь екран',()=>setFull(!fullscreen)),
    labeled('Moon','Світла або темна тема',()=>theme.click()),
    labeled('CircleHelp','Керування й клавіші',showHelp),
    href([toolSymbol('raster'),'Растровий редактор'],'#editor/raster'));
  const fileMenu=el('details',{className:'vector-file-menu'},el('summary',{'aria-label':'Файл',title:'Файл'},toolSymbol('Folder'),el('span',{},'Файл')),menuBox);
  fileMenu.addEventListener('click',event=>{if(event.target.closest('button,a'))fileMenu.open=false;});
  function showHelp(){
    dialog(host,'Керування й клавіші',...[
      'Коліщатко або два пальці змінюють масштаб. Пробіл і миша або два пальці пересувають полотно.',
      'F наближає вибране. 0 уміщує все полотно. 1 відновлює 100%.',
      'Дрібні деталі зручно знайти у «Шарах». Натисни лупу біля назви. Для точного зсуву об’єкта або вузла використовуй стрілки на вкладці «Дії».',
      'Унизу зліва на телефоні можна ввімкнути вибір кількох об’єктів, збереження пропорцій та закріплення інструмента.',
      'Правий клік або тривале натискання на об’єкт відкриває дії. Стрілки переміщують на 1 px, Shift і стрілки — на 10 px.',
      'V — вибір, N — вузли, R — прямокутник, E — еліпс, T — текст, B — Безьє, H — рука.',
      'Delete або Backspace видаляє вибрані об’єкти, а з вибраними вузлами — лише ці вузли. Під час малювання контуру видаляється остання точка.',
      'Shift зберігає пропорції. Alt тимчасово вимикає прив’язки. На телефоні закріпи пропорції кнопкою біля масштабу.',
      'Ctrl+D дублює, Ctrl+G групує, Ctrl+Shift+G розгруповує, Ctrl+Z скасовує дію або останню точку контуру.',
      'Вибери колір заливки та переглянь його на малюнку. Унизу натисни «Застосувати» або «Скасувати». Esc також скасовує перегляд. Без виділення колір діятиме для нових фігур.',
      'Shift і колір унизу змінюють контур. Для отворів у фігурі вибери два об’єкти й команду «Дії → Операції з контурами → Різниця».'
    ].map(text=>el('p',{},text)));
  }
  const inspectorToggle=icon('PanelRight','Сховати або показати властивості',()=>{
    desktopPanelOpen=!desktopPanelOpen;syncPanel();
  },{className:'vector-inspector-toggle','aria-pressed':'false','aria-expanded':'true','aria-controls':panel.id});
  const top=el('header',{className:'vector-topbar'},
    href(toolSymbol('ArrowLeft'),'#catalog',{'aria-label':'До каталогу',title:'До каталогу'}),
    fileMenu,name,status,guideFor(fileId),undoButton,redoButton,
    icon('History','Історія змін',showHistory,{className:'vs-history-open'}),theme,fullBtn,
    labeled('Download','Експорт',exportFile,{className:'vs-export primary'}),input,imageInput);
  name.addEventListener('input',()=>autosave.change());
  const focusButton=icon('ScanSearch','Наблизити вибране (F)',focusSelection,{className:'vs-focus'});
  const zoomBar=el('div',{className:'vector-zoom'},
    icon('Minus','Зменшити масштаб',()=>zoomAtCenter(zoom/1.25)),
    button(zoomLabel,()=>zoomAtCenter(1),{title:'Масштаб 100%','aria-label':'Масштаб 100%'}),
    icon('Plus','Збільшити масштаб',()=>zoomAtCenter(zoom*1.25)),
    icon('Scan','Умістити полотно',fit),focusButton);
  const precision=el('div',{className:'vs-precision'},multiple,constrain,pin,option('snap','Magnet','Прив’язка до об’єктів'),
    option('grid','Grid3X3','Сітка'),icon('CircleHelp','Керування й клавіші',showHelp),inspectorToggle);
  const bar=el('div',{className:'vs-bottom'},quickStyle.footer,toolHint,precision,zoomBar,fillActions);
  const workspace=el('div',{className:'vector-workspace'},nodeControls,viewport,pathActions);
  const menu=el('div',{className:'vs-context',hidden:true,'aria-label':'Дії з об’єктом'});
  const loupe=svg('svg',{class:'vs-loupe','aria-hidden':'true'},svg('use',{href:'#vector-artwork'}));
  loupe.append(svg('g',{fill:'none'},...['white','#5434cc'].map((stroke,i)=>
    svg('path',{stroke,'stroke-width':i ? .65 : 1.4,d:'M-5 0h3 M2 0h3 M0 -5v3 M0 2v3'}))));
  loupe.style.display='none';
  function showLoupe(p,e){
    if(!p||!coarse.matches&&e.pointerType!=='touch'){loupe.style.display='none';return;}
    const size=42/zoom;
    loupe.lastChild.setAttribute('transform','translate('+p.x+' '+p.y+') scale('+(1/zoom)+')');
    loupe.setAttribute('viewBox',[p.x-size/2,p.y-size/2,size,size].join(' '));
    const rect=host.getBoundingClientRect(),x=e.clientX-rect.x,y=e.clientY-rect.y;
    loupe.style.left=Math.max(3,Math.min(rect.width-111,x-54))+'px';
    loupe.style.top=(y>163?y-155:Math.min(rect.height-110,y+40))+'px';loupe.style.display='block';
  }
  function closeMenus(except){
    if(!fileMenu.contains(except))fileMenu.open=false;
    if(!nodeMore.contains(except))nodeMore.open=false;
    if(!moreTools.contains(except)&&!moreBtn.contains(except)){moreTools.hidden=true;moreBtn.setAttribute('aria-expanded','false');}
    if(!menu.contains(except))menu.hidden=true;
  }
  function contextMenu(x,y){
    closeMenus();
    const items=selected(),one=items.length===1?items[0]:null;
    const choices=[
      ['ScanSearch','Наблизити вибране',focusSelection,!!items.length],
      ['CopyPlus','Дублювати',()=>change(()=>paste(selected(),true)),!!items.length],
      ['Copy','Копіювати',()=>clip('copy'),!!items.length],['Clipboard','Вставити',()=>clip('paste'),!!clipboard.length],
      ['Paintbrush','Копіювати стиль',copyStyle,!!items.length],['PaintBucket','Вставити стиль',applyStyle,!!items.length&&!!copiedStyle],
      ['Group','Згрупувати',()=>change(()=>group(items,true)),items.length>1],['Ungroup','Розгрупувати',()=>change(()=>group(items,false)),items.some(o=>o.group)],
      ['nodes','Вузли',()=>activateTool('nodes'),hasNodes(one)],['Type','Редагувати текст',()=>toText(one),one?.type==='text'],
      ['Trash2','Видалити',()=>change(()=>remove(items)),!!items.length],['Scan','Виділити все',selectAll,true]
    ];
    menu.replaceChildren(...choices.filter(c=>c[3]).map(([mark,label,action])=>labeled(mark,label,()=>{closeMenus();action();})));
    menu.hidden=false;
    const r=host.getBoundingClientRect();
    menu.style.left=Math.max(4,Math.min(x-r.left,r.width-menu.offsetWidth-6))+'px';
    menu.style.top=Math.max(4,Math.min(y-r.top,r.height-menu.offsetHeight-6))+'px';
    menu.firstElementChild.focus({preventScroll:true});
  }
  function selectAll(){if(!endPath())return;setTool('select');selectArea(doc.objects.map(o=>o.id));render();}
  host.addEventListener('pointerdown',e=>{
    const dismiss=fileMenu.open||!moreTools.hidden||!menu.hidden||nodeMore.open;
    closeMenus(e.target);
    if(dismiss&&viewport.contains(e.target)){e.stopPropagation();e.preventDefault();}
  },true);
  host.append(top,tools,workspace,panel,phoneNav,bar,moreTools,menu,loupe);
  root.append(host);document.body.classList.add('vector-focus-mode');
  gestures=bindCanvas(canvas,viewport,{doc:()=>doc,tool:()=>tool,style:()=>({...defaults,layer:layer().id}),
    fillDraft,options,context:contextMenu,loupe:showLoupe,selected,select,selectArea,multiSelect:()=>multiSelect,canDraw,setTool,render,commit,zoom:()=>zoom,
    setNode,restore:value=>{doc=value;},blocked:()=>busy,notify,pathChanged,
    objectAdded:id=>toText(doc.objects.find(item=>item.id===id)),
    objectActivated:activateObject});
  navigation=bindNavigation(viewport,canvas,{current:()=>zoom,zoom:changeZoom,cancel:()=>gestures.interrupt(),
    blocked:()=>busy,drawing:()=>gestures.active(),pan:()=>tool==='hand',changed:()=>{autoFit=false;}});
  const setHeight=()=>host.style.setProperty('--vector-height',(window.visualViewport?.height||innerHeight)+'px');
  setHeight();window.addEventListener('resize',setHeight);window.visualViewport?.addEventListener('resize',setHeight);
  const viewportObserver=new ResizeObserver(()=>{
    cancelAnimationFrame(resizeFrame);
    resizeFrame=requestAnimationFrame(()=>{
      if(disposed||gestures.active()||navigation.active())return;
      if(autoFit)fit();
      else {
        // Keep the same drawing point centered as a panel opens, closes or changes sides.
        const position=getPosition();
        const dx=((viewSize?.w??viewport.clientWidth)-viewport.clientWidth)/2;
        const dy=((viewSize?.h??viewport.clientHeight)-viewport.clientHeight)/2;
        setZoom(zoom);centerView(position.centerX+dx/zoom,position.centerY+dy/zoom);
      }
    });
  });
  viewportObserver.observe(viewport);
  canvas.addEventListener('click',async event=>{
    if(tool!=='eyedropper'||busy||navigation.consumedClick())return;
    const matrix=canvas.getScreenCTM();
    if(!matrix)return;
    const point=new DOMPoint(event.clientX,event.clientY).matrixTransform(matrix.inverse()),snapshot=doc;
    try{
      const color=await sampleColor(snapshot,point);
      if(disposed||tool!=='eyedropper'||snapshot!==doc)return;
      if(!color){notify('У цій точці прозоре полотно.');return;}
      previewFill(o=>{o.fill=color;o.fillMode='solid';o.fillOpacity=1;});
    }catch(error){if(!disposed)notify(error.message);}
  });
  host.addEventListener('click',event=>{
    if(nodeMore.open&&!nodeMore.contains(event.target))nodeMore.open=false;
  });
  // Rebuilding the layers list or closing a popover can return focus to the page.
  // Keep deletion scoped to this editor, including that neutral focus state.
  function onEditKey(event){
    if(!['Delete','Backspace','Escape'].includes(event.key)||event.defaultPrevented||event.isComposing||
        busy||disposed||!host.isConnected||event.altKey||event.ctrlKey||event.metaKey)return;
    const target=event.target;
    if(!(target instanceof Element)||!host.contains(target)&&target!==root&&target!==document.body&&target!==document.documentElement)return;
    if(document.querySelector('dialog[open]'))return;
    if(event.key==='Escape'){
      if(fillDraft.active){event.preventDefault();finishFill(false);}
      return;
    }
    if(target.isContentEditable||target.closest('textarea,select,input:not([type=checkbox],[type=range],[type=color])'))return;
    if(!gestures.hasPath()&&!selected().length)return;
    event.preventDefault();
    if(event.repeat||gestures.active()||navigation.active())return;
    closeMenus();
    if(gestures.hasPath()){gestures.undoPoint();return;}
    if(tool==='add-node')return notify('Вимкни «Додати», щоб видаляти вузли.');
    if(tool==='nodes'&&activeNode!==null){
      if(deleteNode.disabled)return notify(deleteNode.title);
      deleteNode.click();
    }else change(()=>remove(selected()));
    canvas.focus({preventScroll:true});
  }
  window.addEventListener('keydown',onEditKey);
  host.addEventListener('keydown',event=>{
    if(event.key==='Escape'&&fillDraft.active)return;
    if(busy||event.defaultPrevented||event.target.closest('input,textarea,select,dialog'))return;
    const key=(/^Key[A-Z]$/.test(event.code)?event.code.slice(3):event.key).toLowerCase(),command=event.ctrlKey||event.metaKey;
    if(!event.altKey&&['+','=','-','0','1'].includes(key)){
      event.preventDefault();
      if(key==='0')fit();else zoomAtCenter(key==='1'?1:zoom*(key==='-'?1/1.25:1.25));
      return;
    }
    if(!command&&!event.altKey&&Object.hasOwn(shortcuts,key)){
      event.preventDefault();activateTool(shortcuts[key]);return;
    }
    if(!command&&!event.altKey&&key==='f'){event.preventDefault();focusSelection();return;}
    if(command&&['a','d','g'].includes(key)){
      event.preventDefault();if(event.repeat||!endPath())return;
      if(key==='a')selectAll();
      else if(key==='d'&&selected().length)change(()=>paste(selected(),true));
      else if(key==='g')change(()=>group(selected(),!event.shiftKey));
      return;
    }
    if(command&&key==='s'){event.preventDefault();save();}
    if(command&&key==='z'){event.preventDefault();travel(event.shiftKey?'redo':'undo');}
    if(command&&key==='y'){event.preventDefault();travel('redo');}
    if(command&&['c','x','v'].includes(key)){event.preventDefault();clip({c:'copy',x:'cut',v:'paste'}[key]);}
    if(event.key==='Escape'){
      if(fileMenu.open||!menu.hidden||!moreTools.hidden||nodeMore.open){
        closeMenus();canvas.focus({preventScroll:true});return;
      }
      if(fullscreen){setFull(false);return;}
      if(gestures.hasPath?.()){gestures.cancel();return;}
      closePanel();selectedIds.clear();clearNodes();setTool('select');render();
    }
    const delta={ArrowLeft:[-1,0],ArrowRight:[1,0],ArrowUp:[0,-1],ArrowDown:[0,1]}[event.key];
    if(delta&&selected().length){
      event.preventDefault();
      const step=event.shiftKey?10:1;
      nudge(delta[0]*step,delta[1]*step);
    }
  });
  const leave=event=>{if(autosave.dirty()||busy||gestures.hasPath()){event.preventDefault();event.returnValue='';}};
  window.addEventListener('beforeunload',leave);phoneLayout.addEventListener('change',switchPanelLayout);
  syncPanel();setTool(tool);render();
  const frame=requestAnimationFrame(()=>{
    if(!record)fit();
    if(root===document.activeElement)canvas.focus({preventScroll:true});
  });
  if(fileId)run(async()=>{
    const file=await fs.getFile(fileId);
    if(!file)throw new Error('Файл уже видалено.');
    reset(await parseProject(file.blob),file,file.name,resume?.position);
  });
  return {
    getResumePosition(id){if(record?.id===id)return getPosition();},
    async canLeave(){
      if(busy)return false;
      if(!endPath())return false;gestures.interrupt();
      try{await autosave.flush();return true;}
      catch{return confirm('Малюнок не збережено. Вийти й втратити зміни?');}
    },
    dispose(){
      window.removeEventListener('keydown',onEditKey);
      disposed=true;viewportObserver.disconnect();cancelAnimationFrame(resizeFrame);cancelAnimationFrame(zoomFrame);cancelAnimationFrame(frame);navigation.dispose();gestures.dispose();autosave.dispose();textDialog?.close();
      document.body.classList.remove('vector-focus-mode');window.removeEventListener('beforeunload',leave);
      phoneLayout.removeEventListener('change',switchPanelLayout);
      window.removeEventListener('resize',setHeight);window.visualViewport?.removeEventListener('resize',setHeight);
    }
  };
}
