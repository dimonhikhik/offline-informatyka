import test from 'node:test';
import assert from 'node:assert/strict';
import { stat,readFile } from 'node:fs/promises';
import { gunzipSync } from 'node:zlib';
import { acceptsGzip,serveStatic } from '../local-server/static.mjs';
globalThis.window??=new EventTarget();
const {matchesCommand}=await import('../src/modules/powerpoint/search.js');

test('пошук розуміє назву, синоніми й вкладку команди',()=>{
  assert.ok(matchesCommand('  ФОТО  ','Зображення','Вставлення'));
  assert.ok(matchesCommand('фон дизайн','Тло','Дизайн'));
  assert.ok(matchesCommand('pptx','Експорт PowerPoint (.pptx)','Файл'));
  assert.ok(matchesCommand('порядок','Шари','Основна'));
  assert.ok(!matchesCommand('слайд','Зображення','Вставлення'));
});

test('LAN надає gzip за згодою браузера, HEAD без тіла та 304 для незмінених файлів',async()=>{
  assert.ok(acceptsGzip('br, gzip, deflate'));
  assert.ok(!acceptsGzip('gzip;q=0, br'));
  const file='src/modules/powerpoint/lucide.js',info=await stat(file),source=await readFile(file);
  async function request(method,encoding,etag){
    const res={writeHead(code,headers){this.code=code;this.headers=headers;},end(data){this.data=data;}};
    await serveStatic({method,headers:{'accept-encoding':encoding,'if-none-match':etag}},res,file,info,'text/javascript',false);
    return res;
  }
  const [first,repeat,plain,head]=await Promise.all([request('GET','gzip'),request('GET','gzip'),request('GET'),request('HEAD','gzip')]);
  assert.deepEqual(first.data,repeat.data);
  assert.deepEqual(gunzipSync(first.data),source);
  assert.ok(source.length>first.data.length);
  assert.equal(first.headers.Vary,'Accept-Encoding');
  assert.equal(first.headers['Content-Encoding'],'gzip');
  assert.deepEqual(plain.data,source);
  assert.equal(head.data,undefined);
  assert.equal(head.headers['Content-Length'],first.data.length);
  const hit=await request('GET','gzip',first.headers.ETag);
  assert.equal(hit.code,304);
  assert.equal(hit.data,undefined);
});

test('поділитися презентацією можна лише на GitHub Pages через HTTPS',async()=>{
  const {isGitHubPages}=await import('../src/modules/powerpoint/index.js');
  assert.ok(isGitHubPages(new URL('https://dimonhikhik.github.io/offline-informatyka/')));
  for(const url of ['http://dimonhikhik.github.io/','http://192.168.0.1:4173/','https://localhost/','https://othergithub.io/','https://github.io.example.org/']){
    assert.equal(isGitHubPages(new URL(url)),false);
  }
  assert.ok(matchesCommand('здати classroom','Поділитися','Файл'));
});

test('для системного меню готується лише PPTX з назвою роботи, без посилання на редактор',async()=>{
  const {shareData}=await import('../src/modules/powerpoint/share.js');
  const source=new Blob(['test bytes']),name='Моя презентація.pptx';
  let inspected;
  const device={share(){assert.fail('Вибір програми має запускатися окремим натисканням');},
    canShare(data){inspected=data;return true;}};
  const payload=shareData(source,name,device);
  assert.equal(inspected,payload);
  assert.deepEqual(Object.keys(payload),['files']);
  assert.equal(payload.files.length,1);
  const [file]=payload.files;
  assert.ok(file instanceof File);
  assert.equal(file.name,name);
  assert.equal(file.type,'application/vnd.openxmlformats-officedocument.presentationml.presentation');
  assert.equal(await file.text(),await source.text());
});

test('якщо браузер відхиляє PPTX або підтримує тільки посилання, залишається завантаження',async()=>{
  const {shareData}=await import('../src/modules/powerpoint/share.js');
  for(const device of [{},{share(){}},{canShare:()=>true},{share(){},canShare:()=>false},
    {share(){},canShare(){throw new TypeError('unsupported');}}]){
    assert.equal(shareData(new Blob(['example']),'Урок.pptx',device),null);
  }
});

test('звичайні слайди завантажуються як PowerPoint, навіть якщо генератор повернув ZIP',async t=>{
  const {blank,toPptx,pptxFilename}=await import('../src/modules/powerpoint/model.js');
  assert.equal(pptxFilename('Мій урок.PPTX.zip'),'Мій урок.pptx');
  assert.equal(pptxFilename('1.2.3.pptx.pptx'),'1.2.3.pptx');
  assert.equal(pptxFilename('Моя тема'),'Моя тема.pptx');
  const zip=new Blob(['PK\x03\x04test'],{type:'application/zip'});
  window.PptxGenJS=class {
    addSlide(){return {};}
    write(){return zip;}
  };
  t.after(()=>{delete window.PptxGenJS;});
  const doc=blank();
  for(const slide of doc.slides)slide.objects=[];
  const file=await toPptx(doc);
  assert.equal(file.type,'application/vnd.openxmlformats-officedocument.presentationml.presentation');
  assert.deepEqual(await file.arrayBuffer(),await zip.arrayBuffer());
});
