// Workspace navigation is handled before drawing's pointer listeners.
export function bindNavigation(viewport,canvas,api){
  const {current,zoom,cancel,blocked=()=>false,drawing=()=>false,pan=()=>false,changed=()=>{}}=api;
  const win=viewport.ownerDocument.defaultView;
  const touches=new Map(),captured=new Set(),listeners=[];
  const oldTouchAction=viewport.style.touchAction;
  let space=false,hovered=false,drag,touchNavigation=false,touchBase,suppressClickUntil=0,disposed=false;
  viewport.style.touchAction='none';

  function listen(target,type,handler,options){
    target.addEventListener(type,handler,options);
    listeners.push(()=>target.removeEventListener(type,handler,options));
  }
  function stop(event){
    if(event.cancelable)event.preventDefault();
    event.stopImmediatePropagation();
  }
  function editable(target){
    return target?.closest?.('input,textarea,select,dialog,summary,[contenteditable]:not([contenteditable="false"])');
  }
  function capture(id){
    try{viewport.setPointerCapture(id);captured.add(id);}catch{/* A cancelled pointer can already be inactive. */}
  }
  function release(id){
    captured.delete(id);
    try{if(viewport.hasPointerCapture(id))viewport.releasePointerCapture(id);}catch{/* The browser may have released it first. */}
  }
  function classes(){
    viewport.classList.toggle('vector-space-pan',space);
    viewport.classList.toggle('vector-navigating',Boolean(drag||touchNavigation));
  }
  function center(){
    viewport.scrollLeft=(viewport.scrollWidth-viewport.clientWidth)/2;
    viewport.scrollTop=(viewport.scrollHeight-viewport.clientHeight)/2;
  }
  function anchorZoom(value,x,y){
    const before=canvas.getBoundingClientRect(),previous=current();
    if(!Number.isFinite(value)||!Number.isFinite(previous)||previous<=0)return;
    if(x===undefined||y===undefined){
      const bounds=viewport.getBoundingClientRect();
      x=bounds.left+viewport.clientLeft+viewport.clientWidth/2;
      y=bounds.top+viewport.clientTop+viewport.clientHeight/2;
    }
    const point={x:(x-before.left)/previous,y:(y-before.top)/previous};
    zoom(value);
    const after=canvas.getBoundingClientRect(),next=current();
    viewport.scrollLeft+=after.left+point.x*next-x;
    viewport.scrollTop+=after.top+point.y*next-y;
    changed();
  }
  function wheel(event){
    event.preventDefault();
    if(blocked()||drawing()||drag||touchNavigation)return;
    if(event.shiftKey&&!event.ctrlKey&&!event.metaKey){
      const factor=event.deltaMode===1?16:event.deltaMode===2?viewport.clientWidth:1;
      viewport.scrollLeft+=(event.deltaX||event.deltaY)*factor;
      changed();return;
    }
    if(!event.deltaY){
      if(event.deltaX){viewport.scrollLeft+=event.deltaX;changed();}
      return;
    }
    const factor=event.deltaMode===1?16:event.deltaMode===2?viewport.clientHeight:1;
    const delta=Math.max(-600,Math.min(600,event.deltaY*factor));
    anchorZoom(current()*Math.exp(-delta*.0025),event.clientX,event.clientY);
  }
  function snapshotTouches(){
    const points=[...touches.values()];
    if(points.length>=2){
      const [a,b]=points,mid={x:(a.x+b.x)/2,y:(a.y+b.y)/2};
      const bounds=canvas.getBoundingClientRect(),scale=current();
      touchBase={scale,distance:Math.max(2,Math.hypot(a.x-b.x,a.y-b.y)),
        point:{x:(mid.x-bounds.left)/scale,y:(mid.y-bounds.top)/scale}};
    }else if(points.length){
      touchBase={single:points[0],left:viewport.scrollLeft,top:viewport.scrollTop};
    }else touchBase=undefined;
  }
  function startTouchNavigation(event){
    stop(event);
    // This also restores an object being drawn or dragged by the first finger.
    cancel();drag=undefined;touchNavigation=true;
    for(const id of touches.keys())capture(id);
    snapshotTouches();classes();
  }
  function down(event){
    if(disposed||blocked())return;
    if(event.pointerType==='touch'){
      touches.set(event.pointerId,{x:event.clientX,y:event.clientY});
      if(touchNavigation||touches.size>=2){startTouchNavigation(event);return;}
    }
    const middle=event.pointerType==='mouse'&&event.button===1;
    if(event.button!==0&&!middle)return;
    if(!middle&&!space&&!pan())return;
    stop(event);cancel();
    drag={id:event.pointerId,x:event.clientX,y:event.clientY,left:viewport.scrollLeft,top:viewport.scrollTop,moved:false};
    capture(event.pointerId);canvas.focus({preventScroll:true});classes();
  }
  function move(event){
    if(blocked()){
      if(drag||touchNavigation){stop(event);reset();}
      return;
    }
    if(event.pointerType==='touch'&&touches.has(event.pointerId))touches.set(event.pointerId,{x:event.clientX,y:event.clientY});
    if(touchNavigation&&touches.has(event.pointerId)){
      stop(event);
      const points=[...touches.values()];
      if(points.length>=2&&touchBase?.point){
        const [a,b]=points,mid={x:(a.x+b.x)/2,y:(a.y+b.y)/2};
        zoom(touchBase.scale*Math.max(2,Math.hypot(a.x-b.x,a.y-b.y))/touchBase.distance);
        const bounds=canvas.getBoundingClientRect(),scale=current();
        viewport.scrollLeft+=bounds.left+touchBase.point.x*scale-mid.x;
        viewport.scrollTop+=bounds.top+touchBase.point.y*scale-mid.y;
      }else if(points.length===1&&touchBase?.single){
        viewport.scrollLeft=touchBase.left+touchBase.single.x-points[0].x;
        viewport.scrollTop=touchBase.top+touchBase.single.y-points[0].y;
      }
      changed();return;
    }
    if(!drag||drag.id!==event.pointerId)return;
    stop(event);
    const dx=event.clientX-drag.x,dy=event.clientY-drag.y;
    drag.moved||=Math.hypot(dx,dy)>3;
    viewport.scrollLeft=drag.left-dx;viewport.scrollTop=drag.top-dy;
    changed();
  }
  function up(event){
    const consumed=touchNavigation&&touches.has(event.pointerId)||drag?.id===event.pointerId;
    if(!consumed){touches.delete(event.pointerId);return;}
    stop(event);
    touches.delete(event.pointerId);release(event.pointerId);
    if(drag?.id===event.pointerId){
      if(drag.moved||event.pointerType==='touch')suppressClickUntil=win.performance.now()+450;
      drag=undefined;
    }
    if(touchNavigation){
      suppressClickUntil=win.performance.now()+450;
      if(!touches.size){touchNavigation=false;touchBase=undefined;}
      else snapshotTouches();
    }
    classes();
  }
  function consumedClick(){return Boolean(drag||touchNavigation||win.performance.now()<suppressClickUntil);}
  function click(event){
    if(consumedClick()||event.type==='auxclick'&&event.button===1)stop(event);
  }
  function keydown(event){
    if(event.code!=='Space'&&event.key!==' ')return;
    if(event.ctrlKey||event.metaKey||event.altKey||editable(event.target)||blocked())return;
    if(!viewport.contains(viewport.ownerDocument.activeElement)&&!hovered)return;
    event.preventDefault();
    space=true;classes();
  }
  function keyup(event){
    if(event.code!=='Space'&&event.key!==' ')return;
    if(space)event.preventDefault();
    space=false;classes();
  }
  function reset(){
    if(touchNavigation||drag)suppressClickUntil=win.performance.now()+450;
    space=false;drag=undefined;touchNavigation=false;touchBase=undefined;touches.clear();
    for(const id of [...captured])release(id);
    classes();
  }
  const captureOptions={capture:true,passive:false};
  listen(viewport,'wheel',wheel,{passive:false});
  listen(viewport,'pointerdown',down,captureOptions);
  listen(viewport,'pointermove',move,captureOptions);
  // A long press can open a menu under the finger and release canvas capture.
  // End the tracked contact even when the final event lands outside the viewport.
  listen(win,'pointerup',up,captureOptions);
  listen(win,'pointercancel',up,captureOptions);
  listen(viewport,'lostpointercapture',event=>{
    if(event.target===viewport&&captured.has(event.pointerId))up(event);
  },true);
  for(const type of ['click','dblclick','auxclick'])listen(viewport,type,click,true);
  listen(viewport,'pointerenter',()=>{hovered=true;});
  listen(viewport,'pointerleave',()=>{hovered=false;});
  listen(win,'keydown',keydown,true);listen(win,'keyup',keyup,true);listen(win,'blur',reset);
  return {
    anchorZoom,center,consumedClick,active:()=>Boolean(drag||touchNavigation),
    dispose(){
      disposed=true;reset();
      for(const remove of listeners)remove();
      viewport.style.touchAction=oldTouchAction;
    }
  };
}
