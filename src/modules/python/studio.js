import { el,download } from '../../components/ui.js';
import { icon } from './icons.js';
import { readProject,scriptBlob } from './project.js';

export const block=(className,...children)=>el('div',{className},...children);
export const action=(mark,label,fn,attrs={})=>el('button',{type:'button',onClick:fn,title:label,'aria-label':label,...attrs},
  icon(mark),el('span',{},label));
export const compact=(mark,label,fn,attrs={})=>el('button',{type:'button',onClick:fn,title:label,'aria-label':label,...attrs},icon(mark));
export const prefs={
  get(key,initial){try{return JSON.parse(localStorage.getItem('python.studio.'+key))??initial;}catch{return initial;}},
  set(key,value){try{localStorage.setItem('python.studio.'+key,JSON.stringify(value));}catch{/* Storage is optional. */}}
};
export function modal(host,title,...children){
  const box=el('dialog',{className:'python-dialog','aria-label':title},
    block('py-row py-dialog-top',el('h2',{},title),compact('X','Закрити',()=>box.close())),...children);
  box.addEventListener('click',event=>{
    if(event.target!==box)return;
    const r=box.getBoundingClientRect();
    if(event.clientX<r.left||event.clientX>r.right||event.clientY<r.top||event.clientY>r.bottom)box.close();
  });
  box.addEventListener('close',()=>box.remove(),{once:true});
  host.append(box);box.showModal();return box;
}

// An explicit save or restoration keeps the preceding revision. Coalesce automatic saves.
export function revisions(previous,explicit=false){
  if(!previous)return [];
  const list=[...(previous.pythonVersions??[])];
  const {updatedAt,name,blob}=previous;
  if(!list.length||explicit||updatedAt-list[0].updatedAt>=30000)list.unshift({updatedAt,name,blob});
  let total=0;
  return list.slice(0,15).filter(v=>(total+=v.blob.size)<=3000000);
}
export function historyDialog(host,record,restore){
  const entries=record?.pythonVersions??[];
  if(!entries.length){
    modal(host,'Історія версій',el('p',{},'Попередня версія з’явиться після наступного збереження змін. Зберігається до 15 версій на цьому пристрої.'));return;
  }
  const picker=el('select',{'aria-label':'Збережені версії'},...entries.map(({updatedAt,name},i)=>
    el('option',{value:i},new Date(updatedAt).toLocaleString('uk-UA')+' · '+name)));
  const preview=el('pre',{className:'py-history-preview'}),summary=el('p',{}),versions=el('select',{'aria-label':'Файл версії'});
  let project;
  const display=()=>{preview.textContent=project.files[versions.selectedIndex]?.text??'';};
  const restoreButton=action('RotateCcw','Відновити проєкт',()=>{
    if(!project)return;
    box.close();restore(project);
  },{className:'py-primary'});
  const box=modal(host,'Історія версій',picker,summary,versions,preview,
    el('p',{},'Буде відновлено весь проєкт. Поточну версію буде збережено в історії.'),restoreButton);
  async function update(){
    const i=picker.selectedIndex;
    restoreButton.disabled=true;
    try{
      const result=await readProject(entries[i].blob,entries[i].name);
      if(i!==picker.selectedIndex||!box.open)return;
      project=result;versions.replaceChildren(...project.files.map(f=>el('option',{selected:f.name===project.entry},f.name)));
      summary.textContent='Файлів — '+project.files.length+' · Тестів — '+project.tests.length;
      display();restoreButton.disabled=false;
    }catch(error){summary.textContent=error.message;}
  }
  picker.onchange=update;versions.onchange=display;update();
}
export function shareScript(host,file){
  const blob=scriptBlob(file.text);
  const message=el('p',{role:'status'});
  let data;
  if(navigator.share&&navigator.canShare){
    for(const type of ['text/x-python','text/plain']){
      try{
        const trial={files:[new File([blob],file.name,{type})]};
        if(navigator.canShare(trial)){data=trial;break;}
      }catch{/* Some devices reject unknown file extensions. */}
    }
  }
  const send=action('Share2','Обрати застосунок',async()=>{
    send.disabled=true;
    try{await navigator.share(data);box.close();}
    catch(e){if(e.name!=='AbortError')message.textContent='Завантаж файл та прикріпи його в застосунку вручну.';}
    finally{send.disabled=false;}
  },{className:'py-primary',hidden:!data});
  message.textContent=data?'Надсилається лише активний файл. Для здачі підтвердь дію в Classroom.':
    'Браузер не підтримує передачу файла .py. Завантаж його та прикріпи до завдання вручну.';
  const box=modal(host,'Поділитися файлом',block('py-row',icon('FileCode'),el('strong',{},file.name)),message,
    block('py-actions',send,action('FileDown','Завантажити .py',()=>download(blob,file.name))),
    el('a',{href:'https://classroom.google.com/',target:'_blank',rel:'noopener noreferrer'},'Відкрити Google Classroom'));
}
export function explain({name,message=''}){
  if(name==='SyntaxError'){
    if(message.includes("expected ':'"))return 'На кінці команди пропущено двокрапку.';
    if(/never closed|unmatched|does not match/.test(message))return 'Перевір пари дужок у цьому й попередньому рядках.';
    if(/unterminated string/.test(message))return 'Рядок тексту не закрито. Перевір парні лапки.';
    if(/instead of|meant/.test(message)&&message.includes('=='))return 'Для порівняння значень використовуй подвійний знак рівності ==.';
    return 'Перевір написання команди, дужки, лапки та двокрапки.';
  }
  const missing=message.match(/'([^']{1,65})'/)?.[1];
  const text={
    NameError:missing?'Змінну або функцію «'+missing+'» не знайдено. Перевір назву й місце її оголошення.':'Перевір назву змінної або функції.',
    ZeroDivisionError:'Ділити на нуль не можна. Перевір значення дільника перед обчисленням.',
    IndentationError:'Перевір відступи. Усередині блока після двокрапки зазвичай додають 4 пробіли.',
    TabError:'Замінюй табуляцію пробілами й вирівняй рядки одного блока.',
    ValueError:message.includes('int()')?'Очікувалося ціле число. Перевір введене значення.':'Значення не підходить для цієї операції. Перевір введені дані.',
    TypeError:'Перевір типи даних. Функція input() повертає текст. Для обчислень часто потрібні int() або float().',
    UnboundLocalError:'Локальній змінній треба надати значення до її використання.',
    IndexError:'Такого індексу немає. Індекс першого елемента дорівнює 0, останнього — довжині мінус 1.',
    KeyError:'Такого ключа немає у словнику. Перевір його написання.',
    FileNotFoundError:'Перевір назву файла й додай його до проєкту через меню «Файл».',
    ModuleNotFoundError:'Перевір назву модуля, файли проєкту та доступні бібліотеки в налаштуваннях.',
    AttributeError:'Цей об’єкт не має такого атрибута або методу. Перевір тип об’єкта й написання назви.',
    EOFError:'Не вистачає даних для input(). Додай відповіді у «Вхідних даних», по одній на рядок.',
    TraceLimit:'Досягнуто межі покрокового запису. Перевір умову циклу або запусти програму звичайним способом.',
    RecursionError:'Забагато вкладених викликів. Перевір умову завершення рекурсії.'
  };
  return Object.hasOwn(text,name)?text[name]:'Переглянь деталі Python і перевір цей рядок коду.';
}

export function colonOffset(line){
  // Only offer a direct edit for simple, unambiguous headers.
  if(!/^\s*(?:(?:async\s+)?(?:for|def|with)|if|elif|else|while|class|except|try|finally|match|case)\b/.test(line))return;
  let quote='';
  for(let i=0;i<line.length;i++){
    const c=line[i];
    if(quote){if(c==='\\')i++;else if(c===quote)quote='';}
    else if(c==='"'||c==="'")quote=c;
    else if(c==='#'){line=line.slice(0,i);break;}
  }
  if(!quote&&!line.trimEnd().endsWith(':'))return line.trimEnd().length;
}

export function diagnosticPanel(error,source,jump,fix){
  const {name,message,file,line,column,detail}=error;
  const target=source?.split('\n')[line-1];
  const at=target!=null&&name==='SyntaxError'&&message?.includes("expected ':'")?colonOffset(target):undefined;
  return block('py-issue',block('py-row',icon('CircleAlert'),el('strong',{},name||'Помилка',target!=null?' · '+file+' · '+line:'')),
    el('p',{},explain(error)),block('py-actions',
      target!=null?action('ArrowRight','До рядка '+line,()=>jump(file,line,column??1)):null,
      at!=null?action('CornerDownLeft','Вставити «:»',()=>fix(file,line,at)):null),
    el('details',{},el('summary',{},'Деталі Python'),el('pre',{},detail||message)));
}
