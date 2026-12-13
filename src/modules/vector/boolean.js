import clip from '../../vendor/polygon-clipping.js';
import { contour } from './nodes.js';
import { clone,shape } from './model.js';

export const operations={union:'Об’єднання',difference:'Різниця',intersection:'Перетин',xor:'Виключення'};

// Polygon clipping uses line segments. Subdivide cubic segments to subpixel flatness.
function flatten(out,a,b,c,d,depth=0){
  const flat=[0,1].every(i=>Math.max(Math.abs(3*b[i]-2*a[i]-d[i]),Math.abs(3*c[i]-2*d[i]-a[i]))<.6);
  if(flat||depth===8){out.push(d);return;}
  const mid=(p,q)=>[(p[0]+q[0])/2,(p[1]+q[1])/2];
  const ab=mid(a,b),bc=mid(b,c),cd=mid(c,d),left=mid(ab,bc),right=mid(bc,cd),m=mid(left,right);
  flatten(out,a,ab,left,m,depth+1);flatten(out,m,right,cd,d,depth+1);
}

function polygon(o){
  const rad=o.angle*Math.PI/180,cos=Math.cos(rad),sin=Math.sin(rad);
  function world([u,v]){
    const x=(u-.5)*o.w*(o.flipX?-1:1),y=(v-.5)*o.h*(o.flipY?-1:1);
    return [o.x+o.w/2+x*cos-y*sin,o.y+o.h/2+x*sin+y*cos];
  }
  if(o.type==='compound')return o.rings.map(r=>r.map(world));
  if(!['rect','ellipse','polygon'].includes(o.type)&&!(o.type==='curve'&&o.closed))
    throw Error('Вибери замкнені контури або фігури.');
  const path=contour(clone(o)),points=path.points.map(world);
  if(path.type!=='curve')return [points];
  const ring=[points[0]];
  for(let i=0;i+3<points.length;i+=3)flatten(ring,...points.slice(i,i+4));
  return [ring];
}

export function combinePaths(doc,items,op){
  if(!Object.hasOwn(operations,op)||items.length<2)throw Error('Вибери щонайменше дві замкнені фігури.');
  const layers=doc.layers.map(l=>l.id);
  const ordered=[...items].sort((a,b)=>layers.indexOf(a.layer)-layers.indexOf(b.layer));
  const base=ordered[0],input=ordered.map(polygon);
  if(input.flat(2).length>16000)throw Error('Забагато точок для однієї операції. Вибери менше фігур.');
  const pieces=clip[op](...input);
  if(!pieces.length)throw Error('Результат порожній. Початкові фігури залишено.');
  const result=pieces.map(piece=>{
    const rings=piece.map(r=>r.slice(0,-1)),points=rings.flat();
    if(points.length>8192)throw Error('Контур надто складний. Спробуй менше фігур.');
    const xs=points.map(p=>p[0]),ys=points.map(p=>p[1]),x=Math.min(...xs),y=Math.min(...ys);
    const w=Math.max(1,Math.max(...xs)-x),h=Math.max(1,Math.max(...ys)-y);
    const normalized=rings.map(r=>r.map(([a,b])=>[(a-x)/w,(b-y)/h]));
    const compound=rings.length>1||points.length>193;
    const o=shape(compound?'compound':'polygon',x,y,w,h);
    for(const field of Object.keys(base))if(/^(fill|stroke|shadow)|^(layer|opacity|gradient|meshColors|bevel)$/.test(field))o[field]=base[field];
    o.label=operations[op];
    if(compound)o.rings=normalized;
    else o.points=normalized[0];
    return o;
  });
  return result;
}
