import test from 'node:test';
import assert from 'node:assert/strict';
globalThis.window??=new EventTarget();
const { blank,object,read,slide }=await import('../src/modules/powerpoint/model.js');
import { parseFormula } from '../src/modules/powerpoint/formula.js';
import { packagedMedia,validMedia } from '../src/modules/powerpoint/media.js';

const roundTrip=source=>read(new Blob([JSON.stringify(source)]),'Навчання.slides.json');

test('попередні .slides.json відкриваються без втрати тексту й нотаток',async()=>{
  const original=blank();
  Object.assign(original.slides[0],{notes:'Прочитай текст',transition:'fade'});
  delete original.slides[0].transitionDuration;
  original.slides[0].objects[0].text='Мій слайд';
  const result=await roundTrip(original);
  assert.equal(result.slides[0].objects[0].text,'Мій слайд');
  assert.equal(result.slides[0].transitionDuration,.35);
  assert.equal(result.slides[0].notes,'Прочитай текст');
});

test('контент, коментарі, анімації й тема лишаються в локальному проєкті',async()=>{
  const original=blank(),key='theme-aabbccddeeff0011';
  original.customThemes={[key]:{label:'Лабораторна',background:'#112233',text:'#ffffff',accent:'#ffff00',font:'Georgia',headingSize:55,bodySize:20}};
  original.theme=key;
  const entry=original.slides[0];
  entry.comments=['Підказка',null,'  '];
  entry.transition='split';entry.transitionDuration=.7;
  entry.objects.push({...object('text'),text:'Відповідь',art:'outline',animation:{effect:'fade',trigger:'click',duration:.5,order:1}});
  entry.objects.push({...object('image'),src:'data:image/png;base64,AAAA',fit:'contain',formula:'\\frac{a}{b}',formulaInk:'#112233'});
  entry.objects.push({...object('audio'),...packagedMedia('samples/sample.wav',Uint8Array.of(82,73,70,70))});
  const result=await roundTrip(original),[target]=result.slides;
  assert.deepEqual(target.comments,['Підказка']);
  assert.equal(target.transitionDuration,.7);
  assert.equal(target.transition,'split');
  assert.equal(result.customThemes[result.theme].label,'Лабораторна');
  assert.equal(slide('title',result.customThemes[result.theme]).objects[0].size,55);
  assert.equal(target.objects[2].art,'outline');
  assert.equal(target.objects[2].animation.effect,'fade');
  assert.equal(target.objects[3].formula,'\\frac{a}{b}');
  assert.equal(target.objects[4].title,'sample.wav');
});

test('медіа має бути вбудованим файлом підтримуваного типу',async()=>{
  assert.ok(validMedia(packagedMedia('video.mp4',Uint8Array.of(1,2,3,4))));
  assert.equal(packagedMedia('external.html',Uint8Array.of(1)),null);
  const input=blank();
  input.slides[0].objects.push({...object('video'),ext:'mp4',src:'https://example.com/video.mp4'});
  await assert.rejects(roundTrip(input),/медіафайл/);
});

test('формула розпізнає дріб, корінь і обидва індекси',()=>{
  const tree=parseFormula('\\frac{a_{1}^{2}}{\\sqrt{b}}');
  assert.equal(tree.items[0].type,'fraction');
  assert.equal(tree.items[0].a.items[0].sub.items[0].value,'1');
  assert.equal(tree.items[0].a.items[0].sup.items[0].value,'2');
  assert.equal(tree.items[0].b.items[0].type,'root');
  assert.throws(()=>parseFormula('\\sqrt{x'),/дужки/);
  assert.throws(()=>parseFormula('\\unknown{x}'),/Невідома команда/);
});
