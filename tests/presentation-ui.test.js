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
