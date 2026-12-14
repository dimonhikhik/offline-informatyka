import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';

test('маніфест актуальний і не містить API чи приватних матеріалів',()=>{
  execFileSync(process.execPath,['scripts/update-presentation-offline.mjs','--check']);
  const self={};
  runInNewContext(readFileSync('presentation-offline-assets.js','utf8'),{self});
  const {paths,version}=self.presentationOfflineAssets;
  assert.match(version,/^[a-f0-9]{20}$/);
  assert.equal(new Set(paths).size,paths.length);
  assert.ok(paths.every(path=>/^(?:index\.html|src\/|public\/(?:icon\.svg|images\/))/.test(path)));
  assert.ok(paths.includes('index.html'));
  assert.ok(paths.includes('public/icon.svg'));
  assert.ok(paths.includes('public/images/favicon.svg'));
  assert.ok(paths.includes('src/app/main.js'));
  assert.ok(paths.includes('src/modules/powerpoint/index.js'));
  assert.ok(paths.includes('src/modules/powerpoint/pptx-import.js'));
  assert.ok(paths.includes('src/vendor/pptxgen.bundle.js'));
});

