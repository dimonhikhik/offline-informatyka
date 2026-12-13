import { el } from '../../components/ui.js';
import { serialize,pngBlob } from './svg.js';
import { toolSymbol } from './icons.js';
import { dialog,button,field } from './studio.js';

export function exportDrawing(host,doc,filename){
  const sharing=location.protocol==='https:'&&location.hostname.endsWith('.github.io');
  const format=el('select',{'aria-label':'Формат експорту'},
    el('option',{value:'png'},'PNG · зображення'),el('option',{value:'svg'},'SVG · векторний проєкт'));
  const scale=el('select',{'aria-label':'Роздільна здатність'});
  for(const n of [0.5,1,1.5,2,3,4]){
    const w=Math.round(doc.width*n),h=Math.round(doc.height*n);
    if(w*h<=16000000&&Math.max(w,h)<=8192)scale.append(el('option',{value:n,selected:n===1},n+'× · '+w+' × '+h+' px'));
  }
  const download=el('a',{className:'button primary',hidden:true},toolSymbol('Download'),'Завантажити');
  const share=button('Обрати застосунок',async()=>{
    share.disabled=true;
    try{await navigator.share({files:[file]});}
    catch(e){if(e.name!=='AbortError')message.textContent='Спробуй завантажити файл і прикріпити його вручну.';}
    finally{share.disabled=false;}
  },{hidden:true});
  const message=el('p',{role:'status'}),size=field('Розмір PNG',scale);
  const photo=el('img',{className:'vs-export-thumb',alt:'Попередній перегляд малюнка'});
  const src=URL.createObjectURL(serialize(doc));photo.src=src;
  const box=dialog(host,sharing?'Експорт і поширення':'Експорт малюнка',photo,
    el('div',{className:'vs-fields'},field('Формат',format),size),message,
    el('div',{className:'vs-export-actions'},download,share),
    sharing?el('a',{href:'https://classroom.google.com/',target:'_blank',rel:'noopener noreferrer'},'Відкрити Google Classroom'):null);
  let file,url,revision=0;
  function release(){
    if(url){const old=url;setTimeout(()=>URL.revokeObjectURL(old),30000);url=null;}
  }
  async function prepare(){
    const n=++revision,png=format.value==='png';
    size.hidden=!png;release();file=null;
    download.hidden=share.hidden=true;message.textContent='Готуємо файл…';
    try{
      const blob=png?await pngBlob(doc,+scale.value):serialize(doc);
      if(!box.open||n!==revision)return;
      const name=png?filename.replace(/\.svg$/i,'.png'):filename;
      download.download=name;download.href=url=URL.createObjectURL(blob);download.hidden=false;
      message.textContent=name+' · '+Math.ceil(blob.size/1024)+' КБ';
      if(sharing){
        try{
          file=new File([blob],name,{type:png?'image/png':'image/svg+xml'});
          share.hidden=!(navigator.share&&navigator.canShare?.({files:[file]}));
        }catch{share.hidden=true;}
        if(share.hidden)message.textContent+=' · Передача цього формату недоступна. Завантаж файл або спробуй PNG.';
      }
    }catch(e){if(n===revision)message.textContent=e.message;}
  }
  format.onchange=scale.onchange=prepare;
  box.addEventListener('close',()=>{revision++;release();URL.revokeObjectURL(src);},{once:true});
  prepare();
}
