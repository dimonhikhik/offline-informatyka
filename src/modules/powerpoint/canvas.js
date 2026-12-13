import { el } from '../../components/ui.js';
import { appendRichText } from './rich-text.js';

const width=960,height=540,minSize=20;
const svgNamespace='http://www.w3.org/2000/svg';
const shapePaths={
  triangle:'M50 0 100 100H0Z',
  diamond:'M50 0 100 50 50 100 0 50Z',
  arrow:'M0 30H57V0L100 50 57 100V70H0Z',
  star:'M50 0 64 35 100 38 73 61 82 100 50 78 18 100 27 61 0 38 36 35Z'
};
const labels={
  text:'Текст',image:'Зображення',rect:'Прямокутник',roundRect:'Заокруглений прямокутник',
  ellipse:'Еліпс',triangle:'Трикутник',diamond:'Ромб',arrow:'Стрілка',
  line:'Лінія',star:'Зірка',table:'Таблиця',audio:'Аудіо',video:'Відео'
};
const vertical={top:'flex-start',middle:'center',bottom:'flex-end'};
const clamp=(value,min,max)=>Math.max(min,Math.min(value,max));
const unit=value=>`${value/9.6}cqw`;

export function objectLabel(object,index=-1){
  const label=labels[object?.type]||'Об’єкт';
  if(object?.formula)return 'Формула · '+object.formula.slice(0,36);
  if(object?.title&&(object.type==='audio'||object.type==='video'))return label+' · '+object.title;
  if(object?.type==='text'){
    const text=String(object.text??'').trim().replace(/\s+/g,' ');
    if(text)return `${label} «${text.length>36?text.slice(0,36)+'…':text}»`;
  }
  return index<0?label:`${label} ${index+1}`;
}

function position(node,object){
  node.style.left=object.x/9.6+'%';
  node.style.top=object.y/5.4+'%';
  node.style.width=object.w/9.6+'%';
  node.style.height=object.h/5.4+'%';
}

function linkAddress(value){
  try{
    const url=new URL(value);
    return ['https:','http:','mailto:'].includes(url.protocol)?url.href:'';
  }catch{return '';}
}

function textContent(object){
  const text=el('div',{className:'slide-text-content'});
  Object.assign(text.style,{
    color:object.color,fontFamily:object.font||'Arial',
    fontSize:unit(object.size),fontWeight:object.bold?'700':'400',
    fontStyle:object.italic?'italic':'normal',
    textAlign:object.align,display:'flex',flexDirection:'column',justifyContent:vertical[object.valign]||vertical.top,
    width:'100%',height:'100%'
  });
  if(object.art==='shadow')text.style.textShadow='0.04em 0.07em 0.13em #2227';
  if(object.art==='outline')text.style.webkitTextStroke='0.02em #222';
  if(object.art==='raised')text.style.textShadow='0.025em 0.035em #887773,0.05em 0.07em #4d4140';
  appendRichText(text,object);
  return text;
}

function tableContent(object){
  const table=el('table',{className:'slide-object-table'});
  Object.assign(table.style,{
    width:'100%',height:'100%',borderCollapse:'collapse',tableLayout:'fixed',
    color:object.color,fontFamily:object.font||'Arial',fontSize:unit(object.size),
    fontWeight:object.bold?'700':'400'
  });
  const rows=(object.cells||[]).map((row,rowIndex)=>{
    const header=object.head&&rowIndex===0;
    return el('tr',{},...row.map(value=>{
      const cell=el(header?'th':'td',header?{scope:'col'}:{},value);
      Object.assign(cell.style,{
        backgroundColor:header?object.fill:'#ffffff',border:`${unit(object.strokeWidth??1)} solid ${object.stroke}`,
        padding:'.24em .32em',textAlign:object.align||'left',verticalAlign:'middle',overflowWrap:'anywhere'
      });
      return cell;
    }));
  });
  table.append(el('tbody',{},...rows));
  return table;
}

function svg(name,attrs){
  const node=document.createElementNS(svgNamespace,name);
  for(const [key,value] of Object.entries(attrs))node.setAttribute(key,value);
  return node;
}

function shapeContent(object){
  const drawing=svg('svg',{class:'slide-figure',viewBox:'0 0 100 100',preserveAspectRatio:'none',
    width:'100%',height:'100%','aria-hidden':'true'});
  drawing.style.overflow='visible';
  let shape;
  switch(object.type){
    case 'ellipse':shape=svg('ellipse',{cx:50,cy:50,rx:50,ry:50});break;
    case 'line':shape=svg('path',{d:'M0 0 100 100','stroke-linecap':'round'});break;
    case 'roundRect':shape=svg('rect',{width:100,height:100,rx:12,ry:12});break;
    case 'rect':shape=svg('rect',{width:100,height:100});break;
    default:shape=svg('path',{d:shapePaths[object.type]||shapePaths.diamond});
  }
  shape.setAttribute('stroke',object.stroke);
  shape.setAttribute('fill',object.type==='line'?'none':object.fill);
  shape.setAttribute('stroke-linejoin','round');
  shape.setAttribute('vector-effect','non-scaling-stroke');
  shape.style.strokeWidth=unit(object.strokeWidth??1);
  drawing.append(shape);
  return drawing;
}

function objectNode(object,index,{interactive,links}){
  const node=el('div',{
    className:'slide-object'+(object.type==='text'?' slide-text':''),
    'data-object':index
  });
  position(node,object);
  node.style.transform=`rotate(${object.rotation??0}deg)`;
  let content;
  if(object.type==='text')content=textContent(object);
  else if(object.type==='image'){
    content=el('img',{src:object.src,alt:object.alt||'Зображення на слайді',draggable:'false'});
    content.style.objectFit=object.fit==='contain'||object.fit==='cover'?object.fit:'fill';
  }else if(object.type==='video'||object.type==='audio'){
    if(links){
      content=el(object.type,{className:'ppt-media-player',src:object.src,controls:true,preload:'metadata',
        'aria-label':objectLabel(object),...(object.type==='video'?{playsinline:true}:{})});
      Object.assign(content.style,{display:'block',maxWidth:'100%',width:'100%',height:'100%'});
      content.dataset.pptMedia='';
      node.style.touchAction='manipulation';
    }else{
      content=el('div',{className:'ppt-media-placeholder'},
        object.type==='audio'?'♫':'▷',el('span',{},object.title||objectLabel(object)));
      Object.assign(content.style,{display:'grid',placeContent:'center',textAlign:'center',width:'100%',height:'100%',
        background:'#253143',color:'white',borderRadius:'4px',fontSize:unit(18)});
    }
  }else if(object.type==='table'){
    content=tableContent(object);
    node.style.overflow='hidden';
  }
  else content=shapeContent(object);
  content.style.opacity=clamp(object.opacity??100,0,100)/100;
  const href=links&&!content.matches('audio,video')?linkAddress(object.link):'';
  if(href){
    const anchor=el('a',{className:'slide-object-link',href,target:'_blank',rel:'noopener noreferrer'},content);
    if(object.type!=='text')anchor.setAttribute('aria-label',object.alt||objectLabel(object,index));
    Object.assign(anchor.style,{display:'block',width:'100%',height:'100%',color:'inherit'});
    node.append(anchor);
    node.style.touchAction='manipulation';
  }else{
    node.append(content);
    if(!interactive&&!content.matches('audio,video')){node.style.pointerEvents='none';node.style.touchAction='auto';}
  }
  return node;
}

function selectionNode(object,index,primary=true){
  const outline=el('div',{className:'slide-object slide-selection is-selected',
    'data-selected-object':index,'aria-hidden':'true'});
  outline.style.pointerEvents='none';
  outline.style.transform=`rotate(${object.rotation??0}deg)`;
  if(primary){
    for(const direction of ['nw','n','ne','e','se','s','sw','w']){
      const handle=el('span',{className:'slide-resize','data-resize':direction});
      handle.style.pointerEvents='auto';
      outline.append(handle);
    }
    const rotate=el('span',{className:'slide-rotate','data-rotate':'true'});
    rotate.style.pointerEvents='auto';
    outline.append(rotate);
  }
  position(outline,object);
  return outline;
}

export function renderSlide(stage,slide,{aspect='wide',selected=-1,selectedIndices=[],interactive=false,links=false}={}){
  stage.dataset.slideAspect=aspect;
  stage.style.aspectRatio=aspect==='standard'?'4 / 3':'16 / 9';
  stage.style.background=slide.background;
  const objects=slide.objects.map((object,index)=>objectNode(object,index,{interactive,links}));
  if(interactive){
    const selection=[...new Set([...selectedIndices,selected])].filter(index=>slide.objects[index]);
    for(const index of selection){
      objects.push(selectionNode(slide.objects[index],index,selection.length===1));
    }
    if(selection.length>1){
      const outline=selectionNode(selectionBox(selection.map(index=>slide.objects[index])),selected);
      outline.dataset.selectionGroup='true';
      objects.push(outline);
    }
  }
  stage.replaceChildren(...objects);
}

function closestGuide(position,size,limit,peers,tolerance){
  let best=null;
  for(const line of peers){
    for(const offset of [0,size/2,size]){
      const snapped=line-offset,distance=Math.abs(snapped-position);
      if(snapped>=0&&snapped<=limit-size&&distance<=tolerance&&(!best||distance<best.distance)){
        best={snapped,line,distance};
      }
    }
  }
  return best;
}

function selectionBox(objects){
  const x=Math.min(...objects.map(object=>object.x));
  const y=Math.min(...objects.map(object=>object.y));
  const right=Math.max(...objects.map(object=>object.x+object.w));
  const bottom=Math.max(...objects.map(object=>object.y+object.h));
  return {x,y,w:right-x,h:bottom-y,rotation:0};
}

function snapping(slide,indices,axis){
  const length=axis==='x'?'w':'h',limit=axis==='x'?width:height;
  return [0,limit/2,limit,...slide.objects.flatMap((object,i)=>{
    if(indices.includes(i)||object.rotation)return [];
    return [object[axis],object[axis]+object[length]/2,object[axis]+object[length]];
  })];
}

function moveBox(gesture,event,snap){
  const {from,scaleX,scaleY,slide,indices}=gesture;
  const x=clamp(from.x+(event.clientX-gesture.anchorX)/scaleX,0,width-from.w);
  const y=clamp(from.y+(event.clientY-gesture.anchorY)/scaleY,0,height-from.h);
  if(!snap)return {box:{...from,x,y}};
  const horizontal=closestGuide(x,from.w,width,snapping(slide,indices,'x'),5/scaleX);
  const vertical=closestGuide(y,from.h,height,snapping(slide,indices,'y'),5/scaleY);
  return {
    box:{...from,x:horizontal?.snapped??x,y:vertical?.snapped??y},
    guideX:horizontal?.line,guideY:vertical?.line
  };
}

function resizeBox(gesture,event){
  const {from,scaleX,scaleY,object,handle,members}=gesture;
  const directionX=handle.includes('w')?-1:handle.includes('e')?1:0;
  const directionY=handle.includes('n')?-1:handle.includes('s')?1:0;
  const angle=(from.rotation||0)*Math.PI/180,cos=Math.cos(angle),sin=Math.sin(angle);
  const dx=event.clientX-gesture.startX,dy=event.clientY-gesture.startY;
  const localX=(cos*dx+sin*dy)/scaleX,localY=(-sin*dx+cos*dy)/scaleY;
  const maxW=angle?width:directionX<0?from.x+from.w:width-from.x;
  const maxH=angle?height:directionY<0?from.y+from.h:height-from.y;
  const minW=Math.max(...members.map(member=>minSize/member.from.w))*from.w;
  const minH=Math.max(...members.map(member=>minSize/member.from.h))*from.h;
  let w=directionX?clamp(from.w+directionX*localX,minW,maxW):from.w;
  let h=directionY?clamp(from.h+directionY*localY,minH,maxH):from.h;
  if(directionX&&directionY&&((object.type==='image'||members.length>1)!==event.shiftKey)){
    const scaleWidth=(from.w+directionX*localX)/from.w,scaleHeight=(from.h+directionY*localY)/from.h;
    const factor=Math.abs(scaleWidth-1)>Math.abs(scaleHeight-1)?scaleWidth:scaleHeight;
    const scale=clamp(factor,Math.max(minW/from.w,minH/from.h),Math.min(maxW/from.w,maxH/from.h));
    w=from.w*scale;h=from.h*scale;
  }
  // Keep the opposite corner or edge fixed in the object's rotated coordinate system.
  const deltaWidth=(w-from.w)*scaleX,deltaHeight=(h-from.h)*scaleY;
  const shiftX=(cos*directionX*deltaWidth-sin*directionY*deltaHeight-deltaWidth)/2;
  const shiftY=(sin*directionX*deltaWidth+cos*directionY*deltaHeight-deltaHeight)/2;
  const x=clamp(from.x+shiftX/scaleX,0,width-w);
  const y=clamp(from.y+shiftY/scaleY,0,height-h);
  return {box:{...from,x,y,w,h}};
}

const rotation=value=>((value+180)%360+360)%360-180;

function rotateBox(gesture,event){
  const {from,center}=gesture;
  const angle=Math.atan2(event.clientY-center.y,event.clientX-center.x);
  let value=rotation(from.rotation+(angle-gesture.startAngle)*180/Math.PI);
  const step=event.shiftKey?15:90;
  const snapped=Math.round(value/step)*step;
  if(event.shiftKey||Math.abs(value-snapped)<3)value=rotation(snapped);
  return {box:{...from,rotation:value}};
}

function transformMembers(session,box){
  const {from,kind}=session;
  const angle=(box.rotation-from.rotation)*Math.PI/180,cos=Math.cos(angle),sin=Math.sin(angle);
  return session.members.map(member=>{
    const initial=member.from;
    let patch;
    if(session.members.length===1)patch=box;
    else if(kind==='rotate'){
      const dx=(initial.x+initial.w/2-from.x-from.w/2)*session.scaleX;
      const dy=(initial.y+initial.h/2-from.y-from.h/2)*session.scaleY;
      patch={
        ...initial,
        x:clamp(from.x+from.w/2+(cos*dx-sin*dy)/session.scaleX-initial.w/2,0,width-initial.w),
        y:clamp(from.y+from.h/2+(sin*dx+cos*dy)/session.scaleY-initial.h/2,0,height-initial.h),
        rotation:rotation(initial.rotation+box.rotation-from.rotation)
      };
    }else{
      const sx=box.w/from.w,sy=box.h/from.h;
      patch={...initial,x:box.x+(initial.x-from.x)*sx,y:box.y+(initial.y-from.y)*sy,w:initial.w*sx,h:initial.h*sy};
    }
    return {index:member.index,patch};
  });
}

export function bindSlideCanvas(stage,{getSlide,getSelected,onSelect,onCommit,onEdit,onDelete,
  getSnap=()=>true,getSelection=()=>[],onCommitMany,onContext,getZoom,onZoom}){
  let gesture=null,lastTap=null,hold,pinch;
  const fingers=new Map();
  const viewport=stage.parentElement;
  function distance(){
    const [a,b]=fingers.values();
    return Math.hypot(a.clientX-b.clientX,a.clientY-b.clientY);
  }
  function touchDown(event){
    if(event.pointerType!=='touch'||!getZoom||event.target.closest('[contenteditable=true]'))return;
    fingers.set(event.pointerId,event);
    if(fingers.size===2){
      clearTimeout(hold);cancel();lastTap=null;
      pinch={distance:Math.max(1,distance()),zoom:getZoom()};
      stage.setPointerCapture(event.pointerId);
    }else if(event.target.closest('[data-object]')){
      hold=setTimeout(()=>{
        if(gesture?.pointer!==event.pointerId||gesture.next)return;
        cancel();lastTap=null;onContext?.();
      },550);
    }
  }
  function touchMove(event){
    const initial=fingers.get(event.pointerId);
    if(!initial)return;
    if(pinch){
      fingers.set(event.pointerId,event);
      if(fingers.size!==2)return;
      const box=stage.getBoundingClientRect(),[a,b]=fingers.values();
      const x=(a.clientX+b.clientX)/2,y=(a.clientY+b.clientY)/2;
      onZoom(Math.round(pinch.zoom*distance()/pinch.distance));
      const next=stage.getBoundingClientRect();
      viewport.scrollBy(next.left+(x-box.left)*next.width/box.width-x,next.top+(y-box.top)*next.height/box.height-y);
    }else if(Math.hypot(event.clientX-initial.clientX,event.clientY-initial.clientY)>5)clearTimeout(hold);
  }
  function touchEnd(event){
    if(!fingers.delete(event.pointerId))return;
    clearTimeout(hold);
    if(fingers.size<2)pinch=null;
  }
  function context(event){
    if(!onContext||event.target.closest('[contenteditable=true]'))return;
    const node=event.target.closest('[data-object]');
    if(!node)return;
    event.preventDefault();clearTimeout(hold);cancel();lastTap=null;
    const index=Number(node.dataset.object);
    if(!getSelection().includes(index))onSelect(index);
    onContext();
  }
  const live=session=>getSlide()===session.slide&&session.members.every(member=>session.slide.objects[member.index]===member.object);

  function geometry(index,box){
    for(const node of stage.querySelectorAll(`[data-object="${index}"],[data-selected-object="${index}"]:not([data-selection-group])`)){
      position(node,box);
      node.style.transform=`rotate(${box.rotation??0}deg)`;
    }
  }
  function draw(session,box){
    for(const member of transformMembers(session,box))geometry(member.index,member.patch);
    const outline=stage.querySelector('[data-selection-group]');
    if(outline){position(outline,box);outline.style.transform=`rotate(${box.rotation||0}deg)`;}
  }
  function guides(x,y){
    for(const [axis,value] of [['x',x],['y',y]]){
      let line=stage.querySelector('.slide-measure-'+axis);
      if(!Number.isFinite(value)){line?.remove();continue;}
      if(!line){line=el('span',{className:`slide-measure slide-measure-${axis}`,'aria-hidden':'true'});stage.append(line);}
      if(axis==='x')line.style.left=value/9.6+'%';
      else line.style.top=value/5.4+'%';
    }
  }
  function cancel(){
    if(!gesture)return;
    const previous=gesture;gesture=null;
    if(previous.next&&live(previous))draw(previous,previous.from);
    guides();
  }
  function pointerDown(event){
    if(pinch||event.isPrimary===false||event.button!==0||gesture||event.target.closest('[contenteditable="true"]'))return;
    const tapped=event.target.closest('[data-object],[data-selected-object]');
    if(!tapped){
      lastTap=null;onSelect(-1,event);
      if(event.pointerType==='touch')stage.setPointerCapture(event.pointerId);
      return;
    }
    const index=Number(tapped.dataset.object??tapped.dataset.selectedObject);
    const slide=getSlide(),object=slide.objects[index];
    if(!object)return;
    const handle=event.target.closest('[data-resize]')?.dataset.resize||'se';
    const kind=event.target.closest('[data-rotate]')?'rotate':event.target.closest('[data-resize]')?'resize':'move';
    const before=stage.getBoundingClientRect();
    if(!before.width||!before.height)return;
    if(kind==='move'&&(event.shiftKey||event.ctrlKey||event.metaKey)){onSelect(index,event);return;}
    if(getSelected()!==index&&!getSelection().includes(index))onSelect(index,event);
    const rect=stage.getBoundingClientRect();
    if(!rect.width||!rect.height)return;
    const indices=[...new Set(getSelection())].filter(value=>slide.objects[value]);
    if(!indices.includes(index))indices.splice(0,indices.length,index);
    const members=indices.map(value=>{
      const member=slide.objects[value];
      return {index:value,object:member,from:{x:member.x,y:member.y,w:member.w,h:member.h,rotation:member.rotation||0}};
    });
    const from=members.length>1?selectionBox(members.map(member=>member.from)):members[0].from;
    const center={x:rect.left+(from.x+from.w/2)*rect.width/width,y:rect.top+(from.y+from.h/2)*rect.height/height};
    gesture={
      pointer:event.pointerId,index,slide,object,kind,handle,indices,members,from,center,
      startX:event.clientX,startY:event.clientY,scaleX:rect.width/width,scaleY:rect.height/height,
      anchorX:rect.left+(event.clientX-before.left)*rect.width/before.width,
      anchorY:rect.top+(event.clientY-before.top)*rect.height/before.height,
      startAngle:Math.atan2(event.clientY-center.y,event.clientX-center.x),next:null
    };
    stage.setPointerCapture(event.pointerId);
    if(event.cancelable)event.preventDefault();
    stage.focus({preventScroll:true});
  }
  function pointerMove(event){
    if(!gesture||event.pointerId!==gesture.pointer)return;
    if(!live(gesture)){cancel();return;}
    if(!gesture.next&&Math.hypot(event.clientX-gesture.startX,event.clientY-gesture.startY)<(gesture.kind==='move'?5:2))return;
    const next=gesture.kind==='resize'?resizeBox(gesture,event):gesture.kind==='rotate'?rotateBox(gesture,event):moveBox(gesture,event,getSnap());
    gesture.next=next.box;
    draw(gesture,next.box);
    guides(next.guideX,next.guideY);
  }
  function pointerUp(event){
    if(!gesture||event.pointerId!==gesture.pointer)return;
    const session=gesture;gesture=null;guides();
    if(!live(session))return;
    if(session.next){
      lastTap=null;
      const changes=transformMembers(session,session.next).map(({index,patch})=>({index,
        patch:Object.fromEntries(Object.entries(patch).map(([key,value])=>[key,Math.round(value*10)/10]))
      }));
      if(changes.some(change=>Object.entries(change.patch).some(([key,value])=>value!==session.slide.objects[change.index][key]))){
        if(changes.length>1&&onCommitMany)onCommitMany(changes);
        else for(const change of changes)onCommit(change.index,change.patch);
      }else draw(session,session.from);
    }else if(session.kind==='move'){
      const now=performance.now();
      if(lastTap?.object===session.object&&now-lastTap.time<350&&Math.hypot(event.clientX-lastTap.x,event.clientY-lastTap.y)<24){
        lastTap=null;
        onEdit?.(session.index);
      }else lastTap={object:session.object,time:now,x:event.clientX,y:event.clientY};
    }
  }
  function pointerCancel(event){if(gesture?.pointer===event.pointerId){lastTap=null;cancel();}}
  function keyDown(event){
    if(event.target.closest('[contenteditable="true"]'))return;
    if(event.key==='Escape'&&gesture){event.preventDefault();cancel();return;}
    const index=getSelected(),object=getSlide().objects[index];
    if(!object||event.altKey||event.ctrlKey||event.metaKey)return;
    const directions={ArrowLeft:[-1,0],ArrowRight:[1,0],ArrowUp:[0,-1],ArrowDown:[0,1]};
    if(directions[event.key]){
      const [x,y]=directions[event.key],step=event.shiftKey?10:1;
      const indices=[...new Set([...getSelection(),index])].filter(value=>getSlide().objects[value]);
      const box=selectionBox(indices.map(value=>getSlide().objects[value]));
      const dx=clamp(x*step,-box.x,width-box.x-box.w),dy=clamp(y*step,-box.y,height-box.y-box.h);
      const changes=indices.map(value=>({index:value,patch:{x:getSlide().objects[value].x+dx,y:getSlide().objects[value].y+dy}}));
      event.preventDefault();
      if(dx||dy){
        if(changes.length>1&&onCommitMany)onCommitMany(changes);
        else for(const change of changes)onCommit(change.index,change.patch);
      }
    }else if(event.key==='Enter'){event.preventDefault();onEdit?.(index);}
    else if(event.key==='Delete'||event.key==='Backspace'){event.preventDefault();onDelete?.(index);}
  }

  const touchHandlers={pointerdown:touchDown,pointermove:touchMove,pointerup:touchEnd,
    pointercancel:touchEnd,lostpointercapture:touchEnd,contextmenu:context};
  for(const [type,handler] of Object.entries(touchHandlers))stage.addEventListener(type,handler);
  stage.addEventListener('pointerdown',pointerDown);
  stage.addEventListener('pointermove',pointerMove);
  stage.addEventListener('pointerup',pointerUp);
  stage.addEventListener('pointercancel',pointerCancel);
  stage.addEventListener('lostpointercapture',pointerCancel);
  stage.addEventListener('keydown',keyDown);
  return ()=>{
    clearTimeout(hold);fingers.clear();cancel();
    for(const [type,handler] of Object.entries(touchHandlers))stage.removeEventListener(type,handler);
    stage.removeEventListener('pointerdown',pointerDown);
    stage.removeEventListener('pointermove',pointerMove);
    stage.removeEventListener('pointerup',pointerUp);
    stage.removeEventListener('pointercancel',pointerCancel);
    stage.removeEventListener('lostpointercapture',pointerCancel);
    stage.removeEventListener('keydown',keyDown);
  };
}
