import { bindNavigation } from '../src/modules/vector/navigation.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import { blank,shape,validate,clone } from '../src/modules/vector/model.js';
import { pickNode } from '../src/modules/vector/canvas.js';
import { createFillDraft } from '../src/modules/vector/studio.js';
import { contour,removeNodes } from '../src/modules/vector/nodes.js';
import { createShape,setPreset,resizeFrom,snapOffsets } from '../src/modules/vector/geometry.js';
import { combinePaths } from '../src/modules/vector/boolean.js';

const near=(a,b)=>assert.ok(Math.abs(a-b)<1e-7,`${a} ≠ ${b}`);
const world=(o,u,v)=>{
  const angle=o.angle*Math.PI/180,c=Math.cos(angle),s=Math.sin(angle);
  const x=(u-.5)*o.w*(o.flipX?-1:1),y=(v-.5)*o.h*(o.flipY?-1:1);
  return {x:o.x+o.w/2+x*c-y*s,y:o.y+o.h/2+x*s+y*c};
};

test('Resize from eight handles keeps the opposite point fixed for tiny, rotated and reflected shapes',()=>{
  for(const edge of ['n','s','w','e','ne','nw','se','sw'])for(const angle of [0,38,-116])
    for(const flipX of [true,false])for(const constrain of [true,false]){
      const o=shape('ellipse',30,22,2,4,{angle,flipX,flipY:true});
      const x=edge.includes('e')?1:edge.includes('w')?0:.5;
      const y=edge.includes('s')?1:edge.includes('n')?0:.5;
      const from=world(o,x,y),to=world(o,x+(x-.5),y+(y-.5)*2);
      const next={...o,...resizeFrom(o,from,to,edge,constrain)};
      const a=world(o,1-x,1-y),b=world(next,1-x,1-y);
      near(a.x,b.x);near(a.y,b.y);
      if(constrain)near(next.w/next.h,o.w/o.h);
      else {near(next.w,x===.5?2:3);near(next.h,y===.5?4:8);}
    }
});

test('Guides use screen tolerance, snapping ignores hidden geometry, grid step is configurable',()=>{
  const d=blank(),a=shape('rect',80,80,10,10),b=shape('rect',200,200,20,20);
  d.objects=[a,b];
  const snap={snap:true};
  assert.deepEqual(snapOffsets(d,[a],108,108,snap,1),{x:110,y:110,guides:{x:200,y:200}});
  assert.deepEqual(snapOffsets(d,[a],108,108,snap,64).guides,{});
  b.hidden=true;
  assert.deepEqual(snapOffsets(d,[a],108,108,snap,1).guides,{});
  assert.deepEqual(snapOffsets(d,[a],14,4,{gridSnap:true,step:16},1),{x:16,y:0,guides:{x:96,y:80}});
});

test('Geometric presets, arrowheads and rounded corners survive validation and convert to nodes',()=>{
  const d=blank();
  for(const [tool,n,count] of [['star',48,96],['polygon',7,7],['spiral',8,193]]){
    const o=setPreset(createShape(tool,4,3,{}),tool,n);
    assert.equal(o.points.length,count);
    assert.equal(contour(clone(o)).preset,undefined);
    d.objects.push(o);
  }
  d.objects.push(createShape('arrow',0,0,{arrowStart:'dot'}),shape('rect',2,3,60,40,{radius:12}));
  const items=validate(clone(d)).objects;
  assert.deepEqual(items.slice(0,3).map(o=>o.sides),[48,7,8]);
  assert.equal(items[3].arrowStart,'dot');assert.equal(items[3].arrowEnd,'triangle');
  const rounded=contour(items[4]);
  assert.equal(rounded.closed,true);assert.equal(rounded.points.length,25);
  assert.deepEqual(rounded.points[0],rounded.points.at(-1));
  d.objects[3].arrowEnd='external';assert.throws(()=>validate(d));
});

test('Set operations respect stacking, holes and multiple disjoint results without mutating inputs',()=>{
  const doc=blank(),bottom=shape('rect',0,0,100,100),top=shape('rect',25,25,50,50);
  const before=clone([bottom,top]);
  const run=op=>combinePaths(doc,[bottom,top],op);
  assert.equal(run('union')[0].w,100);assert.equal(run('intersection')[0].w,50);
  for(const op of ['difference','xor']){
    const [cut]=run(op);
    assert.equal(cut.type,'compound');assert.equal(cut.rings.length,2);
    assert.equal(validate({...doc,objects:[cut]}).objects[0].rings.length,2);
    assert.throws(()=>combinePaths(doc,[cut,shape('rect',30,30,5,5)],'intersection'),/порожній/);
    cut.rings[0][0][0]=2;
    assert.throws(()=>validate({...doc,objects:[cut]}));
  }
  assert.deepEqual([bottom,top],before);
  top.x=120;assert.equal(run('union').length,2);
  top.x=25;top.layer='above';doc.layers.push({...doc.layers[0],id:'above'});
  assert.equal(combinePaths(doc,[top,bottom],'difference')[0].layer,bottom.layer);
  assert.throws(()=>combinePaths(doc,[bottom,shape('line',0,0,50,50)],'union'),/замкнені/);
});

test('Clipping a smooth contour follows its rotation and keeps curved cutouts in the saved project',()=>{
  const doc=blank(),outer=shape('rect',10,10,200,200,{radius:25}),inner=shape('ellipse',65,90,90,40,{angle:45});
  const [result]=combinePaths(doc,[outer,inner],'difference');
  assert.equal(result.rings.length,2);
  assert.ok(result.rings[1].length>24);
  const saved=validate({...doc,objects:[result]});
  assert.deepEqual(saved.objects[0].rings,result.rings);
});


test('Touch released over the long-press menu does not turn the next drag into a pinch',()=>{
  const win=Object.assign(new EventTarget(),{performance}),viewport=new EventTarget();
  Object.assign(viewport,{ownerDocument:{defaultView:win},style:{},classList:{toggle(){}},setPointerCapture(){}});
  const canvas={getBoundingClientRect:()=>({left:0,top:0})};
  const nav=bindNavigation(viewport,canvas,{current:()=>1,zoom(){},cancel(){}});
  const send=(target,type,id)=>target.dispatchEvent(Object.assign(new Event(type),
    {pointerType:'touch',pointerId:id,button:0,clientX:12*id,clientY:30}));
  send(viewport,'pointerdown',1);
  send(win,'pointerup',1);
  send(viewport,'pointerdown',2);
  assert.equal(nav.active(),false);
  send(viewport,'pointerdown',3);
  assert.equal(nav.active(),true);
  send(win,'pointercancel',2);
  send(win,'pointerup',3);
  assert.equal(nav.active(),false);
  nav.dispose();
});

test('Node picking uses screen pixels and favours a vertex without hiding its nearby tangent',()=>{
  const a={x:100,y:100,anchor:true},b={x:120,y:100,anchor:true},control={x:109,y:100,anchor:false};
  assert.equal(pickNode([a],{x:112,y:100},'mouse'),a);
  assert.equal(pickNode([a],{x:123,y:100},'mouse'),undefined);
  assert.equal(pickNode([a],{x:123,y:100},'touch'),a);
  assert.equal(pickNode([a,b],{x:113,y:100},'touch'),b);
  for(const pair of [[a,control],[control,a]]){
    assert.equal(pickNode(pair,{x:105,y:100},'mouse'),a);
    assert.equal(pickNode(pair,{x:109,y:100},'touch'),control);
  }
});

test('Deleting anchors preserves a valid contour and protects tangents and minimum point counts',()=>{
  const oval=contour(shape('ellipse',0,0,120,70));
  const before=clone(oval);
  assert.throws(()=>removeNodes(oval,[1]),/квадратні/);
  assert.throws(()=>removeNodes(oval,[0,6]),/щонайменше 3/);
  assert.deepEqual(oval,before);
  assert.equal(removeNodes(oval,[0]),0);
  assert.deepEqual(oval.points[0],oval.points.at(-1));
  assert.equal(oval.nodeTypes.length,3);
  assert.equal(validate({...blank(),objects:[oval]}).objects[0].points.length,10);
  const poly=shape('polygon',0,0,100,100),points=clone(poly.points);
  assert.equal(removeNodes(poly,[4,1]),1);
  assert.deepEqual(poly.points,[points[0],points[2],points[3]]);
  assert.throws(()=>removeNodes(poly,[0]),/щонайменше 3/);
  const open=contour(shape('line',0,0,120,50,{points:[[0,0],[.5,.5],[1,0]]}),true);
  assert.equal(removeNodes(open,[6]),3);
  assert.throws(()=>removeNodes(open,[3]),/щонайменше 2/);
});

test('A fill preview is isolated from autosave, supports cancel and applies only to its selection',()=>{
  const draft=createFillDraft();
  const objects=[shape('rect',1,2,50,30,{meshColors:['#000000','#ffffff','#333333','#888888']}),
    shape('ellipse',4,5,90,60)];
  const original=clone(objects);
  draft.edit(objects,o=>{if(o.meshColors)o.meshColors[0]='#eeaa77';o.fillMode='mesh';});
  assert.equal(draft.view(objects[0]).meshColors[0],'#eeaa77');
  assert.deepEqual(objects,original);
  draft.cancel();
  assert.deepEqual(draft.view(objects[0]),original[0]);
  draft.edit(objects,o=>{o.fill='#00ff00';});
  draft.edit(objects,o=>{o.fill='#aaffcc';});
  const actual=validate({...blank(),objects}).objects;
  actual[1].x=80;
  draft.apply(actual);
  assert.deepEqual(actual.map(o=>o.fill),['#aaffcc','#aaffcc']);
  assert.equal(actual[1].x,80);
  assert.ok(!draft.active);
  draft.edit([objects[0]],o=>{o.fill='#ff0000';});
  draft.apply([objects[1]]);
  assert.deepEqual(objects,original);
});

test('Default paint and open curve fills change only after confirmation',()=>{
  const defaults={fill:'#000000'},draft=createFillDraft();
  draft.edit([defaults],o=>{o.fill='#111111';});
  assert.equal(defaults.fill,'#000000');
  draft.apply([defaults]);
  assert.equal(defaults.fill,'#111111');
  const curve=shape('curve',0,0,200,100);
  draft.edit([curve],o=>{o.fill='#cc3300';});
  assert.ok(draft.view(curve).fillOpen);
  assert.ok(!curve.fillOpen);
  draft.apply([curve]);
  const saved=validate({...blank(),objects:[curve]}).objects[0];
  assert.ok(saved.fillOpen);
  assert.ok(!saved.closed);
});
