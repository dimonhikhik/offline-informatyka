/* One worker per HTTPS scope. Cache public static assets only, never projects or LAN APIs. */
importScripts('./presentation-offline-assets.js','./python-offline-assets.js');

const scope=new URL(self.registration.scope);
const prefix='presentation-offline:'+scope.pathname+':';
const cacheName=prefix+self.presentationOfflineAssets.version;
const pythonPrefix='python-offline:'+scope.pathname+':';
const pythonCache=pythonPrefix+self.pythonOfflineAssets.version;
function addresses(paths){
  return new Map(paths.map(path=>{
    const url=new URL(path,scope);
    return [url.pathname,url.href];
  }));
}
const site=addresses(self.presentationOfflineAssets.paths);
const python=addresses(self.pythonOfflineAssets.paths);
const shell=site.get(new URL('index.html',scope).pathname);
const shared=[...site.values()].filter(url=>!url.includes('/modules/powerpoint/')&&!url.endsWith('/pptxgen.bundle.js'));

async function publish(done,total){
  const clients=await self.clients.matchAll({type:'window',includeUncontrolled:true});
  for(const client of clients){
    if(client.url.startsWith(scope.href))client.postMessage({type:'presentation-offline-progress',done,total});
  }
}

async function fill(name,urls,runtime){
  const cache=await caches.open(name);
  const cached=new Set((await cache.keys()).map(key=>key.url));
  const missing=urls.filter(url=>!cached.has(url));
  let done=urls.length-missing.length;
  // Small batches prevent monopolizing the connection in a classroom.
  for(let index=0;index<missing.length;index+=6){
    const batch=missing.slice(index,index+6);
    await Promise.all(batch.map(async href=>{
      // Never download the large runtime twice. These exact files have just
      // initialized the interpreter. No client-supplied paths are accepted.
      const file=href.split('/').pop();
      const blob=href.startsWith(new URL('src/vendor/pyodide/',scope).href)&&runtime?.[file];
      const response=blob instanceof Blob?new Response(blob):await fetch(href,{
        cache:'no-cache',credentials:'same-origin',redirect:'error'
      });
      if(!response.ok)throw Error('Unexpected status for '+new URL(href).pathname);
      await cache.put(href,response);
    }));
    done+=batch.length;
    if(name===cacheName)await publish(done,urls.length);
  }
}
async function install(){
  // Preserve offline presentation access across worker updates. On a first
  // visit to Python, leave the presentation editor itself for its own request.
  const pptx=site.get(new URL('src/vendor/pptxgen.bundle.js',scope).pathname);
  const keepSlides=pptx&&await caches.match(pptx);
  await fill(cacheName,keepSlides?[...site.values()]:shared);
  await self.skipWaiting();
}
self.addEventListener('install',event=>event.waitUntil(install()));
self.addEventListener('activate',event=>event.waitUntil((async()=>{
  const outdated=(await caches.keys()).filter(key=>key.startsWith(prefix)&&key!==cacheName);
  await Promise.all(outdated.map(key=>caches.delete(key)));
  await self.clients.claim();
})()));

self.addEventListener('message',event=>{
  const type=event.data?.type;
  if(!['presentation-offline-check','python-offline-check'].includes(type)||!event.ports[0])return;
  event.waitUntil((async()=>{
    let ready=false;
    try{
      if(type==='python-offline-check'){
        await fill(cacheName,shared);
        await fill(pythonCache,[...python.values()],event.data.runtime);
        const old=(await caches.keys()).filter(key=>key.startsWith(pythonPrefix)&&key!==pythonCache);
        await Promise.all(old.map(key=>caches.delete(key)));
      }else await fill(cacheName,[...site.values()]);
      ready=true;
    }catch{/* Storage unavailable or a partial update. The app can still use this tab. */}
    finally{event.ports[0].postMessage({ready});}
  })());
});

self.addEventListener('fetch',event=>{
  const {request}=event;
  if(request.method!=='GET')return;
  const url=new URL(request.url);
  if(url.origin!==scope.origin)return;
  const key=request.mode==='navigate'&&(url.pathname===scope.pathname||url.pathname===new URL('index.html',scope).pathname)
    ?shell:site.get(url.pathname)||python.get(url.pathname);
  if(!key)return;
  event.respondWith((async()=>{
    const name=python.has(url.pathname)?pythonCache:cacheName;
    return await caches.match(key,{cacheName:name})||fetch(request);
  })());
});
