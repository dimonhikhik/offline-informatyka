// A stopped worker loses all its state. Keep immutable Blobs in the tab instead.
// Blob references can be structured-cloned into each fresh opaque sandbox.
export const runtimeFiles=['pyodide.mjs','pyodide.asm.js','pyodide.asm.wasm','python_stdlib.zip','classroom-lock.json'];
export const indexURL=new URL('../../vendor/pyodide/',import.meta.url);
const workerURL=new URL('../../../presentation-offline-sw.js',import.meta.url);
const files=new Map();

function loadFile(name){
  if(!files.has(name)){
    const folder=runtimeFiles.includes(name)?indexURL:import.meta.url;
    const pending=fetch(new URL(name,folder),{redirect:'error'}).then(response=>{
      if(!response.ok)throw Error('Не вдалося завантажити файли Python. Перевір підключення до сервера.');
      return response.blob();
    }).catch(error=>{
      files.delete(name);
      throw error;
    });
    files.set(name,pending);
  }
  return files.get(name);
}

export async function loadSources(){
  const [worker,tk,...runtime]=await Promise.all(['worker.js','tkinter.py',...runtimeFiles].map(loadFile));
  return {
    source:await worker.text(),tkSource:await tk.text(),
    runtime:Object.fromEntries(runtimeFiles.map((name,i)=>[name,runtime[i]]))
  };
}

// The interpreter is already usable while the HTTPS shell is cached in the background.
let preparation;
export function prepareReload(runtime){
  if(location.protocol!=='https:'||!isSecureContext||!navigator.serviceWorker)return Promise.resolve(false);
  if(preparation)return preparation;
  const sw=navigator.serviceWorker;
  preparation=new Promise(resolve=>{
    const channel=new MessageChannel();
    const timeout=setTimeout(()=>finish(false),45000);
    function finish(ready){
      clearTimeout(timeout);
      sw.removeEventListener('controllerchange',check);
      channel.port1.close();
      resolve(ready);
    }
    function check(){
      if(sw.controller?.scriptURL!==workerURL.href)return;
      sw.removeEventListener('controllerchange',check);
      channel.port1.onmessage=event=>finish(event.data?.ready===true);
      try{sw.controller.postMessage({type:'python-offline-check',runtime},[channel.port2]);}
      catch{finish(false);}
    }
    if(sw.controller?.scriptURL===workerURL.href)check();
    else{
      sw.addEventListener('controllerchange',check);
      sw.register(workerURL.href,{updateViaCache:'none'}).catch(()=>finish(false));
    }
  }).then(ready=>{
    if(!ready)preparation=undefined;
    return ready;
  });
  return preparation;
}
