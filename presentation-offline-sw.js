/* Offline shell and presentation editor for the HTTPS edition. No user data or LAN API is cached. */
importScripts('./presentation-offline-assets.js');

const {version,paths}=self.presentationOfflineAssets;
const scope=new URL(self.registration.scope);
const prefix='presentation-offline:'+scope.pathname+':';
const cacheName=prefix+version;
const addresses=new Map(paths.map(path=>{
  const url=new URL(path,scope);
  return [url.pathname,url.href];
}));
const shell=addresses.get(new URL('index.html',scope).pathname);

async function publish(done,total){
  const clients=await self.clients.matchAll({type:'window',includeUncontrolled:true});
  for(const client of clients){
    if(client.url.startsWith(scope.href))client.postMessage({type:'presentation-offline-progress',done,total});
  }
}
async function install(){
  const cache=await caches.open(cacheName);
  let done=0;
  await publish(done,paths.length);
  try{
    // Small batches prevent monopolizing the connection in a classroom.
    const urls=[...addresses.values()];
    for(let index=0;index<urls.length;index+=6){
      const results=await Promise.allSettled(urls.slice(index,index+6).map(async href=>{
        const response=await fetch(href,{cache:'reload',credentials:'same-origin',redirect:'error'});
        if(!response.ok)throw Error('Unexpected status for '+new URL(href).pathname);
        await cache.put(href,response);
      }));
      done+=results.filter(result=>result.status==='fulfilled').length;
      await publish(done,urls.length);
      if(results.some(result=>result.status==='rejected'))throw Error('Incomplete offline resources');
    }
    await self.skipWaiting();
  }catch(error){
    await caches.delete(cacheName);
    throw error;
  }
}

self.addEventListener('install',event=>event.waitUntil(install()));
self.addEventListener('activate',event=>event.waitUntil((async()=>{
  const outdated=(await caches.keys()).filter(key=>key.startsWith(prefix)&&key!==cacheName);
  await Promise.all(outdated.map(key=>caches.delete(key)));
  await self.clients.claim();
})()));

self.addEventListener('message',event=>{
  if(event.data?.type!=='presentation-offline-check'||!event.ports[0])return;
  event.waitUntil((async()=>{
    let ready=false;
    try{
      const cache=await caches.open(cacheName);
      const keys=new Set((await cache.keys()).map(key=>key.url));
      ready=[...addresses.values()].every(href=>keys.has(href));
    }finally{event.ports[0].postMessage({ready});}
  })());
});

self.addEventListener('fetch',event=>{
  const {request}=event;
  if(request.method!=='GET')return;
  const url=new URL(request.url);
  if(url.origin!==scope.origin)return;
  const key=request.mode==='navigate'&&(url.pathname===scope.pathname||url.pathname===new URL('index.html',scope).pathname)
    ?shell:addresses.get(url.pathname);
  if(!key)return;
  event.respondWith((async()=>{
    const cache=await caches.open(cacheName);
    return await cache.match(key)||fetch(request);
  })());
});
