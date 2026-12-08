import { el } from '../components/ui.js';
import { library } from '../modules/office/shared.js';

const workerURL=new URL('../../presentation-offline-sw.js',import.meta.url);
const dismissedKey='presentation-offline:ready-dismissed:'+workerURL.pathname;
let tabReady;
function loadInThisTab(report){
  if(tabReady)return tabReady;
  tabReady=(async()=>{
    report(25);
    await import('../modules/powerpoint/pptx-import.js');
    report(56);
    await library('pptxgen.bundle.js','PptxGenJS');
    report(86);
  })().catch(error=>{tabReady=null;throw error;});
  return tabReady;
}

function prepareCache(report){
  const sw=navigator.serviceWorker;
  return new Promise((resolve,reject)=>{
    let registered=false,inspection=false,timer;
    const cleanup=()=>{
      clearTimeout(timer);
      sw.removeEventListener('message',progress);
      sw.removeEventListener('controllerchange',check);
    };
    const finish=(error)=>{
      cleanup();
      if(error)reject(error);else resolve();
    };
    const check=()=>{
      const controller=sw.controller;
      if(!registered||inspection||controller?.scriptURL!==workerURL.href)return;
      inspection=true;
      const channel=new MessageChannel();
      channel.port1.onmessage=event=>{
        channel.port1.close();
        if(event.data?.ready)finish();
        else finish(Error('Офлайн-кеш неповний.'));
      };
      try{controller.postMessage({type:'presentation-offline-check'},[channel.port2]);}
      catch(error){channel.port1.close();finish(error);}
    };
    function progress(event){
      if(event.source?.scriptURL!==workerURL.href||event.data?.type!=='presentation-offline-progress')return;
      const {done,total}=event.data;
      if(Number.isInteger(done)&&Number.isInteger(total)&&total>0)report(Math.min(94,10+Math.round(done/total*83)));
    }
    sw.addEventListener('message',progress);
    sw.addEventListener('controllerchange',check);
    timer=setTimeout(()=>finish(Error('Не вдалося підготувати офлайн-кеш вчасно.')),25000);
    // The existing controller can answer even if registration would try to fetch a script offline.
    if(sw.controller?.scriptURL===workerURL.href){registered=true;check();return;}
    sw.register(workerURL.href,{updateViaCache:'none'}).then(registration=>{
      registered=true;
      const installing=registration.installing;
      if(installing)installing.addEventListener('statechange',()=>{
        if(installing.state==='redundant'&&sw.controller?.scriptURL!==workerURL.href)finish(Error('Сховище браузера не готове.'));
      });
      check();
    }).catch(finish);
  });
}

export function mountPresentationOffline(host,filesystem){
  const status=el('span',{'aria-live':'polite'},'Готуємо презентації без інтернету…');
  const bar=el('progress',{max:100,value:0,'aria-label':'Підготовка презентацій до роботи без Wi-Fi'});
  const percentage=el('strong',{'aria-hidden':'true'},'0%');
  const refresh=el('button',{type:'button',hidden:true,onClick:run},'Повторити підготовку');
  const dismiss=el('button',{type:'button',className:'ppt-offline-dismiss',hidden:true,
    'aria-label':'Закрити повідомлення про офлайн-доступ',onClick:()=>{
      if(block.dataset.offlineState==='cached'){
        try{localStorage.setItem(dismissedKey,'1');}catch{}
      }
      const restoreFocus=block.contains(document.activeElement);
      block.hidden=true;
      if(restoreFocus)host.querySelector('.ppt-editor-canvas')?.focus({preventScroll:true});
    }},'×');
  const block=el('div',{className:'ppt-offline','data-offline-state':'loading'},status,bar,percentage,refresh,dismiss);
  host.prepend(block);
  let revision=0;

  async function run(){
    const attempt=++revision;
    let value=0,mode;
    const active=()=>attempt===revision&&block.isConnected;
    const report=percent=>{
      if(!active())return;
      value=Math.max(value,percent);
      bar.value=value;percentage.textContent=value+'%';
    };
    block.hidden=false;dismiss.hidden=true;
    block.dataset.offlineState='loading';bar.value=0;percentage.textContent='0%';refresh.hidden=true;
    status.textContent='Готуємо презентації без інтернету…';
    report(5);
    try{
      if(location.protocol==='https:'&&isSecureContext&&'serviceWorker' in navigator){
        try{await prepareCache(report);mode='cached';}
        catch{await loadInThisTab(report);mode='tab';}
      }else{
        await loadInThisTab(report);mode='tab';
      }
      if(filesystem?.getFile)await filesystem.getFile('__presentation-offline-probe__');
      if(!active())return;
      block.dataset.offlineState=mode;
      report(100);
      status.textContent=mode==='cached'
        ?'Можна вимкнути Wi‑Fi. Презентації доступні й після перезавантаження сторінки.'
        :'Можна вимкнути Wi‑Fi для цієї вкладки. Не закривай і не оновлюй її.';
      dismiss.hidden=false;
      if(mode==='cached'){
        try{block.hidden=localStorage.getItem(dismissedKey)==='1';}catch{}
      }
    }catch{
      if(!active())return;
      block.dataset.offlineState='error';refresh.hidden=false;
      status.textContent='Не вдалося підготувати редактор. Не вимикай Wi‑Fi.';
    }
  }
  run();
}
