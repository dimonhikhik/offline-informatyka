import { el } from '../office/shared.js';
import { button } from './controls.js';

const aliases={
  'Зображення':'картинка фото малюнок світлина','Фігура':'фігури форма прямокутник коло стрілка',
  'Тло':'фон колір заливка','Теми':'оформлення шаблон','Шари':'порядок об’єктів',
  'Знайти й замінити':'пошук заміна','Експорт PowerPoint (.pptx)':'завантажити експорт показ',
  'Завантажити проєкт':'зберегти копію slides.json','Показ':'демонстрація презентація',
  'Поділитися':'здати надіслати classroom класрум поділитися файлом pptx',
  'З початку':'демонстрація показ F5','З поточного':'показ Shift+F5','Формула':'математика дріб корінь',
  'Аудіо':'звук музика','Символ':'символи знаки','Бібліотека':'мої файли','Порядок':'послідовність анімацій',
  'Макети':'шаблони слайдів','Об’єкт':'властивості розташування формат контур заливка'
};
export function matchesCommand(query,label,group){
  const text=[label,group,aliases[label]].join(' ').toLowerCase();
  return query.trim().toLowerCase().split(/\s+/).every(word=>text.includes(word));
}

// Reuse the same handlers and disabled states as the ribbon, including on mobile.
export function commandSearch(openForm,groups){
  const field=el('input',{type:'search',placeholder:'Наприклад, фото, фон, формула…','aria-label':'Знайти команду'});
  const results=el('div',{className:'ppt-results'});
  const dialog=openForm('Усі команди',[field,results],null,null,field);
  dialog.classList.add('ppt-search');
  const entries=[],seen=new Set();
  for(const [group,nodes] of groups){
    for(const node of nodes){
      const label=node.getAttribute('aria-label')||node.textContent;
      if(node.hidden||!label||label==='Усі команди'||seen.has(label))continue;
      seen.add(label);
      const result=button(label,()=>{dialog.close();node.click();},{disabled:node.disabled});
      result.append(el('small',{},group));
      entries.push({label,group,result});
    }
  }
  function filter(){
    const items=entries.filter(({label,group})=>matchesCommand(field.value,label,group));
    results.replaceChildren(...items.map(item=>item.result));
    if(!items.length)results.append(el('p',{role:'status'},'Команд не знайдено.'));
    else if(items.every(item=>item.result.disabled))results.prepend(el('p',{role:'status'},'Дія недоступна. Перевір вибір об’єкта або слайда.'));
    results.scrollTop=0;
  }
  field.addEventListener('input',filter);
  field.addEventListener('keydown',event=>{
    if(event.key==='Enter'||event.key==='ArrowDown'){
      event.preventDefault();
      results.querySelector('button:enabled')?.focus();
    }
  });
  filter();
}
