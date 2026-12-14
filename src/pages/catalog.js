import { categories,modules } from '../core/module-registry/index.js';
import { textFields } from '../core/content/schema.js';
import { siteText } from '../core/content/index.js';
import { el,siteIcon } from '../components/ui.js';
import { artStyle,menuArt } from './catalog-art.js';

const categoryLabels=['Усі','Система','Офіс','Код','Графіка','Медіа','Інтернет'];
const excluded=new Set(['archiver','files','settings','cloud']);
const catalogDefaults=new Map(textFields.map(([key,,value])=>[key,value]));
const captions={
  windows:'Файли й папки',word:'Текстові документи',excel:'Електронні таблиці',powerpoint:'Презентації',
  vector:'Фігури й контури',raster:'Малювання та фото',python:'Програмування',browser:'Сайти й закладки'
};
const keywords={
  windows:'комп’ютер робочий стіл',word:'ворд текстовий редактор',excel:'ексель формули діаграми',
  powerpoint:'слайди презентація комп’ютерна презентація паверпоінт пауерпоінт power point',vector:'векторна графіка',
  raster:'растрова графіка малюнки',python:'пайтон пітон програмування'
};
const normalize=value=>value.toLocaleLowerCase('uk').replace(/['’ʼ]/g,'').trim();
const moduleNotes={
  windows:'Файли віртуального диска зберігаються окремо від «Моїх файлів».',
  browser:'Відкриває локальні навчальні сайти.'
};

function customText(key) {
  const value=siteText(key).trim();
  return value===catalogDefaults.get(key)?'':value;
}

function makeItem(id) {
  const module=modules.find(item=>item.id===id);
  const [name,description]=menuArt[id]||[module?.name,module?.description];
  const available=Boolean(module?.entry);
  return {
    ...module,id,available,
    name:siteText(`module.${id}.name`,name).trim()||name,
    description:siteText(`module.${id}.description`,description).trim(),
    defaultDescription:description,
    category:module?.category||categories[1],
    href:available?`#editor/${id}`:`#module/${id}`,
    color:module?.color||'#f3cb72'
  };
}

function artwork(item) {
  const art=menuArt[item.id]
    ?el('span',{className:'catalog-art',style:artStyle(item.id)})
    :el('span',{className:'catalog-art-fallback'},item.icon||'▦');
  return el('div',{className:'catalog-frame','aria-hidden':'true'},art);
}

function programCard(item) {
  const main=el('a',{className:'catalog-program-link',href:item.href},
    artwork(item),
    el('div',{className:'catalog-program-meta'},
      el('strong',{},item.name),
      item.available?el('span',{className:'catalog-caption','aria-hidden':'true'},captions[item.id]):
        el('span',{className:'catalog-card-state'},'У розробці')));
  const info=item.available
    ?el('a',{className:'catalog-about',href:`#module/${item.id}`,title:`Про програму «${item.name}»`},
      siteIcon('info'),el('span',{className:'catalog-sr'},`Про програму «${item.name}»`))
    :null;
  return el('article',{className:'catalog-tile',style:`--app-tint:${item.color}`},main,info);
}

export function catalog(root,latestWork) {
  const items=Object.keys(menuArt).filter(id=>!excluded.has(id)).map(makeItem);
  const resume=el('div',{className:'catalog-resume-slot',hidden:true});
  let current=0,query='';
  const list=el('div',{className:'catalog-grid'});
  const planned=el('div',{className:'catalog-grid'});
  const more=el('details',{className:'catalog-pending'},
    el('summary',{},siteIcon('clock'),'У розробці',siteIcon('down')),planned);
  const status=el('span',{className:'catalog-sr',role:'status','aria-atomic':'true'});
  const search=el('input',{className:'catalog-search-input',type:'search',name:'program',autocomplete:'off',
    placeholder:'Пошук програм…','aria-label':'Пошук програм',onInput:event=>{
      query=normalize(event.target.value).replace(/^\.(?=[a-z])/,'');
      render();
    }});
  function selectCategory(index){
    current=index;
    render();
  }
  const filters=el('div',{className:'catalog-filters',role:'group','aria-label':'Категорії програм'},
    ...categories.map((name,index)=>el('button',{className:'catalog-chip',type:'button',title:name,
      onClick:()=>selectCategory(index)},categoryLabels[index]||name)));
  const picker=el('select',{'aria-label':'Категорія програм',onChange:event=>selectCategory(event.target.selectedIndex)},
    ...categories.map((name,index)=>el('option',{value:index},name)));
  const pickerLabel=el('span',{'aria-hidden':'true'});
  const compact=el('div',{className:'catalog-picker'},siteIcon('filter'),pickerLabel,siteIcon('down'),picker);
  const reset=el('button',{type:'button',onClick:()=>{
    search.value='';
    query='';
    selectCategory(0);
    search.focus();
  }},'Показати всі програми');
  const hero=customText('catalog.hero');
  const title=siteText('catalog.title').trim()||'Каталог програм';
  const note=customText('catalog.note');
  root.append(
    el('section',{className:'catalog-hero'},
      el('div',{className:'catalog-hero-content'},
        el('h1',{},hero||title),
        el('div',{className:'catalog-actions'},
          el('a',{className:'button primary',href:'#practice'},siteIcon('book'),'Практичні роботи'),
          el('a',{className:'button catalog-files',href:'#files'},siteIcon('folder'),'Мої файли')))),
    resume,
    el('section',{className:'catalog-programs','aria-label':title},
      hero&&hero!==title&&customText('catalog.title')?el('h2',{className:'catalog-custom-title'},title):null,
      el('div',{className:'catalog-toolbar'},el('div',{className:'catalog-search'},siteIcon('search'),search),filters,compact),
      note?el('p',{className:'catalog-note'},note):null,status,list,more)
  );
  render();
  latestWork?.then(work=>{
    if(!work||!resume.isConnected)return;
    const item=items.find(item=>item.id===work.moduleId);
    if(!item)return;
    const fileName=work.name?.replace(/\.(?:word|sheets|slides|browser|raster|python)\.json$/i,'');
    const href=`#editor/${item.id}${work.fileId?'/'+work.fileId:''}`;
    resume.append(el('a',{className:'catalog-resume',href},
      el('span',{className:'catalog-resume-art','aria-hidden':'true'},
        el('span',{className:'catalog-art',style:artStyle(item.id)})),
      el('span',{className:'catalog-resume-copy'},el('strong',{},'Продовжити роботу'),
        el('span',{},fileName?`${item.name} · ${fileName}`:item.name)),
      siteIcon('right')));
    resume.hidden=false;
  });

  function render() {
    const found=items.filter(item=>(!current||item.category===categories[current])&&normalize([
      item.id,item.name,captions[item.id],keywords[item.id],item.description,item.defaultDescription,
      item.category,...(item.supportedFormats||[]),...(item.plannedFormats||[])
    ].join(' ')).includes(query));
    const browsing=!current&&!query;
    const available=found.filter(item=>item.available),upcoming=found.filter(item=>!item.available);
    list.replaceChildren(...(browsing?available:[...available,...upcoming]).map(programCard));
    if(!found.length)list.append(el('div',{className:'catalog-empty'},
      el('p',{},'Нічого не знайдено. Спробуй іншу назву або категорію.'),reset));
    picker.selectedIndex=current;
    pickerLabel.textContent=current?categoryLabels[current]:'Категорії';
    compact.classList.toggle('is-filtered',current!==0);
    more.hidden=!browsing||!upcoming.length;
    if(browsing&&!planned.childElementCount)planned.append(...upcoming.map(programCard));
    for(const [index,button] of [...filters.children].entries())button.setAttribute('aria-pressed',String(current===index));
    status.textContent=browsing?`Доступно програм: ${available.length}. У розробці: ${upcoming.length}.`:`Знайдено програм: ${found.length}.`;
  }
}

export function modulePage(root,id) {
  const module=modules.find(item=>item.id===id);
  const back=el('a',{href:'#catalog',className:'catalog-back'},siteIcon('back'),'До каталогу');
  if(!module||excluded.has(id)){
    root.append(back,el('h1',{},'Програму не знайдено'));
    return;
  }
  const item=makeItem(id);
  const formats=item.available?item.supportedFormats:item.plannedFormats;
  const description=item.description!==item.defaultDescription?item.description:
    item.available?moduleNotes[id]:item.description;
  root.append(back,el('section',{className:'catalog-module',style:`--app-tint:${item.color}`},
    artwork(item),
    el('div',{className:'catalog-module-content'},
      el('h1',{},item.name),
      item.available?null:el('p',{className:'catalog-module-state'},'У розробці'),
      description?el('p',{},description):null,
      formats?.length?el('div',{className:'catalog-formats','aria-label':item.available?'Формати':'Заплановані формати'},
        item.available?null:el('span',{className:'catalog-format-label'},'У плані'),
        ...formats.map(format=>el('span',{className:'catalog-format'},format))):null,
      item.available?el('a',{className:'button primary',href:item.href},'Відкрити',
        siteIcon('right')):null)));
}
