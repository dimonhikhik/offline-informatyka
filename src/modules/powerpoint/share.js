import { el } from '../office/shared.js';
import { button,icon } from './controls.js';

const pptxType='application/vnd.openxmlformats-officedocument.presentationml.presentation';

// Some browsers share links but reject Office files. Check this exact file before offering the picker.
export function shareData(blob,filename,device=navigator){
  if(typeof device.share!=='function'||typeof device.canShare!=='function')return null;
  try{
    const data={files:[new File([blob],filename,{type:pptxType})]};
    return device.canShare(data)?data:null;
  }catch{return null;}
}

export function openShareDialog(openForm,blob,filename){
  const data=shareData(blob,filename);
  const url=URL.createObjectURL(blob);
  const size=blob.size<1048576?Math.ceil(blob.size/1024)+' КБ':(blob.size/1048576).toLocaleString('uk-UA',{maximumFractionDigits:1})+' МБ';
  const file=el('div',{className:'ppt-share-file'},icon('Presentation'),
    el('div',{},el('strong',{},filename),el('small',{},'PowerPoint · '+size)));
  const status=el('p',{role:'status'},data?
    'Якщо Classroom немає у списку застосунків, завантаж файл і прикріпи його до завдання вручну.':
    'Цей браузер не підтримує передачу файлів .pptx у застосунки. Завантаж файл і прикріпи його до завдання вручну.');
  const picker=data?button('Обрати застосунок',async()=>{
    // Start the native share directly from this click, even if generating the PPTX took several seconds.
    picker.disabled=true;
    try{
      await navigator.share(data);
      dialog.close();
    }catch(error){
      status.textContent=error.name==='AbortError'?
        'Файл не надіслано. Можеш повторити спробу або завантажити його.':
        'Не вдалося передати файл. Завантаж його та додай до завдання вручну.';
    }finally{picker.disabled=false;}
  },{className:'ppt-primary'}):null;
  const download=el('a',{className:data?'button':'button ppt-primary',download:filename,href:url},
    icon('FileDown'),'Завантажити .pptx');
  const classroom=el('a',{href:'https://classroom.google.com/',target:'_blank',rel:'noopener noreferrer'},
    'Відкрити Google Classroom',icon('ArrowRight'));
  const dialog=openForm('Поділитися презентацією',[file,picker,download,status,classroom]);
  dialog.classList.add('ppt-share-dialog');
  dialog.addEventListener('close',()=>setTimeout(()=>URL.revokeObjectURL(url),60000),{once:true});
}
