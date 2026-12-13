import { bounds,combined,localPoint,shape } from './model.js';

export function setPreset(o,preset,count){
  const spiral=preset==='spiral',star=preset==='star';
  const n=Math.round(Math.min(spiral?8:48,Math.max(spiral?1:3,count??(spiral?3:5))));
  o.preset=preset;o.sides=n;
  const total=spiral?n*24:n*(star?2:1);
  const pts=Array.from({length:total+(spiral?1:0)},(_,i)=>{
    const t=i/total,angle=-Math.PI/2+t*Math.PI*2*(spiral?n:1);
    const r=spiral?t:star&&i%2 ? .45 : 1;
    return [Math.cos(angle)*r,Math.sin(angle)*r];
  });
  // Fit the actual extrema so the resize handles touch the outline.
  const axes=[0,1].map(i=>pts.map(p=>p[i]));
  const lo=axes.map(v=>Math.min(...v)),hi=axes.map(v=>Math.max(...v));
  o.points=pts.map(p=>p.map((v,i)=>(v-lo[i])/(hi[i]-lo[i])));
  return o;
}

export function createShape(tool,x,y,style){
  if(tool==='arrow')return shape('line',x,y,1,1,{...style,label:'Стрілка',arrowEnd:'triangle'});
  if(tool==='star'||tool==='polygon'||tool==='spiral'){
    const o=shape(tool==='spiral'?'line':'polygon',x,y,1,1,style);
    o.label={star:'Зірка',polygon:'Багатокутник',spiral:'Спіраль'}[tool];
    return setPreset(o,tool);
  }
  return shape(tool,x,y,1,1,style);
}

// Anchor the opposite side (or corner) in world coordinates even after rotation/reflection.
export function resizeFrom(a,start,p,edge,constrain){
  const sx=edge.includes('e')?1:edge.includes('w')?-1:0;
  const sy=edge.includes('s')?1:edge.includes('n')?-1:0;
  const q=localPoint(a,p),from=localPoint(a,start);
  const clamp=n=>Math.max(1,Math.min(10000,n));
  let w=clamp(a.w+sx*(q.x-from.x)),h=clamp(a.h+sy*(q.y-from.y));
  if(constrain){
    const ratio=sx&&sy?(Math.abs(w/a.w-1)>Math.abs(h/a.h-1)?w/a.w:h/a.h):sx?w/a.w:h/a.h;
    const factor=Math.min(10000/Math.max(a.w,a.h),Math.max(1/Math.min(a.w,a.h),ratio));
    w=a.w*factor;h=a.h*factor;
  }
  const angle=a.angle*Math.PI/180,c=Math.cos(angle),s=Math.sin(angle);
  const dx=sx*(w-a.w)*(a.flipX?-1:1),dy=sy*(h-a.h)*(a.flipY?-1:1);
  return {w,h,x:a.x+(dx*c-dy*s+a.w-w)/2,y:a.y+(dx*s+dy*c+a.h-h)/2};
}

const stops=(v,size)=>[v,v+size/2,v+size];
export function snapOffsets(doc,items,dx,dy,options,zoom){
  const box=combined(items),ignore=new Set(items.map(o=>o.id));
  const targets=[{x:0,y:0,w:doc.width,h:doc.height}];
  if(options.snap){
    const hidden=new Set(doc.layers.filter(o=>o.hidden).map(o=>o.id));
    for(const o of doc.objects)if(!ignore.has(o.id)&&!o.hidden&&!hidden.has(o.layer))targets.push(bounds(o));
  }
  const result={x:dx,y:dy,guides:{}};
  for(const [axis,size] of [['x','w'],['y','h']]){
    const start=box[axis]+result[axis];
    let best=5/zoom,adjust=0;
    if(options.gridSnap){
      const closest=Math.round(start/options.step)*options.step;
      adjust=closest-start;best=Math.min(best,Math.abs(adjust));result.guides[axis]=closest;
    }
    if(options.snap)for(const target of targets){
      for(const value of stops(target[axis],target[size]))for(const current of stops(start,box[size])){
        const delta=value-current;
        if(Math.abs(delta)<best){adjust=delta;best=Math.abs(delta);result.guides[axis]=value;}
      }
    }
    result[axis]+=adjust;
  }
  return result;
}
