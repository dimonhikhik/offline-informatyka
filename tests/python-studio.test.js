import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import { blockEdit,newlineEdit,scanCode,shiftBreakpoints } from '../src/modules/python/code.js';
import { describeUpdate } from '../src/modules/python/playback.js';
import { colonOffset,explain,revisions } from '../src/modules/python/studio.js';
import { runtimeFiles } from '../src/modules/python/offline.js';

test('Відступи, коментування блока та вставка нового рядка',()=>{
  const src='if a:\n    print(a)\nprint(0)';
  const end=src.lastIndexOf('print');
  const indented=blockEdit(src,0,end,'indent');
  assert.equal(indented.text,'    if a:\n        print(a)\nprint(0)');
  assert.equal(blockEdit(indented.text,0,indented.end,'outdent').text,src);
  const comments=blockEdit(src,0,end,'comment');
  assert.equal(comments.text,'# if a:\n    # print(a)\nprint(0)');
  assert.equal(blockEdit(comments.text,0,comments.end,'comment').text,src);
  const header='if True:  # далі';
  assert.equal(newlineEdit(header,header.length,header.length).text,header+'\n    ');
  assert.deepEqual(newlineEdit('[]',1,1),{text:'[\n    \n]',start:6,end:6});
});

test('Підказки враховують власні функції, кирилицю, лапки й коментарі',()=>{
  const body='def сума(а, б):\n    print("])")  # (\n    return а + б';
  const {pairs,calls,names}=scanCode(body);
  assert.equal(pairs.size,4);
  assert.equal(pairs.get(body.indexOf('(')),body.indexOf(')'));
  assert.equal(calls.get('сума'),'а, б');
  assert.ok(names.has('сума'));
  assert.deepEqual(shiftBreakpoints('x\ny\nz','a\nx\ny\nz',[1,3]),[2,4]);
});

test('Підказки помилок і пропозиція двокрапки лише для заголовків блока',()=>{
  assert.match(explain({name:'NameError',message:"name 'вага' is not defined"}),/вага/);
  assert.match(explain({name:'ZeroDivisionError'}),/нуль/);
  assert.equal(colonOffset('if a == "#"  # примітка'),11);
  for(const s of ['print(1)','  if x: # так','if "','iff a'])assert.equal(colonOffset(s),undefined);
});

test('Пояснення числового кроку використовує попередні значення й результат Python',()=>{
  const v={name:'total',type:'int',value:'30'};
  const prev=new Map([['total',{...v,value:'15'}],['day',{type:'int',value:'3'}]]);
  assert.equal(describeUpdate('  total += day * 5',prev,v),'15 + 3 × 5 = 30');
  assert.equal(describeUpdate('  total = f(day)',prev,v),'total = 30');
});

test('Історія залишається локальною, обмежена за кількістю та розміром',()=>{
  const blob=new Blob(['програма']);
  let pythonVersions=[];
  for(let i=1;i<=20;i++)pythonVersions=revisions({blob,name:'a',updatedAt:i,pythonVersions},true);
  assert.equal(pythonVersions.length,15);
  assert.equal(pythonVersions[0].updatedAt,20);
  assert.deepEqual(Object.keys(pythonVersions[0]).sort(),['blob','name','updatedAt']);
  assert.equal(revisions({blob,name:'a',updatedAt:21,pythonVersions})[0].updatedAt,20);
  const large={blob:new Blob([new Uint8Array(1600000)]),name:'large',updatedAt:1};
  assert.equal(revisions({...large,pythonVersions:[large]},true).length,1);
});

test('Актуальна офлайн-копія містить базовий Python без додаткових пакетів',()=>{
  execFileSync(process.execPath,['scripts/update-python-offline.mjs','--check']);
  const self={};
  runInNewContext(readFileSync('python-offline-assets.js','utf8'),{self});
  const {paths}=self.pythonOfflineAssets;
  assert.ok(paths.includes('src/modules/python/studio.css'));
  assert.ok(paths.includes('src/modules/python/tkinter.py'));
  for(const file of runtimeFiles)assert.ok(paths.includes('src/vendor/pyodide/'+file));
  assert.ok(!paths.some(path=>path.endsWith('.whl')));
  assert.ok(paths.every(path=>/^src\/(modules\/python|vendor\/pyodide)\//.test(path)));
});
