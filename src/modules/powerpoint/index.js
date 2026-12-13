import { mountPresentationOffline } from '../../app/presentation-offline.js';
import { isHostedSite } from '../../core/platform.js';
import { button,decorate,icon } from './controls.js';
import { commandSearch } from './search.js';
import { office,el,cleanName,clamp } from '../office/shared.js';
import { blank,read,slide,object,imageData,toPptx,safeLink,SLIDE_TRANSITIONS,SLIDE_ASPECTS,SLIDE_FONTS,SLIDE_LAYOUTS,SLIDE_THEMES,
  ANIMATION_EFFECTS,ANIMATION_TRIGGERS,animationFor,orderedAnimations } from './model.js';
import { bindSlideCanvas,objectLabel,renderSlide } from './canvas.js';
import { showSlides } from './show.js';
import { printSlides } from './print.js';
import { bindFilmReorder } from './film-reorder.js';
import { bindInlineText } from './inline-text.js';
import { editChart } from './charts.js';
import { formulaImage } from './formula.js';
import { mediaAccept,mediaType,readMedia } from './media.js';
import { clearRunOverrides } from './rich-text.js';

const slideLimit=50,objectLimit=50,maxProjectBytes=18*1024*1024;
const shapeLabels={rect:'Прямокутник',roundRect:'Заокруглений',ellipse:'Еліпс',triangle:'Трикутник',diamond:'Ромб',arrow:'Стрілка',line:'Лінія',star:'Зірка'};
const transitions=Object.entries(SLIDE_TRANSITIONS);
const panelLabels={quick:'Об’єкт',effects:'Ефекти',more:'Ще',arrange:'Упорядкувати',shapes:'Фігури',paragraph:'Абзац',home:'Основна',slides:'Слайди',insert:'Вставлення',design:'Дизайн',transitions:'Переходи',show:'Показ',object:'Властивості об’єкта',layers:'Шари',animation:'Анімація',view:'Вигляд',review:'Рецензування',background:'Тло'};
const field=(label,control)=>el('label',{className:'ppt-field'},el('span',{},label),control);
const select=(value,options,onChange)=>el('select',{onChange:event=>onChange(event.target.value)},
  ...options.map(([id,label])=>el('option',{value:id,selected:String(id)===String(value)},label)));
const number=(value,min,max,onChange,step=1)=>el('input',{type:'number',min,max,step,value,onChange:event=>onChange(clamp(event.target.value,min,max))});
const color=(value,onChange)=>el('input',{type:'color',value,onChange:event=>onChange(event.target.value)});
const pressed=(label,value,onClick)=>button(label,onClick,{'aria-pressed':String(Boolean(value))});
const section=(title,...children)=>el('section',{className:'ppt-section'},el('h3',{},title),...children);
const commands=(...children)=>el('div',{className:'ppt-commands'},...children);

export function isGitHubPages(page=globalThis.location){
  return isHostedSite(page)&&page.hostname.endsWith('.github.io');
}

export function mount(root,context){
  const app=office(root,context,{id:'powerpoint',label:'Презентації',blank,read,ext:'.slides.json',accept:'.slides.json,.pptx'});
  const phone=matchMedia('(max-width: 760px), (max-width: 1000px) and (pointer: coarse)');
  const offline=button('',()=>openForm(offline.textContent,el('p',{},offline.title)),{className:'ppt-ready',hidden:true});
  mountPresentationOffline(app.host,context.filesystem,(mode,message)=>{
    const cached=mode==='cached';
    offline.replaceChildren(icon(cached?'HardDrive':'WifiOff'),cached?'Офлайн-копія':'Офлайн у вкладці');
    offline.hidden=false;offline.title=message;offline.setAttribute('aria-label',offline.textContent+'. '+message);
  });
  let active=0,selected=-1,opened=null,inspector='style',clipboard=null,snap=true,themeScope='deck',layerSelection=new Set(),closeShow;
  const dialogs=new Set(),thumbnails=new Map(),panelButtons=new Map();
  let filmOrder=[],pendingImageSlide=null,revealResume=false;
  let textEditor,textDraft=false,zoom=100,sorter=false,ribbonTab='home',grid=false,ruler=false,notesVisible=false;
  const originalChange=app.change;
  app.change=(action,redraw=true)=>{textEditor?.commit();commitNotes();originalChange(action,redraw);};
  const current=()=>app.state.slides[active];
  const item=()=>current().objects[selected];
  const aspect=()=>app.state.aspect||'wide';
  const themes=()=>({...SLIDE_THEMES,...app.state.customThemes});
  const deckTheme=()=>themes()[app.state.theme]||SLIDE_THEMES.classic;
  const selection=()=>[...new Set([selected,...layerSelection])].filter(index=>current().objects[index]);

  const film=el('div',{className:'slide-film',role:'list','aria-label':'Мініатюри слайдів'});
  const filmStatus=el('span',{className:'ppt-film-status',role:'status'});
  const filmInstructions=el('span',{className:'ppt-film-status',id:'ppt-film-instructions'},
    'Перетягни ручку або натисни клавішу зі стрілкою, щоб перемістити слайд.');
  const filmRow=el('div',{className:'ppt-film-row'},film,
    button('Слайд',()=>addSlide('heading'),{className:'ppt-new-slide',title:'Додати слайд (Ctrl+M)','aria-label':'Додати слайд','aria-keyshortcuts':'Control+M Meta+M'}));
  const canvas=el('div',{className:'slide-canvas ppt-editor-canvas',tabindex:0,'aria-label':'Полотно поточного слайда'});
  const workspace=el('div',{className:'slide-workspace ppt-workspace'},canvas);
  const notesEditor=el('textarea',{className:'ppt-notes-editor',rows:1,maxlength:8000,
    placeholder:'Тут пишіть нотатки для доповідача','aria-label':'Нотатки під слайдом'});
  let notesSlide=null,notesEditing=false;
  function commitNotes(){
    if(!notesSlide||notesSlide.notes===notesEditor.value||!app.state.slides.includes(notesSlide))return;
    const value=notesEditor.value.slice(0,8000);
    if(notesEditing){notesSlide.notes=value;app.markDirty();}
    else{originalChange(()=>{notesSlide.notes=value;},false);notesEditing=true;}
  }
  notesEditor.addEventListener('input',commitNotes);
  notesEditor.addEventListener('blur',()=>{commitNotes();notesEditing=false;});
  const rulerX=el('div',{className:'ppt-ruler ppt-ruler-x','aria-hidden':'true',hidden:true});
  const rulerY=el('div',{className:'ppt-ruler ppt-ruler-y','aria-hidden':'true',hidden:true});
  for(let i=0;i<=10;i++)rulerX.append(el('span',{},String(i*10)));
  for(let i=0;i<=6;i++)rulerY.append(el('span',{},String(i*10)));
  workspace.append(rulerX,rulerY);
  const contextBar=el('div',{className:'ppt-context',hidden:true});
  const slideCount=el('span',{className:'ppt-slide-count','aria-live':'polite'});
  const zoomValue=button('',()=>setZoom(100),{'aria-label':'Масштаб 100%'});
  zoomValue.textContent='100%';
  const notesToggle=button('Нотатки',()=>displayToggle('notes'),{title:'Нотатки під слайдом','aria-label':'Нотатки під слайдом','aria-pressed':'false'});
  const viewbar=el('div',{className:'ppt-viewbar'},slideCount,
    notesToggle,
    button('Огляд',()=>toggleSorter(),{title:'Огляд слайдів','aria-label':'Огляд слайдів'}),
    button('−',()=>setZoom(zoom-25),{'aria-label':'Зменшити масштаб'}),zoomValue,
    button('+',()=>setZoom(zoom+25),{'aria-label':'Збільшити масштаб'}),
    button('Показ',()=>present(active),{className:'ppt-quick-show','aria-label':'Показ із поточного слайда'}));
  const panelTitle=el('strong',{id:'ppt-drawer-title',tabindex:-1});
  const panelBody=el('div',{className:'ppt-drawer-content'});
  const drawer=el('section',{id:'ppt-drawer',className:'ppt-drawer','aria-labelledby':'ppt-drawer-title',hidden:true},
    el('div',{className:'ppt-drawer-heading'},panelTitle,button('✕',()=>closePanel(true),{'aria-label':'Закрити інструменти'})),panelBody);
  app.body.append(filmRow,workspace,contextBar,notesEditor,filmStatus,filmInstructions);
  const ribbon=el('div',{id:'ppt-command-ribbon',className:'ppt-ribbon','aria-label':'Команди вибраної вкладки'});
  const ribbonToggle=button('⌃',()=>setRibbonCollapsed(!ribbon.hidden),{className:'ppt-ribbon-toggle',
    title:'Згорнути стрічку','aria-label':'Згорнути стрічку','aria-controls':ribbon.id,'aria-expanded':'true'});
  const top=app.host.querySelector('.office-top');
  top.querySelector(':scope > strong').remove();
  const nameInput=top.querySelector('input[aria-label="Назва роботи"]');
  const back=top.querySelector('a');
  back.replaceChildren(icon('ArrowLeft'));back.title='До каталогу';
  nameInput.before(app.menu);
  for(const [label,glyph] of [['Скасувати','Undo2'],['Повторити','Redo2']]){
    const control=top.querySelector('button[aria-label="'+label+'"]');
    control.replaceChildren(icon(glyph));
  }
  const editTop=button('Показ',()=>present(active),{title:'Показ з поточного слайда (Shift+F5)',className:'ppt-start','aria-label':'Показ'});
  const slidePicker=button('',()=>{closePanel();toggleSorter();},{'aria-label':'Огляд слайдів'});
  const previous=button('‹',()=>selectSlide(active-1),{'aria-label':'Попередній слайд'});
  const next=button('›',()=>selectSlide(active+1),{'aria-label':'Наступний слайд'});
  nameInput.after(el('div',{className:'ppt-landscape-slides'},previous,slidePicker,next));
  if(isGitHubPages()){
    top.append(button('Поділитися',sharePptx,{className:'ppt-share',title:'Поділитися презентацією (.pptx)',
      'aria-label':'Поділитися','aria-haspopup':'dialog'}));
    app.menu.querySelector(':scope > div').append(button('Поділитися',sharePptx,{'aria-haspopup':'dialog'}));
  }
  top.append(editTop);
  app.host.insertBefore(viewbar,app.host.querySelector('.office-status'));
  const importNote=button('Деталі імпорту',showImportWarnings,{className:'ppt-import-note',hidden:true});
  app.tools.classList.add('ppt-dock');
  app.tools.setAttribute('role','group');
  app.tools.setAttribute('aria-label','Інструменти презентації');
  let panelOpener=null;
  const desktopTabs=['home','insert','design','transitions','animation','review','view'];
  const mobileTabs=['home','insert','design','effects','more'];
  const searchButton=button('Усі команди',findCommand,{className:'ppt-search-open',title:'Усі команди (Ctrl+K)','aria-keyshortcuts':'Control+k Meta+k'});
  function placeTabs(){
    panelButtons.clear();
    app.tools.replaceChildren();
    for(const key of phone.matches?mobileTabs:desktopTabs){
      const tab=button(panelLabels[key],event=>{
        if(phone.matches){togglePanel(key,event.currentTarget,event.detail===0);return;}
        ribbonTab=key;
        setRibbonCollapsed(false);
        if(opened&&opened!==key)closePanel();
        if(['design','transitions','animation','review'].includes(key))openPanel(key,event.currentTarget);
        renderRibbon();
      },{'aria-controls':phone.matches?'ppt-drawer':ribbon.id,'aria-pressed':'false',title:panelLabels[key]});
      panelButtons.set(key,tab);
      app.tools.append(tab);
    }
    if(!phone.matches)app.tools.append(searchButton,ribbonToggle);
  }
  const saveLabel=app.host.querySelector('.office-status');
  const saveInfo=()=>openForm('Автозбереження',el('p',{},saveLabel.textContent+'. Робота зберігається у «Моїх файлах» цього браузера. Для перенесення на інший пристрій вибери «Файл → Завантажити проєкт».'));
  const saveButton=button('',saveInfo,{className:'ppt-save-info',title:'Стан збереження'});
  saveButton.append(saveLabel);
  nameInput.after(el('div',{className:'ppt-health'},saveButton,offline));
  const zoomRange=el('input',{type:'range',min:50,max:250,step:5,value:100,'aria-label':'Масштаб слайда',
    onInput:event=>setZoom(Number(event.currentTarget.value),false)});
  viewbar.insertBefore(zoomRange,viewbar.lastChild);

  filmRow.append(button('⌄',()=>openPanel('slides'),{className:'ppt-layout-toggle','aria-label':'Макети слайдів'}));
  app.menu.querySelector(':scope > div').append(
    button('Експорт PowerPoint (.pptx)',exportPptx),
    button('Друк / PDF',()=>app.run(()=>printSlides(app.state))),importNote,
    button('Усі команди',findCommand));
  for(const node of app.menu.querySelectorAll('summary,button'))if(!node.querySelector('svg'))decorate(node);
  app.host.addEventListener('pointerdown',event=>{
    if(app.menu.open&&!app.menu.contains(event.target))app.menu.open=false;
  });
  app.menu.addEventListener('keydown',event=>{
    if(event.key==='Escape'){event.preventDefault();app.menu.open=false;app.menu.querySelector('summary').focus();}
  });

  function hasRoom(extras=0){
    if(new Blob([JSON.stringify(app.state)]).size+extras<=maxProjectBytes)return true;
    app.notify('Проєкт завеликий. Зменш кількість або розмір зображень.');
    return false;
  }
  function changeObject(action){
    if(item())app.change(()=>action(item()));
  }
  function changeSlide(action){
    app.change(()=>action(current()));
  }
  function selectSlide(index,reveal=true){
    if(index<0||index>=app.state.slides.length)return;
    textEditor?.commit();commitNotes();
    active=index;selected=-1;layerSelection.clear();render();
    if(reveal)scrollToSlide();
  }
  function addSlide(layout){
    if(app.state.slides.length>=slideLimit)return app.notify('У презентації може бути до 50 слайдів.');
    app.change(()=>{
      app.state.slides.splice(active+1,0,slide(layout,deckTheme()));
      active++;selected=-1;layerSelection.clear();
    });
    if(phone.matches)closePanel();scrollToSlide();
  }
  function duplicateSlide(){
    if(app.state.slides.length>=slideLimit)return app.notify('У презентації може бути до 50 слайдів.');
    if(!hasRoom(new Blob([JSON.stringify(current())]).size))return;
    app.change(()=>{
      app.state.slides.splice(active+1,0,structuredClone(current()));
      active++;selected=-1;layerSelection.clear();
    });
    scrollToSlide();
  }
  function reorderSlide(from,to){
    const slides=app.state.slides;
    if(from===to||!slides[from]||!slides[to])return false;
    const editing=current();
    let moved=false;
    app.change(()=>{
      const [moving]=slides.splice(from,1);
      slides.splice(to,0,moving);
      active=slides.indexOf(editing);
      moved=true;
    });
    return moved;
  }
  function moveSlide(to){
    reorderSlide(active,to);
    scrollToSlide();
  }
  function deleteSlide(){
    if(app.state.slides.length<2)return;
    openForm('Видалити слайд?',el('p',{},`Слайд ${active+1} буде вилучено з презентації.`),()=>{
      app.change(()=>{
        app.state.slides.splice(active,1);
        active=Math.min(active,app.state.slides.length-1);selected=-1;layerSelection.clear();
      });
    },'Видалити');
  }
  function addObject(next){
    if(current().objects.length>=objectLimit){app.notify('На слайді може бути до 50 об’єктів.');return false;}
    if(!hasRoom(new Blob([JSON.stringify(next)]).size))return false;
    app.change(()=>{
      const animation=animationFor(next.animation);
      if(animation.effect!=='none'){
        const entries=orderedAnimations(current().objects);
        updateAnimationOrder(entries);
        next.animation={...animation,order:entries.length+1};
      }
      current().objects.push(next);selected=current().objects.length-1;layerSelection.clear();
    });
    if(phone.matches||opened==='shapes')closePanel();
    return true;
  }
  function insertShape(type){
    const palette=deckTheme();
    const next=object(type);
    if(palette&&app.state.theme!=='classic'){next.fill=palette.accent;next.stroke=palette.accent;}
    addObject(next);
  }
  function deleteObject(index=selected){
    if(!current().objects[index])return;
    app.change(()=>{
      current().objects.splice(index,1);
      updateAnimationOrder(orderedAnimations(current().objects));
      selected=-1;layerSelection.clear();
    });
  }
  function rollCopy(value){
    const next=structuredClone(value);
    next.x=clamp(next.x+24,0,960-next.w);
    next.y=clamp(next.y+24,0,540-next.h);
    return next;
  }
  function cutObjects(){copyObject(false);deleteSelection();}
  function duplicateObjects(){copyObject(false);pasteObjects();}
  function copyObject(announce=true){
    if(!item())return;
    textEditor?.commit();
    clipboard=selection().map(index=>structuredClone(current().objects[index]));renderPanel();renderRibbon();
    if(announce)app.notify(clipboard.length>1?'Об’єкти скопійовано.':'Об’єкт скопійовано.');
  }
  function pasteObjects(){
    if(!clipboard?.length)return;
    if(current().objects.length+clipboard.length>objectLimit)return app.notify('На слайді може бути до 50 об’єктів.');
    if(!hasRoom(new Blob([JSON.stringify(clipboard)]).size))return;
    const copies=clipboard.map(rollCopy),groups=new Map();
    for(const copy of copies)if(copy.group){
      if(!groups.has(copy.group))groups.set(copy.group,newGroupId());
      copy.group=groups.get(copy.group);
    }
    app.change(()=>{
      layerSelection.clear();
      for(const copy of copies){current().objects.push(copy);layerSelection.add(current().objects.length-1);}
      selected=current().objects.length-1;
      updateAnimationOrder(orderedAnimations(current().objects));
    });
  }
  function newGroupId(){return 'group-'+Array.from(crypto.getRandomValues(new Uint8Array(8)),value=>value.toString(16).padStart(2,'0')).join('');}
  function groupObjects(){
    const indexes=selection();
    if(indexes.length<2)return;
    const id=newGroupId();
    app.change(()=>{for(const index of indexes)current().objects[index].group=id;});
  }
  function ungroupObjects(){
    const ids=new Set(selection().map(index=>current().objects[index].group).filter(Boolean));
    app.change(()=>{for(const target of current().objects)if(ids.has(target.group))delete target.group;});
  }
  function selectObject(index,event){
    textEditor?.commit();
    if(index<0){selected=-1;layerSelection.clear();renderSelection();return;}
    const target=current().objects[index];
    if(!target)return;
    if(!phone.matches&&ribbonTab==='insert'&&target.type==='text'&&!opened)ribbonTab='home';
    const indexes=target.group?current().objects.flatMap((o,i)=>o.group===target.group?[i]:[]):[index];
    if(event?.shiftKey||event?.ctrlKey||event?.metaKey){
      if(!layerSelection.size&&selected>=0)layerSelection.add(selected);
      const remove=indexes.every(i=>layerSelection.has(i));
      for(const i of indexes)if(remove)layerSelection.delete(i);else layerSelection.add(i);
      selected=remove?[...layerSelection].at(-1)??-1:index;
    }else{
      layerSelection=new Set(indexes);selected=index;
    }
    renderSelection();
  }
  function deleteSelection(){
    const indexes=new Set(selection());
    if(!indexes.size)return;
    app.change(()=>{
      current().objects=current().objects.filter((_,index)=>!indexes.has(index));
      selected=-1;layerSelection.clear();updateAnimationOrder(orderedAnimations(current().objects));
    });
  }
  function toggleSorter(){
    textEditor?.commit();sorter=!sorter;
    app.host.classList.toggle('ppt-sorter',sorter);placeFilm();renderRibbon();
    updateFilm();
    if(!sorter)scrollToSlide();
  }
  function setZoom(value,redraw=true){
    zoom=clamp(value,50,250);canvas.style.setProperty('--ppt-zoom',String(zoom/100));
    zoomRange.value=zoom;zoomValue.textContent=zoom+'%';
    if(redraw){renderPanel();renderRibbon();}
  }
  function displayToggle(key){
    if(key==='grid')grid=!grid;
    if(key==='ruler')ruler=!ruler;
    if(key==='notes')notesVisible=!notesVisible;
    syncView();renderPanel();renderRibbon();
  }
  function syncView(){
    canvas.classList.toggle('ppt-grid-overlay',grid);
    rulerX.hidden=rulerY.hidden=!ruler;
    notesEditor.hidden=!notesVisible;
    notesToggle.setAttribute('aria-pressed',String(notesVisible));
  }
  function setRibbonCollapsed(collapsed){
    ribbon.hidden=collapsed;
    ribbonToggle.replaceChildren(icon(collapsed?'ChevronDown':'ChevronUp'));
    ribbonToggle.title=collapsed?'Розгорнути стрічку':'Згорнути стрічку';
    ribbonToggle.setAttribute('aria-label',ribbonToggle.title);
    ribbonToggle.setAttribute('aria-expanded',String(!collapsed));
  }
  function editOnSlide(index=selected){
    if(current().objects[index]?.type!=='text')return;
    textEditor?.commit();if(phone.matches)closePanel();
    if(sorter)toggleSorter();
    if(!phone.matches)setRibbonCollapsed(false);
    selected=index;layerSelection.clear();renderSelection();textDraft=false;
    ribbonTab='home';textEditor.start(index);app.host.classList.add('ppt-text-editing');renderContext();renderRibbon();
  }
  function insertText(){
    const palette=deckTheme(),target={...object(),text:'',color:palette.text,font:palette.font||'Arial',size:palette.bodySize||32};
    if(addObject(target))editOnSlide(selected);
  }
  function insertSymbol(emoji=false){
    const symbols=emoji?['😀','😂','😉','🎉','🚀','💡','📚','🎨','🎵','🌍','🐱','🌈','🔥','👍','🤖','💻','🎮','🌱']:['★','♥','✓','✕','→','←','↑','↓','☀','☁','⚑','♬','☺','⚽','⚡','✿','●','■','▲','◆','∞','π','°','©'];
    const dialog=openForm(emoji?'Emoji':'Символи',el('div',{className:'ppt-symbol-grid'},...symbols.map(symbol=>
      button(symbol,()=>{
        if(addObject({...object(),text:symbol,x:350,y:170,w:260,h:190,size:110,align:'center'}))dialog.close();
      },{'aria-label':'Символ '+symbol,className:'ppt-symbol'}))),null);
  }
  function insertWordArt(){
    const text=el('input',{maxlength:160,'aria-label':'Текст WordArt',placeholder:'Наприклад: Інформатика'});
    const effect=select('shadow',[['shadow','Тінь'],['outline','Контур'],['raised','Об’єм']],()=>{});
    const ink=color('#a2442c',()=>{});
    openForm('WordArt',[field('Текст',text),field('Ефект',effect),field('Колір',ink)],()=>{
      if(!text.value.trim())throw Error('Уведи текст.');
      return addObject({...object(),text:text.value.trim(),art:effect.value,color:ink.value,bold:true,size:64,align:'center'});
    },'Вставити',text);
  }
  function insertFormula(target=null){
    const text=el('input',{maxlength:200,'aria-label':'Формула',placeholder:'x² + y² = r²',value:target?.formula||''});
    const ink=color(target?.formulaInk||'#172033',()=>refresh());
    const signs=['±','×','÷','√','π','∞','≤','≥','≠','≈','∑','∫','α','β','Δ','²','³','₁','₂','½'];
    const templates=[['Дріб','\frac{a}{b}'],['Корінь','\sqrt{x}'],['Степінь','x^{2}'],['Індекс','a_{1}']];
    const preview=el('div',{className:'ppt-formula-preview','aria-label':'Попередній перегляд формули'});
    const refresh=()=>{
      if(!text.value.trim()){preview.textContent='Попередній перегляд';return;}
      try{preview.replaceChildren(el('img',{src:formulaImage(text.value,ink.value).src,alt:text.value}));}
      catch(error){preview.textContent=error.message;}
    };
    const insert=sign=>{
      const start=text.selectionStart??text.value.length,end=text.selectionEnd??start;
      if(text.value.length-(end-start)+sign.length>200)return;
      text.setRangeText(sign,start,end,'end');text.focus();refresh();
    };
    text.addEventListener('input',refresh);refresh();
    openForm(target?'Редагувати формулу':'Формула',[
      field('Вираз',text),field('Колір',ink),
      commands(...templates.map(([label,value])=>button(label,()=>insert(value)))),
      el('div',{className:'ppt-symbol-grid'},...signs.map(sign=>button(sign,()=>insert(sign)))),preview],()=>{
      const value=text.value.trim();
      const {src,ratio}=formulaImage(value,ink.value);
      if(target){
        if(!hasRoom(Math.max(0,src.length-target.src.length)))return false;
        changeObject(o=>Object.assign(o,{src,formula:value,formulaInk:ink.value,alt:value}));return;
      }
      const h=clamp(580/ratio,45,200),w=clamp(h*ratio,30,800);
      return addObject({...object('image'),src,x:(960-w)/2,y:(540-h)/2,w,h,fit:'contain',formula:value,formulaInk:ink.value,alt:value});
    },target?'Застосувати':'Вставити',text);
  }
  let pendingMedia;
  const mediaInput=el('input',{type:'file',hidden:true,onChange:async event=>{
    const file=event.currentTarget.files[0],pending=pendingMedia;
    event.currentTarget.value='';pendingMedia=null;
    if(file&&pending)await addMediaFile(file,pending.kind,pending.target);
  }});
  app.host.append(mediaInput);
  function insertMedia(kind){
    pendingMedia={kind,target:current()};
    mediaInput.accept=mediaAccept[kind];mediaInput.click();
  }
  async function addMediaFile(file,kind,target){
    try{
      const data=await readMedia(file,kind);
      if(!app.host.isConnected||!app.state.slides.includes(target))return;
      if(current()!==target)selectSlide(app.state.slides.indexOf(target));
      addObject({...object(kind),...data});
    }catch(error){if(app.host.isConnected)app.notify(error.message);}
  }
  async function insertFromLibrary(){
    const target=current();
    try{
      const files=(await context.filesystem.listFiles()).filter(file=>/\.(png|jpe?g|webp)$/i.test(file.name)||mediaType(file.name));
      if(!app.host.isConnected||!app.state.slides.includes(target))return;
      const entries=files.slice(0,150).map(file=>button(file.name,async()=>{
        dialog.close();
        try{
        const blob=file.blob||((await context.filesystem.getFile(file.id))?.blob);
        if(!blob||!app.host.isConnected||!app.state.slides.includes(target))return;
        const local=new File([blob],file.name,{type:blob.type});
        const kind=mediaType(file.name);
        if(kind)await addMediaFile(local,kind,target);
        else {
          const {src,ratio}=await imageData(local);
          if(!app.host.isConnected||!app.state.slides.includes(target))return;
          if(current()!==target)selectSlide(app.state.slides.indexOf(target));
          const w=clamp(ratio*260,40,620),h=clamp(w/ratio,40,360);
          addObject({...object('image'),src,w,h,alt:file.name.slice(0,120),fit:'contain'});
        }
        }catch(error){if(app.host.isConnected)app.notify(error.message);}
      }));
      const dialog=openForm('Бібліотека з «Моїх файлів»',el('div',{className:'ppt-find-results'},...entries,
        entries.length?null:el('p',{},'Імпортуй зображення, аудіо або відео до «Моїх файлів».')));
    }catch(error){if(app.host.isConnected)app.notify(error.message);}
  }
  function chartDialog(target=null){
    textEditor?.commit();
    const targetSlide=current();
    const dialog=editChart({host:app.host,initial:target?.chart,notify:app.notify,onSubmit:result=>{
      if(!app.state.slides.includes(targetSlide))return false;
      active=app.state.slides.indexOf(targetSlide);
      if(!hasRoom(Math.max(0,result.src.length-(target?.src.length||0))))return false;
      if(target&&targetSlide.objects.includes(target))app.change(()=>Object.assign(target,result));
      else return addObject({...object('image'),x:100,y:95,w:760,h:405,fit:'contain',...result});
    }});
    dialogs.add(dialog);dialog.addEventListener('close',()=>dialogs.delete(dialog),{once:true});
  }
  function shiftLayer(to){
    if(!item()||to===selected)return;
    app.change(()=>{
      updateAnimationOrder(orderedAnimations(current().objects));
      const [moving]=current().objects.splice(selected,1);
      current().objects.splice(to,0,moving);selected=to;layerSelection.clear();
    });
  }
  function updateAnimationOrder(entries){
    for(const [index,{object:target}] of entries.entries()){
      if(target.animation?.order!==index+1)target.animation={...animationFor(target.animation),order:index+1};
    }
  }
  function setAnimation(patch){
    const target=item();
    if(!target)return;
    const entries=orderedAnimations(current().objects);
    const next=animationFor({...animationFor(target.animation),...patch});
    app.change(()=>{
      if(next.effect==='none'){
        delete target.animation;
        updateAnimationOrder(entries.filter(entry=>entry.object!==target));
      }else{
        target.animation=next;
        if(!entries.some(entry=>entry.object===target))entries.push({object:target});
        updateAnimationOrder(entries);
      }
    });
  }
  function moveAnimation(index,direction){
    const entries=orderedAnimations(current().objects);
    const to=index+direction;
    if(!entries[index]||!entries[to])return;
    app.change(()=>{
      const [moving]=entries.splice(index,1);
      entries.splice(to,0,moving);
      updateAnimationOrder(entries);
    });
  }

  function openForm(title,content,apply,applyLabel='Готово',focus=null){
    const error=el('p',{className:'ppt-error',role:'alert',hidden:true});
    const form=el('form',{onInput:()=>{error.hidden=true;},onSubmit:event=>{
      event.preventDefault();
      try{if(!apply||apply()!==false)dialog.close();}
      catch(problem){error.hidden=false;error.textContent=problem.message;}
    }},el('div',{className:'ppt-dialog-content'},content,error),
    el('div',{className:'ppt-dialog-actions'},apply?
      [button('Скасувати',()=>dialog.close()),decorate(el('button',{type:'submit',className:'ppt-primary'},applyLabel))]:
      button('Закрити',()=>dialog.close(),{className:'ppt-primary'})));
    const dialog=el('dialog',{className:'office-dialog ppt-dialog','aria-label':title},
      el('header',{className:'ppt-dialog-heading'},el('h2',{},title),button('✕',()=>dialog.close(),{'aria-label':'Закрити',autofocus:!focus})),form);
    dialogs.add(dialog);
    dialog.addEventListener('close',()=>{dialogs.delete(dialog);dialog.remove();},{once:true});
    app.host.append(dialog);dialog.showModal();
    if(focus){focus.focus({preventScroll:true});focus.setSelectionRange(focus.value.length,focus.value.length);}
    return dialog;
  }
  function editText(target=item(),fresh=false){
    if(!target||target.type!=='text')return;
    const input=el('textarea',{maxlength:5000,rows:5,'aria-label':'Текст на слайді'},fresh?'':target.text);
    openForm(fresh?'Додати текст':'Редагувати текст',input,()=>{
      if(fresh){
        const palette=deckTheme();
        return addObject({...target,text:input.value,color:palette?.text||target.color});
      }
      app.change(()=>{target.text=input.value;delete target.runs;});
    },fresh?'Додати':'Застосувати',input);
  }
  function editTable(target=item(),fresh=false){
    if(!target||target.type!=='table')return;
    let grid=target.cells.map(row=>[...row]);
    const cells=el('div',{className:'ppt-table-scroll'});
    const header=el('input',{type:'checkbox',checked:target.head});
    function resize(rows,columns){
      grid=Array.from({length:rows},(_,row)=>Array.from({length:columns},(_,column)=>grid[row]?.[column]||''));
      buildGrid();
    }
    function buildGrid(){
      cells.replaceChildren(el('table',{},el('tbody',{},...grid.map((row,r)=>el('tr',{},...row.map((value,c)=>
        el('td',{},el('input',{value,maxlength:200,'aria-label':`Рядок ${r+1}, стовпець ${c+1}`,onInput:event=>{grid[r][c]=event.target.value;}}))))))));
    }
    buildGrid();
    const size=el('div',{className:'ppt-field-grid'},
      field('Рядки',select(grid.length,Array.from({length:10},(_,i)=>[i+1,i+1]),value=>resize(Number(value),grid[0].length))),
      field('Стовпці',select(grid[0].length,Array.from({length:8},(_,i)=>[i+1,i+1]),value=>resize(grid.length,Number(value)))),
      el('label',{className:'ppt-check'},header,'Виділити перший рядок'));
    openForm(fresh?'Додати таблицю':'Редагувати таблицю',[size,cells],()=>{
      if(fresh)return addObject({...target,cells:grid,head:header.checked});
      app.change(()=>{target.cells=grid;target.head=header.checked;});
    },fresh?'Додати':'Застосувати');
  }
  function editLink(){
    const target=item();
    if(!target)return;
    const value=el('input',{type:'text',inputmode:'url',placeholder:'https://…',maxlength:2000,value:target.link||''});
    openForm('Гіперпосилання',field('Адреса посилання',value),()=>{
      const raw=value.value.trim(),link=safeLink(raw);
      if(raw&&!link)throw Error('Введи повну адресу з https://, http:// або mailto:.');
      app.change(()=>{target.link=link;});
    });
  }
  function editNotes(){
    const target=current(),input=el('textarea',{maxlength:8000,rows:7,'aria-label':'Нотатки доповідача'},target.notes||'');
    openForm('Нотатки доповідача',input,()=>app.change(()=>{target.notes=input.value;}),'Зберегти');
  }
  function editTitle(){
    const target=current(),input=el('input',{maxlength:120,value:target.title||''});
    openForm('Назва слайда',field('Назва в переліку слайдів',input),()=>app.change(()=>{target.title=input.value.trim();}),'Зберегти',input);
  }
  function showImportWarnings(){
    const warnings=app.state.importWarnings||[];
    openForm('Імпорт PPTX',el('ul',{className:'ppt-import-warnings'},...warnings.map(text=>el('li',{},text))));
  }
  function findText(){
    const query=el('input',{type:'search',maxlength:150,placeholder:'Що знайти'});
    const replacement=el('input',{maxlength:150,placeholder:'Заміна'});
    const results=el('div',{className:'ppt-find-results','aria-live':'polite'});
    function matcher(){
      if(!query.value)return null;
      const literal=[...query.value].map(character=>'\\^$.*+?()[]{}|'.includes(character)?'\\'+character:character).join('');
      return new RegExp(literal,'giu');
    }
    function textFields(){
      return app.state.slides.flatMap((target,slideIndex)=>target.objects.flatMap((o,index)=>{
        if(o.type==='text')return [{slideIndex,index,source:o.text,max:5000,set:value=>{o.text=value;}}];
        if(o.type==='table')return o.cells.flatMap(row=>row.map((source,column)=>
          ({slideIndex,index,source,max:200,set:value=>{row[column]=value;}})));
        return [];
      }));
    }
    function refresh(){
      const pattern=matcher();
      if(!pattern){results.replaceChildren();return;}
      const hits=textFields().filter(entry=>entry.source.search(pattern)>=0);
      results.replaceChildren(el('p',{},hits.length?`Збігів у блоках і комірках: ${hits.length}.`:'Збігів немає.'),
        ...hits.slice(0,60).map(hit=>button(`Слайд ${hit.slideIndex+1} · ${hit.source.trim().slice(0,52)}`,()=>{
          dialog.close();closePanel();selectSlide(hit.slideIndex);selected=hit.index;renderSelection();
        })));
    }
    query.addEventListener('input',refresh);
    const dialog=openForm('Знайти й замінити',
      [el('div',{className:'ppt-field-grid'},field('Знайти',query),field('Замінити на',replacement)),results],()=>{
        const pattern=matcher();
        if(!pattern)throw Error('Введи текст для пошуку.');
        const changes=textFields().flatMap(field=>{
          const value=field.source.replace(pattern,()=>replacement.value);
          return value===field.source?[]:[{...field,value}];
        });
        if(!changes.length)throw Error('Немає тексту, який зміниться після заміни.');
        if(changes.some(change=>change.value.length>change.max))throw Error('Після заміни текст не вміститься в ліміт блока або комірки.');
        if(!hasRoom(changes.reduce((sum,change)=>sum+Math.max(0,change.value.length-change.source.length)*3,0)))return false;
        app.change(()=>{for(const change of changes)change.set(change.value);});
        app.notify(`Змінено текстових блоків або комірок: ${changes.length}.`);
      },'Замінити все',query);
  }
  function editSelected(index=selected){
    selected=index;
    if(item()?.type==='text')editOnSlide(index);
    else if(item()?.type==='table')editTable();
    else if(item()?.chart)chartDialog(item());
    else if(item()?.formula)insertFormula(item());
    else if(item())openPanel('object');
  }
  const imageInput=el('input',{type:'file',accept:'image/png,image/jpeg,image/webp',hidden:true,onChange:async event=>{
    const file=event.target.files[0],target=pendingImageSlide;
    pendingImageSlide=null;event.target.value='';
    if(!file)return;
    let prepared;
    await app.run(async()=>{
      const image=await imageData(file);
      if(!app.host.isConnected||!app.state.slides.includes(target))return;
      const width=Math.max(20,Math.min(620,360*image.ratio));
      const height=clamp(width/image.ratio,20,360);
      if(target.objects.length>=objectLimit)throw Error('На слайді може бути до 50 об’єктів.');
      if(!hasRoom(image.src.length+1000))return;
      prepared={target,image,width,height};
    });
    if(!prepared||!app.host.isConnected||!app.state.slides.includes(prepared.target))return;
    active=app.state.slides.indexOf(prepared.target);
    addObject({...object('image'),x:(960-prepared.width)/2,y:(540-prepared.height)/2,
      w:prepared.width,h:prepared.height,src:prepared.image.src,fit:'contain',alt:file.name.slice(0,160)});
    scrollToSlide();
  }});
  app.host.append(imageInput);
  function insertImage(){
    pendingImageSlide=current();
    imageInput.click();
  }
  async function sharePptx(){
    textEditor.commit();
    commitNotes();
    let openShareDialog,blob,filename;
    await app.run(async()=>{
      filename=cleanName(app.state.name).replace(/\.pptx$/i,'')+'.pptx';
      // Load the share UI only on demand. The LAN editor keeps the existing export workflow.
      ({openShareDialog}=await import('./share.js'));
      blob=await toPptx(app.state);
    });
    if(blob&&app.host.isConnected)openShareDialog(openForm,blob,filename);
  }
  async function exportPptx(){
    const filename=cleanName(app.state.name)+'.pptx';
    let blob;
    await app.run(async()=>{blob=await toPptx(app.state);});
    if(!blob||!app.host.isConnected)return;
    const url=URL.createObjectURL(blob);
    const dialog=openForm('Експорт PowerPoint',
      el('a',{className:'button ppt-primary',href:url,download:filename},'Завантажити '+filename));
    dialog.addEventListener('close',()=>setTimeout(()=>URL.revokeObjectURL(url),60000),{once:true});
  }
  function openShow(deck,index,onClose){
    closeShow?.();
    closeShow=showSlides({host:app.host,deck,startIndex:index,renderSlide,notify:app.notify,onClose:()=>{
      closeShow=null;onClose();
    }});
  }
  function present(index){
    textEditor?.commit();
    closePanel();
    openShow(app.state,index,()=>canvas.focus({preventScroll:true}));
  }
  function previewAnimations(opener){
    const target={...current(),hidden:false,transition:'none',advance:0,notes:''};
    openShow({...app.state,slides:[target]},0,()=>opener.focus({preventScroll:true}));
  }

  function setTheme(key){
    const palette=themes()[key];
    if(!palette)return;
    app.change(()=>{
      if(themeScope==='deck')app.state.theme=key;
      const slides=themeScope==='deck'?app.state.slides:[current()];
      for(const target of slides){
        target.background=palette.background;
        for(const o of target.objects){
          if(o.type==='text'){
            o.color=palette.text;
            if(palette.font)o.font=palette.font;
            if(palette.headingSize&&palette.bodySize)o.size=o.bold&&o.size>=35?palette.headingSize:palette.bodySize;
            for(const run of o.runs||[]){delete run.color;if(palette.font)delete run.font;}
          }
          if(shapeLabels[o.type]){o.fill=palette.accent;o.stroke=palette.accent;}
        }
      }
    });
  }
  function createTheme(){
    if(Object.keys(app.state.customThemes||{}).length>=12)return app.notify('У презентації вже є 12 власних тем.');
    const palette=deckTheme(),texts=current().objects.filter(o=>o.type==='text'),heading=texts[0],body=texts[1];
    const title=el('input',{maxlength:50,placeholder:'Наприклад: Моя тема'});
    const background=color(current().background,()=>{}),text=color(heading?.color||palette.text,()=>{});
    const accent=color(current().objects.find(o=>shapeLabels[o.type])?.fill||palette.accent,()=>{});
    const font=select(heading?.font||palette.font||'Arial',SLIDE_FONTS.map(name=>[name,name]),()=>{});
    const headingSize=number(heading?.size||56,10,120,()=>{}),bodySize=number(body?.size||25,10,120,()=>{});
    openForm('Тема зі слайда',[field('Назва теми',title),el('div',{className:'ppt-field-grid'},
      field('Фон',background),field('Текст',text),field('Акцент',accent),field('Шрифт',font),
      field('Розмір заголовка',headingSize),field('Розмір тексту',bodySize))],()=>{
      if(!title.value.trim())throw Error('Уведи назву теми.');
      const key=newGroupId().replace('group-','theme-');
      app.change(()=>{app.state.customThemes??={};app.state.customThemes[key]={
        label:title.value.trim(),background:background.value,text:text.value,accent:accent.value,font:font.value,
        headingSize:clamp(headingSize.value,10,120),bodySize:clamp(bodySize.value,10,120)
      };});
      app.notify('Тему додано до цієї презентації.');
    },'Зберегти тему',title);
  }
  const panelLink=key=>button(panelLabels[key],()=>openPanel(key));
  const panels={
    quick(){
      if(!item())return panels.object();
      return [commands(button('Редагувати',()=>editSelected()),panelLink('object'),panelLink('arrange'),
        button('Копіювати',copyObject),button('Дублювати',()=>{duplicateObjects();closePanel();}),
        button('Видалити',()=>{deleteSelection();closePanel();},{className:'danger'}),
        panelLink('layers'),panelLink('animation'),button('Додати посилання',editLink))];
    },
    effects(){return [commands(panelLink('transitions'),panelLink('animation'),panelLink('show'))];},
    more(){return [commands(button('Усі команди',findCommand),panelLink('review'),panelLink('view'),
      panelLink('slides'),panelLink('layers'),panelLink('show'),panelLink('object'),panelLink('background'),button('Нотатки доповідача',editNotes))];},
    arrange(){return [commands(...arrangeButtons(),panelLink('layers'),panelLink('object'))];},
    paragraph(){return [commands(...paragraphButtons())];},
    background(){
      return [section('Тло слайда',field('Колір тла',color(current().background,value=>changeSlide(s=>s.background=value))),
        button('Застосувати тло до всіх',()=>{const value=current().background;app.change(()=>app.state.slides.forEach(s=>s.background=value));}))];
    },
    review(){
      const entries=current().comments||[];
      return [section('Коментарі до слайда',
        button('Додати коментар',()=>editComment()),
        entries.length?el('ul',{className:'ppt-comments'},...entries.map((entry,index)=>el('li',{},el('p',{},entry),
          commands(button('Редагувати',()=>editComment(index)),button('Видалити',()=>changeSlide(s=>s.comments.splice(index,1)),{className:'danger'}))))):
          el('p',{className:'muted'},'Коментарів ще немає.')),
        button('Видалити всі коментарі',()=>clearComments(),{disabled:!app.state.slides.some(s=>s.comments?.length)}),
        button('Знайти й замінити',findText),button('Нотатки доповідача',editNotes)];
    },
    home(){
      const indexes=selection();
      return [
        commands(button('Новий слайд',()=>addSlide('heading'),{className:'ppt-primary'}),
          button('Макети слайдів',()=>openPanel('slides')),
          button('Копіювати',copyObject,{disabled:!item()}),button('Вставити',pasteObjects,{disabled:!clipboard}),
          button('Вирізати',cutObjects,{disabled:!item()}),panelLink('arrange'),
          button('Дублювати',duplicateObjects,{disabled:!item()}),
          button('Видалити',deleteSelection,{disabled:!item()})),
        item()?section('Текст і оформлення',...styleControls(item())):null,
        section('Об’єкти',commands(button('Шари та вибір',()=>openPanel('layers')),
          button('Групувати',groupObjects,{disabled:indexes.length<2}),
          button('Розгрупувати',ungroupObjects,{disabled:!indexes.some(index=>current().objects[index].group)}))),
        button('Знайти й замінити',findText)
      ];
    },
    slides(){
      const layoutCards=Object.entries(SLIDE_LAYOUTS).map(([key,label])=>{
        const sample=el('span',{className:'slide-canvas ppt-layout-preview','aria-hidden':'true'});
        renderSlide(sample,slide(key,deckTheme()),{aspect:aspect()});
        const card=button('',()=>addSlide(key),{className:'ppt-layout-card'});
        card.append(sample,el('span',{},label));return card;
      });
      const last=app.state.slides.length-1;
      return [
        section('Додати слайд',el('div',{className:'ppt-layout-grid'},...layoutCards)),
        section('Поточний слайд',commands(button('Назва слайда',editTitle),button('Дублювати',duplicateSlide),
          button('← Раніше',()=>moveSlide(active-1),{disabled:active===0}),
          button('Пізніше →',()=>moveSlide(active+1),{disabled:active===last}),
          pressed('Приховати в показі',current().hidden,()=>changeSlide(s=>s.hidden=!s.hidden)),
          button('Видалити',deleteSlide,{className:'danger',disabled:last===0})),
          field('Перемістити на місце',select(active,app.state.slides.map((_,i)=>[i,`Слайд ${i+1}`]),value=>moveSlide(Number(value))))),
        button('Знайти й замінити',findText)
      ];
    },
    shapes(){
      const shapeButtons=Object.entries(shapeLabels).map(([type,label])=>{
        const shape={...object(type),x:110,y:90,w:740,h:360,fill:'#e78b68',stroke:'#53302b',strokeWidth:5};
        const tile=el('span',{className:'slide-canvas ppt-shape-preview','aria-hidden':'true'});
        renderSlide(tile,{background:'#f5e6dd',objects:[shape]});
        const control=button('',()=>insertShape(type),{className:'ppt-layout-card'});
        control.append(tile,el('span',{},label));return control;
      });
      return [el('div',{className:'ppt-shape-grid'},...shapeButtons)];
    },
    insert(){
      return [commands(button('Текст',insertText),button('Зображення',insertImage),panelLink('shapes'),
        button('Таблиця',()=>editTable(object('table'),true)),button('Діаграма',()=>chartDialog()),button('Бібліотека',insertFromLibrary),
        button('WordArt',insertWordArt),button('Формула',()=>insertFormula()),button('Символи',()=>insertSymbol()),
        button('Emoji',()=>insertSymbol(true)),button('Аудіо',()=>insertMedia('audio')),button('Відео',()=>insertMedia('video')),
        button('Лінія',()=>insertShape('line')),button('Вставити копію',pasteObjects,{disabled:!clipboard}),panelLink('layers'))];
    },
    design(){
      const themeTiles=Object.entries(themes()).map(([key,palette])=>{
        const tile=button('',()=>setTheme(key),{className:'ppt-theme',title:palette.label,'aria-label':palette.label});
        tile.append(el('span',{className:'ppt-theme-sample',style:`background:${palette.background};color:${palette.text};--ppt-theme-accent:${palette.accent}`},'Аа'),
          el('span',{},palette.label));
        if(themeScope==='deck')tile.setAttribute('aria-pressed',String(app.state.theme===key));
        return tile;
      });
      const commonFont=select(deckTheme().font||'Arial',SLIDE_FONTS.map(font=>[font,font]),()=>{});
      return [
        ...(phone.matches?[commands(panelLink('background'),button('Своя тема',createTheme),button('Розмір слайда',()=>designSection(2)))]:[]),
        section('Теми',field('Застосувати до',select(themeScope,[['deck','Усі слайди'],['slide','Поточний слайд']],value=>{themeScope=value;renderPanel();})),
          el('div',{className:'ppt-theme-grid'},...themeTiles),button('Створити тему зі слайда',createTheme)),
        section('Спільний шрифт',field('Шрифт презентації',commonFont),button('Застосувати шрифт до всіх',()=>app.change(()=>{
          for(const s of app.state.slides)for(const o of s.objects)if(o.type==='text'||o.type==='table'){
            o.font=commonFont.value;for(const run of o.runs||[])delete run.font;
          }
        }))),
        section('Параметри слайда',el('div',{className:'ppt-field-grid'},
          field('Фон цього слайда',color(current().background,value=>changeSlide(s=>s.background=value))),
          field('Формат презентації',select(aspect(),[['wide','16:9 · широкий'],['standard','4:3 · стандартний']],
            value=>app.change(()=>{app.state.aspect=value;})))))
      ];
    },
    transitions(){
      const target=current();
      return [
        section('Перехід поточного слайда',el('div',{className:'ppt-field-grid'},
          field('Ефект',select(target.transition||'none',transitions,value=>changeSlide(s=>s.transition=value))),
          field('Тривалість, с',number(target.transitionDuration??.35,.1,4,value=>changeSlide(s=>s.transitionDuration=value),.05)),
          field('Автоперехід, с (0 — вручну)',number(target.advance||0,0,600,value=>changeSlide(s=>s.advance=value)))),
          button('Переглянути перехід',()=>present(active)),
          button('Застосувати перехід до всіх',()=>app.change(()=>{
            for(const s of app.state.slides){s.transition=target.transition;s.transitionDuration=target.transitionDuration;s.advance=target.advance;}
          })))
      ];
    },
    show(){
      return [commands(button('З початку',()=>present(0),{className:'ppt-primary'}),button('З поточного слайда',()=>present(active)),
        button('Нотатки доповідача',editNotes),button('Анімації об’єктів',()=>openPanel('animation'))),
        button('Переходи між слайдами',()=>openPanel('transitions'))];
    },
    view(){
      return [commands(button('Показ з початку',()=>present(0)),button('Показ з поточного',()=>present(active))),commands(pressed('Огляд усіх слайдів',sorter,()=>{toggleSorter();closePanel();}),
        pressed('Прив’язка до об’єктів',snap,()=>{snap=!snap;renderPanel();renderRibbon();}),
        pressed('Сітка',grid,()=>displayToggle('grid')),pressed('Лінійки',ruler,()=>displayToggle('ruler')),
        pressed('Нотатки під слайдом',notesVisible,()=>displayToggle('notes'))),
        field('Масштаб',select(zoom,[50,75,100,125,150,175,200,250].map(value=>[value,value+'%']),value=>setZoom(Number(value)))),
        button('Шари слайда',()=>openPanel('layers')),button('Нотатки доповідача',editNotes)];
    },
    object(){
      if(!item())return [el('p',{className:'muted'},'Торкнися об’єкта на слайді або вибери його в шарах.'),button('Відкрити шари',()=>openPanel('layers'))];
      const tabs=commands(...[['style','Стиль'],['position','Розташування']].map(([key,label])=>
        pressed(label,inspector===key,()=>{inspector=key;renderPanel();})));
      return [tabs,...(inspector==='style'?styleControls(item()):positionControls(item()))];
    },
    animation(){
      const target=item(),entries=orderedAnimations(current().objects);
      const settings=animationFor(target?.animation);
      const fields=[field('Ефект появи',select(settings.effect,Object.entries(ANIMATION_EFFECTS),effect=>setAnimation({effect})))];
      if(settings.effect!=='none'){
        fields.push(field('Початок',select(settings.trigger,Object.entries(ANIMATION_TRIGGERS),trigger=>setAnimation({trigger}))));
        if(settings.effect!=='appear')fields.push(field('Тривалість, с',number(settings.duration,.1,5,duration=>setAnimation({duration}),.1)));
      }
      const sequence=el('ol',{className:'ppt-animation-list','aria-label':'Порядок анімацій'},
        ...entries.map(({object:o,index:objectIndex,animation},index)=>el('li',{},
          el('span',{className:'ppt-animation-position','aria-hidden':'true'},String(index+1)),
          pressed(`${objectLabel(o,objectIndex)} · ${ANIMATION_EFFECTS[animation.effect]}`,selected===objectIndex,()=>{
            selectObject(objectIndex);
          }),
          button('↑',()=>moveAnimation(index,-1),{disabled:index===0,'aria-label':`Анімація ${index+1}: раніше`}),
          button('↓',()=>moveAnimation(index,1),{disabled:index===entries.length-1,'aria-label':`Анімація ${index+1}: пізніше`})
        )));
      return [
        target?section(objectLabel(target,selected),el('div',{className:'ppt-field-grid'},...fields)):
          el('p',{className:'muted'},'Торкнися об’єкта на слайді або вибери його в шарах.'),
        entries.length?section('Порядок появи',sequence,
          button('Переглянути анімації',event=>previewAnimations(event.currentTarget))):null,
        button('Шари слайда',()=>openPanel('layers'))
      ];
    },
    layers(){
      const targets=current().objects;
      if(!targets.length)return [el('p',{className:'muted'},'На слайді ще немає об’єктів.'),button('Вставити об’єкт',()=>openPanel('insert'))];
      const rows=Array.from(targets.entries()).reverse().map(([index,o])=>el('li',{},
        pressed(objectLabel(o,index),selected===index,()=>selectObject(index)),
        el('input',{type:'checkbox',checked:layerSelection.has(index),'aria-label':`Додати до групового вибору: ${objectLabel(o,index)}`,
          onChange:event=>{
            if(event.target.checked){layerSelection.add(index);selected=index;}
            else{layerSelection.delete(index);if(selected===index)selected=[...layerSelection].at(-1)??-1;}
            renderSelection();
          }})));
      const arrange=layerSelection.size>1?section('Вирівняти вибрані',
        commands(button('Вліво',()=>arrangeSelection('x','start')),button('По центру',()=>arrangeSelection('x','middle')),
          button('Вправо',()=>arrangeSelection('x','end')),button('Вгору',()=>arrangeSelection('y','start')),
          button('Посередині',()=>arrangeSelection('y','middle')),button('Вниз',()=>arrangeSelection('y','end')),
          button('Розподілити горизонтально',()=>arrangeSelection('x','space'),{disabled:layerSelection.size<3}),
          button('Розподілити вертикально',()=>arrangeSelection('y','space'),{disabled:layerSelection.size<3})))
        :null;
      return [
        button('Анімація вибраного об’єкта',()=>openPanel('animation'),{disabled:!item()}),
        commands(button('Групувати',groupObjects,{disabled:selection().length<2}),
          button('Розгрупувати',ungroupObjects,{disabled:!selection().some(index=>targets[index].group)})),
        el('ol',{className:'ppt-layers','aria-label':'Об’єкти від переднього до заднього плану'},...rows),arrange
      ];
    }
  };
  function arrangeSelection(axis,mode){
    const items=[...layerSelection].sort((a,b)=>a-b).map(index=>current().objects[index]).filter(Boolean);
    if(items.length<(mode==='space'?3:2))return;
    const size=axis==='x'?'w':'h',limit=axis==='x'?960:540;
    app.change(()=>{
      const start=Math.min(...items.map(o=>o[axis])),end=Math.max(...items.map(o=>o[axis]+o[size]));
      if(mode==='space'){
        items.sort((a,b)=>a[axis]-b[axis]);
        const gap=(end-start-items.reduce((sum,o)=>sum+o[size],0))/(items.length-1);
        let cursor=start;
        for(const o of items){o[axis]=clamp(cursor,0,limit-o[size]);cursor+=o[size]+gap;}
      }else for(const o of items){
        const value=mode==='start'?start:mode==='end'?end-o[size]:(start+end-o[size])/2;
        o[axis]=clamp(value,0,limit-o[size]);
      }
    });
  }
  function styleControls(o){
    const set=(key,value)=>changeObject(target=>{target[key]=value;clearRunOverrides(target,[key]);});
    const fields=[],actions=[];
    if(o.type==='text'||o.type==='table'){
      fields.push(
        field('Шрифт',select(o.font||'Arial',SLIDE_FONTS.map(font=>[font,font]),value=>set('font',value))),
        field('Розмір, пт',number(Math.round(o.size*.75),8,o.type==='table'?54:90,value=>set('size',value/.75))),
        field('Колір тексту',color(o.color,value=>set('color',value))));
      actions.push(pressed('Напівжирний',o.bold,()=>set('bold',!o.bold)));
      if(o.type==='text'){
        fields.push(field('По горизонталі',select(o.align,[['left','Ліворуч'],['center','По центру'],['right','Праворуч'],['justify','За шириною']],value=>set('align',value))),
          field('По вертикалі',select(o.valign||'top',[['top','Угорі'],['middle','Посередині'],['bottom','Унизу']],value=>set('valign',value))),
          field('Список',select(o.bullets||'none',[['none','Без списку'],['bullet','Маркований'],['number','Нумерований']],value=>set('bullets',value))));
        actions.unshift(button('Редагувати на слайді',()=>editOnSlide()),button('Текстове вікно',()=>editText()));
        actions.push(pressed('Курсив',o.italic,()=>set('italic',!o.italic)),pressed('Підкреслений',o.underline,()=>set('underline',!o.underline)));
      }else actions.unshift(button('Редагувати комірки',()=>editTable()));
    }
    if(o.type==='image'){
      if(o.chart)actions.push(button('Редагувати діаграму',()=>chartDialog(o)));
      fields.push(field('Уміщення фото',select(o.fit||'stretch',[['contain','Показати все'],['cover','Заповнити рамку'],['stretch','Розтягнути']],value=>set('fit',value))));
      actions.push(button('Опис зображення',()=>{
        const input=el('input',{value:o.alt||'',maxlength:160});
        openForm('Опис зображення',field('Альтернативний текст',input),()=>set('alt',input.value.trim()),'Зберегти',input);
      }));
    }
    if(shapeLabels[o.type]||o.type==='table'){
      if(o.type!=='line'&&(o.type!=='table'||o.head))fields.push(field(o.type==='table'?'Заливка заголовка':'Заливка',color(o.fill,value=>set('fill',value))));
      fields.push(field('Контур',color(o.stroke,value=>set('stroke',value))),
        field('Товщина контуру',number(o.strokeWidth??1,0,24,value=>set('strokeWidth',value),.5)));
    }
    fields.push(field('Видимість, %',number(o.opacity??100,0,100,value=>set('opacity',value))));
    actions.push(button(o.link?'Змінити посилання':'Додати посилання',editLink));
    return [commands(...actions),el('div',{className:'ppt-field-grid'},...fields)];
  }
  function positionControls(o){
    const last=current().objects.length-1;
    const measure=(label,key,min,max)=>field(label,number(Math.round(o[key]),min,max,value=>changeObject(target=>{
      target[key]=value;target.x=Math.min(target.x,960-target.w);target.y=Math.min(target.y,540-target.h);
    })));
    return [
      el('div',{className:'ppt-field-grid'},measure('X','x',0,960-o.w),measure('Y','y',0,540-o.h),
        measure('Ширина','w',20,960),measure('Висота','h',20,540),measure('Поворот, °','rotation',-180,180)),
      section('Розташування',commands(
        button('По центру слайда',()=>changeObject(target=>{target.x=(960-target.w)/2;target.y=(540-target.h)/2;})),
        button('Лівий край',()=>changeObject(target=>{target.x=0;})),
        button('Правий край',()=>changeObject(target=>{target.x=960-target.w;})),
        pressed('Прив’язка під час руху',snap,()=>{snap=!snap;renderPanel();}))),
      section('Шари й копії',commands(
        button('На передній план',()=>shiftLayer(last),{disabled:selected===last}),
        button('На задній план',()=>shiftLayer(0),{disabled:selected===0}),
        button('На шар вище',()=>shiftLayer(selected+1),{disabled:selected===last}),
        button('На шар нижче',()=>shiftLayer(selected-1),{disabled:selected===0}),
        button('Дублювати',duplicateObjects),button('Копіювати',copyObject),
        button('Видалити',()=>deleteObject(),{className:'danger'})))
    ];
  }

  function openPanel(key,opener=null,focus=false){
    textEditor?.commit();
    if(opener)panelOpener=opener;
    drawer.dataset.panel=key;
    opened=key;drawer.hidden=false;app.host.classList.add('ppt-panel-open');panelBody.scrollTop=0;renderPanel();fitDrawer();
    if(focus)panelTitle.focus({preventScroll:true});
  }
  function closePanel(restoreFocus=false){
    opened=null;drawer.hidden=true;app.host.classList.remove('ppt-panel-open');renderPanel();
    if(restoreFocus)(panelOpener?.isConnected?panelOpener:canvas).focus({preventScroll:true});
    panelOpener=null;
    scrollToSlide();
  }
  function togglePanel(key,opener=null,focus=false){
    if(opened===key)closePanel(focus);
    else openPanel(key,opener,focus);
  }
  function editComment(index=null){
    const entries=current().comments||[];
    if(index===null&&entries.length>=30)return app.notify('На одному слайді може бути до 30 коментарів.');
    const input=el('textarea',{rows:4,maxlength:1000,'aria-label':'Текст коментаря'},entries[index]||'');
    openForm(index===null?'Новий коментар':'Редагування коментаря',input,()=>{
      const value=input.value.trim();
      if(!value)throw Error('Напиши текст коментаря.');
      changeSlide(s=>{s.comments??=[];if(index===null)s.comments.push(value);else s.comments[index]=value;});
    },'Зберегти',input);
  }
  function clearComments(){
    openForm('Видалити всі коментарі?',el('p',{},'Коментарі з усіх слайдів цієї презентації будуть видалені.'),
      ()=>app.change(()=>app.state.slides.forEach(s=>delete s.comments)),'Видалити');
  }
  function ribbonGroup(label,...children){
    return el('section',{className:'ppt-ribbon-group','aria-label':label},
      el('div',{className:'ppt-ribbon-actions'},...children),el('span',{className:'ppt-ribbon-caption'},label));
  }
  function designSection(index){
    openPanel('design');
    const section=panelBody.querySelectorAll('.ppt-section')[index];
    section?.scrollIntoView({block:'nearest'});
    section?.querySelector('select')?.focus({preventScroll:true});
  }
  function ribbonButton(label,action,attrs={}){
    const node=button(label,action,{className:'ppt-ribbon-button',title:label,'aria-label':label,...attrs});
    const caption=el('span',{},label);
    node.lastChild.replaceWith(caption);
    return node;
  }
  function arrangeButtons(){
    const entries=selection();
    const positions=(axis,labels)=>labels.map((label,index)=>button(label,()=>{
      const mode=['start','middle','end'][index];
      if(entries.length>1)arrangeSelection(axis,mode);
      else if(item()){
        const bound=axis==='x'?960:540,size=axis==='x'?item().w:item().h;
        changeObject(target=>{target[axis]=mode==='start'?0:mode==='end'?bound-size:(bound-size)/2;});
      }
    },{disabled:!item()}));
    return [...positions('x',['Вліво','По центру','Вправо']),...positions('y',['Вгорі','Посередині','Внизу']),
      button('Групувати',groupObjects,{disabled:entries.length<2}),
      button('Розгрупувати',ungroupObjects,{disabled:!entries.some(i=>current().objects[i].group)}),
      button('Рівень',()=>{inspector='position';openPanel('object');},{disabled:!item()})];
  }
  function paragraphButtons(){
    const o=item(),disabled=o?.type!=='text';
    return [
      ...[['left','Ліворуч'],['center','По центру'],['right','Праворуч'],['justify','За шириною']].map(([align,label])=>
        ribbonButton(label,()=>changeObject(t=>t.align=align),{disabled,'aria-pressed':String(o?.align===align)})),
      ...[['bullet','Маркери'],['number','Нумерація']].map(([kind,label])=>
        ribbonButton(label,()=>changeObject(t=>t.bullets=t.bullets===kind?'none':kind),{disabled,'aria-pressed':String(o?.bullets===kind)}))
    ];
  }
  function ribbonGroups(tab){
    const b=ribbonButton,g=ribbonGroup,o=item();
    const open=key=>event=>openPanel(key,event.currentTarget,event.detail===0);
    const toggle=(label,key,value)=>b(label,()=>displayToggle(key),{'aria-pressed':String(value)});
    const all={
      home:()=>[
        g('Буфер обміну',b('Вставити',pasteObjects,{disabled:!clipboard?.length}),b('Вирізати',cutObjects,{disabled:!o}),
          b('Копіювати',copyObject,{disabled:!o}),b('Дублювати об’єкт',duplicateObjects,{disabled:!o})),
        g('Слайди',b('Новий слайд',()=>addSlide('heading')),b('Макети',open('slides')),
          b('Дублювати слайд',duplicateSlide),b('Видалити слайд',deleteSlide,{disabled:app.state.slides.length<2})),
        ...(o?.type==='text'?[g('Шрифт',textToolbar(o)),
          ...(!textEditor?.isEditing()?[g('Абзац',...paragraphButtons(),b('Абзац',open('paragraph')))]:[])]:
          [g('Вставлення',b('Текст',insertText),b('Зображення',insertImage),b('Фігура',open('shapes')))]),
        g('Упорядкування',b('Упорядкувати',open('arrange')),b('Шари',open('layers'))),
        g('Редагування',b('Пошук',findText))
      ],
      insert:()=>[
        g('Текст',b('Текст',insertText),b('WordArt',insertWordArt),b('Формула',()=>insertFormula()),
          b('Emoji',()=>insertSymbol(true)),b('Символ',()=>insertSymbol(false))),
        g('Ілюстрації',b('Зображення',insertImage),b('Фігура',open('shapes')),b('Лінія',()=>insertShape('line')),
          b('Діаграма',()=>chartDialog()),b('Таблиця',()=>editTable(object('table'),true))),
        g('Мультимедіа',b('Аудіо',()=>insertMedia('audio')),b('Відео',()=>insertMedia('video')),b('Бібліотека',insertFromLibrary))
      ],
      design:()=>[
        g('Теми',b('Теми',open('design')),b('Своя тема',createTheme),b('Шрифт',()=>designSection(1))),
        g('Слайд',b('Тло',open('background')),b('Розмір слайда',()=>designSection(2)))],
      transitions:()=>[g('Ефекти',...transitions.map(([key,label])=>b(label,()=>changeSlide(s=>s.transition=key),{'aria-pressed':String(current().transition===key)})),
        b('Автоперехід',open('transitions')))],
      animation:()=>[g('Поява',...Object.entries(ANIMATION_EFFECTS).map(([key,label])=>b(label,()=>setAnimation({effect:key}),{disabled:!o,'aria-pressed':String(animationFor(o?.animation).effect===key)})),
        b('Переглянути',event=>previewAnimations(event.currentTarget)),b('Порядок',open('animation')))],
      review:()=>[g('Рецензування',b('Додати коментар',()=>editComment()),b('Коментарі',open('review')),
        b('Очистити коментарі',clearComments,{disabled:!app.state.slides.some(s=>s.comments?.length)}),b('Знайти й замінити',findText))],
      view:()=>[g('Показ',b('З початку',()=>present(0)),b('З поточного',()=>present(active)),b('Огляд слайдів',toggleSorter,{'aria-pressed':String(sorter)})),
        g('Полотно',toggle('Сітка','grid',grid),toggle('Лінійки','ruler',ruler),toggle('Нотатки','notes',notesVisible),
          b('Зменшити',()=>setZoom(zoom-25)),b('Збільшити',()=>setZoom(zoom+25)),b('100%',()=>setZoom(100)))]
    };
    return all[tab]();
  }
  function findCommand(){
    textEditor?.commit();
    if(opened)closePanel();
    const groups=desktopTabs.map(key=>[panelLabels[key],ribbonGroups(key).flatMap(group=>[...group.querySelectorAll('button')])]);
    groups.push(['Файл',app.menu.querySelectorAll('button')],['Основна · Упорядкувати',arrangeButtons()],
      ['Слайди',[button('Додати слайд',()=>addSlide('heading')),button('Назва слайда',editTitle),panelLink('slides'),
        button('Приховати в показі',()=>changeSlide(s=>s.hidden=!s.hidden))]],
      ['Вставлення · Фігури',Object.entries(shapeLabels).filter(([type])=>type!=='line')
        .map(([type,label])=>button(label,()=>insertShape(type)))],
      ['Об’єкти',[panelLink('object'),panelLink('layers'),panelLink('paragraph'),button('Додати посилання',editLink,{disabled:!item()})]],
      ['Вигляд',[button('Нотатки доповідача',editNotes),panelLink('show')]]);
    if(item()){
      groups.push(['Властивості об’єкта',[button('Редагувати',()=>editSelected()),button('Видалити',deleteSelection),
        button('Розташування',()=>{inspector='position';openPanel('object');}),
        button('Стиль',()=>{inspector='style';openPanel('object');})]]);
    }
    commandSearch(openForm,groups);
  }
  function renderRibbon(){
    if(phone.matches)return;
    for(const [key,tab] of panelButtons)tab.setAttribute('aria-pressed',String(key===ribbonTab));
    const focus=document.activeElement;
    const label=ribbon.contains(focus)?focus.getAttribute('aria-label'):null;
    ribbon.dataset.tab=ribbonTab;
    ribbon.replaceChildren(...ribbonGroups(ribbonTab));
    // Commands such as New Slide rebuild the ribbon. Preserve the keyboard position.
    if(label){
      const replacement=[...ribbon.querySelectorAll('[aria-label]')].find(node=>
        node.tagName===focus.tagName&&node.getAttribute('aria-label')===label&&!node.disabled&&node.offsetWidth);
      (replacement||panelButtons.get(ribbonTab))?.focus({preventScroll:true});
    }
  }
  function renderPanel(){
    const group={animation:'effects',transitions:'effects',shapes:'insert',background:'design',arrange:'home',paragraph:'home',quick:'home'};
    const currentTab=phone.matches?(group[opened]||(mobileTabs.includes(opened)?opened:opened?'more':null)):ribbonTab;
    for(const [key,tab] of panelButtons){
      if(phone.matches)tab.setAttribute('aria-expanded',String(key===currentTab));
      tab.setAttribute('aria-pressed',String(key===currentTab));
    }
    contextBar.querySelector('[data-ppt-animate]')?.setAttribute('aria-expanded',String(opened==='animation'));
    if(!opened){panelBody.replaceChildren();return;}
    panelTitle.textContent=panelLabels[opened];decorate(panelTitle);
    const before=panelBody.scrollTop;
    panelBody.replaceChildren(...panels[opened]().filter(Boolean));
    panelBody.scrollTop=before;
  }
  function renderCanvas(){
    renderSlide(canvas,current(),{aspect:aspect(),selected,selectedIndices:selection(),interactive:true});
  }
  function formatText(command,value){
    if(textEditor?.isEditing()){
      const applied=textEditor.format(command,value);
      if(['bold','italic','underline'].includes(command)){
        app.host.querySelectorAll('.ppt-font-'+command).forEach(node=>node.setAttribute('aria-pressed',String(document.queryCommandState(command))));
      }
      return applied;
    }
    const keys={fontName:'font',fontSize:'size',foreColor:'color',bold:'bold',italic:'italic',underline:'underline'};
    const key=keys[command];
    if(!key||item()?.type!=='text')return;
    changeObject(target=>{
      target[key]=['bold','italic','underline'].includes(key)?!target[key]:value;
      clearRunOverrides(target,[key]);
    });
  }
  function textToolbar(o){
    const control=(label,command,value,attributes={})=>button(label,()=>formatText(command,value),{
      'aria-pressed':textEditor?.isEditing()?null:String(Boolean(o[command])),
      'data-icon':{bold:'Bold',italic:'Italic',underline:'Underline'}[command],
      'data-ppt-format':'',onPointerdown:event=>event.preventDefault(),...attributes
    });
    const font=select(o.font||'Arial',SLIDE_FONTS.map(name=>[name,name]),value=>formatText('fontName',value));
    font.setAttribute('aria-label','Шрифт тексту');font.dataset.pptFormat='';
    const size=number(Math.round(o.size*.75),8,90,value=>formatText('fontSize',value/.75));
    size.setAttribute('aria-label','Розмір тексту в пунктах');size.dataset.pptFormat='';
    const ink=color(o.color,value=>formatText('foreColor',value));
    ink.setAttribute('aria-label','Колір виділеного тексту');ink.dataset.pptFormat='';
    return el('div',{className:'ppt-text-toolbar',role:'group','aria-label':'Форматування тексту'},
      control('B','bold',null,{'aria-label':'Напівжирний',className:'ppt-font-bold'}),
      control('I','italic',null,{'aria-label':'Курсив',className:'ppt-font-italic'}),
      control('U','underline',null,{'aria-label':'Підкреслений',className:'ppt-font-underline'}),font,size,ink);
  }
  function renderContext(){
    const o=item();
    contextBar.hidden=!o;
    if(!o)return;
    contextBar.replaceChildren(
      ...(o.type==='text'?(phone.matches?[textToolbar(o)]:[]):[el('span',{className:'ppt-selected-label'},objectLabel(o,selected))]),
      ...(shapeLabels[o.type]&&o.type!=='line'?[field('Заливка',color(o.fill,value=>changeObject(t=>t.fill=value)))]:[]),
      ...(shapeLabels[o.type]?[field('Контур',color(o.stroke,value=>changeObject(t=>t.stroke=value)))]:[]),
      ...(textEditor?.isEditing()?[button('Готово',()=>textEditor.commit(),{className:'ppt-primary','data-ppt-format':'',onPointerdown:event=>event.preventDefault()})]:
        o.type==='text'||o.type==='table'||o.chart||o.formula?[button(o.formula?'Формула':o.chart?'Дані':o.type==='text'?'Текст':'Комірки',()=>editSelected())]:[]),
      button('Об’єкт',event=>togglePanel('object',event.currentTarget,event.detail===0)),
      button('Шари',event=>togglePanel('layers',event.currentTarget,event.detail===0)),
      button('Анімація',event=>togglePanel('animation',event.currentTarget,event.detail===0),
        {'data-ppt-animate':'','aria-controls':'ppt-drawer','aria-expanded':String(opened==='animation')}));
  }
  function renderSelection(){
    textEditor?.commit();
    renderCanvas();renderContext();renderRibbon();
    if(['quick','arrange','paragraph','home','object','layers','animation'].includes(opened))renderPanel();
  }
  function titleOf(s){
    return s.title||s.objects.find(o=>o.type==='text'&&o.text.trim())?.text.trim().split('\n')[0]||'Порожній слайд';
  }
  function drawThumb(entry){
    renderSlide(entry.stage,entry.slide,{aspect:aspect()});
  }
  const observer=typeof IntersectionObserver==='function'?new IntersectionObserver(entries=>{
    for(const notice of entries){
      const entry=thumbnails.get(notice.target);
      if(!entry)continue;
      entry.visible=notice.isIntersecting;
      if(entry.visible)drawThumb(entry);
      else if(entry.slide!==current())entry.stage.replaceChildren();
    }
  },{root:film,rootMargin:'90px'}):null;
  function updateFilm(){
    const slides=app.state.slides;
    if(filmOrder.length!==slides.length||slides.some((s,i)=>s!==filmOrder[i])){
      const offset=[film.scrollLeft,film.scrollTop];
      observer?.disconnect();thumbnails.clear();filmOrder=[...slides];
      const tiles=slides.map((s,i)=>{
        const stage=el('span',{className:'slide-canvas ppt-thumbnail-stage','aria-hidden':'true'});
        const control=button('',()=>{
          selectSlide(app.state.slides.indexOf(s));if(sorter)toggleSorter();
        },{className:'slide-thumbnail'});
        const label=el('span',{className:'ppt-thumbnail-caption'},el('span',{}),el('small',{}));
        control.append(stage,label);
        const handle=el('button',{
          type:'button',className:'ppt-film-handle','data-film-reorder':'','aria-label':`Перемістити слайд ${i+1}`,
          title:'Перетягни, щоб змінити порядок слайдів','aria-describedby':filmInstructions.id,
          'aria-keyshortcuts':'ArrowLeft ArrowRight ArrowUp ArrowDown Home End',disabled:slides.length<2
        });
        const tile=el('div',{className:'ppt-film-item',role:'listitem','data-slide-index':i},control,handle);
        thumbnails.set(tile,{slide:s,control,stage,label,index:i,visible:!observer});
        return tile;
      });
      film.replaceChildren(...tiles);
      for(const tile of tiles)observer?.observe(tile);
      film.scrollLeft=offset[0];film.scrollTop=offset[1];
    }
    for(const entry of thumbnails.values()){
      const {slide:s,index,label,stage,control}=entry;
      const title=titleOf(s);
      control.setAttribute('aria-label',`Слайд ${index+1}. ${title.slice(0,110)}${s.hidden?' · приховано в показі':''}`);
      control.setAttribute('aria-pressed',String(active===index));
      label.firstElementChild.textContent=String(index+1);
      label.lastElementChild.textContent=s.hidden?'Приховано':title;
      stage.style.backgroundColor=s.background;
      stage.style.aspectRatio=SLIDE_ASPECTS[aspect()].join(' / ');
      if(entry.visible||active===index)drawThumb(entry);
    }
  }
  function scrollToSlide(){
    const target=film.querySelector('[aria-pressed="true"]')?.closest('.ppt-film-item');
    if(!target||!film.clientWidth||!film.clientHeight)return;
    const inner=target.getBoundingClientRect(),outer=film.getBoundingClientRect();
    if(inner.left<outer.left)film.scrollLeft+=inner.left-outer.left;
    if(inner.right>outer.right)film.scrollLeft+=inner.right-outer.right;
    if(inner.top<outer.top)film.scrollTop+=inner.top-outer.top;
    if(inner.bottom>outer.bottom)film.scrollTop+=inner.bottom-outer.bottom;
  }
  function render(){
    textEditor?.commit();
    active=Math.min(active,app.state.slides.length-1);
    selected=Math.min(selected,current().objects.length-1);
    layerSelection=new Set([...layerSelection].filter(index=>current().objects[index]));
    const [w,h]=SLIDE_ASPECTS[aspect()];
    app.host.style.setProperty('--ppt-ratio',String(w/h));
    slidePicker.textContent=(active+1)+' / '+app.state.slides.length;
    previous.disabled=active===0;
    next.disabled=active===app.state.slides.length-1;
    slideCount.textContent=`Слайд ${active+1} / ${app.state.slides.length}`;
    importNote.hidden=!app.state.importWarnings?.length;
    if(notesSlide!==current()){notesSlide=current();notesEditing=false;}
    if(notesEditor.value!==notesSlide.notes)notesEditor.value=notesSlide.notes||'';
    syncView();updateFilm();renderCanvas();renderContext();renderPanel();renderRibbon();fitDrawer();
    if(revealResume){revealResume=false;scrollToSlide();}
  }
  const detachCanvas=bindSlideCanvas(canvas,{
    getSlide:current,getSelected:()=>selected,getSnap:()=>snap,getSelection:selection,
    onSelect:selectObject,getZoom:()=>zoom,onZoom:value=>setZoom(value,false),
    onContext:()=>openPanel('quick'),
    onCommit:(index,patch)=>{if(current().objects[index])app.change(()=>Object.assign(current().objects[index],patch));},
    onCommitMany:changes=>app.change(()=>{for(const {index,patch} of changes)if(current().objects[index])Object.assign(current().objects[index],patch);}),
    onEdit:editSelected,onDelete:deleteSelection
  });
  textEditor=bindInlineText(canvas,{
    getObject:index=>current().objects[index],
    onInput:(index,patch)=>{
      const target=current().objects[index];if(!target)return;
      if(!textDraft){textDraft=true;originalChange(()=>Object.assign(target,patch),false);}
      else{Object.assign(target,patch);app.markDirty();}
    },
    onCommit:(index,patch)=>{
      const target=current().objects[index];
      if(target&&JSON.stringify({text:target.text,runs:target.runs})!==JSON.stringify(patch)){
        if(textDraft){Object.assign(target,patch);app.markDirty();}
        else originalChange(()=>Object.assign(target,patch),false);
      }
    },
    onDone:()=>{textDraft=false;app.host.classList.remove('ppt-text-editing');renderCanvas();renderContext();renderRibbon();updateFilm();}
  });
  const detachFilm=bindFilmReorder(film,{onMove:reorderSlide,onAnnounce:message=>{
    filmStatus.textContent=message;
  }});
  function filmKeys(event){
    if(event.defaultPrevented||event.altKey||event.ctrlKey||event.metaKey)return;
    const tile=event.target.closest('.slide-thumbnail')?.closest('.ppt-film-item');
    if(tile?.parentElement!==film)return;
    const index=Number(tile.dataset.slideIndex),last=app.state.slides.length-1;
    const targets={ArrowLeft:index-1,ArrowUp:index-1,ArrowRight:index+1,ArrowDown:index+1,Home:0,End:last,PageUp:index-1,PageDown:index+1};
    if(!Object.hasOwn(targets,event.key))return;
    event.preventDefault();
    const next=clamp(targets[event.key],0,last);
    selectSlide(next);
    film.children[next]?.querySelector('.slide-thumbnail')?.focus({preventScroll:true});
  }
  function editorKeys(event){
    // A sheet or thumbnail can also remove its focused control during a redraw.
    if(event.target!==document.body&&!root.contains(event.target))return;
    if(event.defaultPrevented||closeShow||event.target.closest('dialog')||dialogs.size)return;
    if((event.ctrlKey||event.metaKey)&&event.key.toLowerCase()==='k'){event.preventDefault();findCommand();return;}
    if(event.key==='Escape'&&opened){event.preventDefault();closePanel(true);return;}
    if(event.target.closest('input,select,textarea,[contenteditable="true"]')||event.altKey)return;
    const command=event.ctrlKey||event.metaKey;
    const key=event.key.toLowerCase();
    if(command&&key==='x'&&item()){
      event.preventDefault();cutObjects();
    }else if(command&&key==='c'&&item()){
      event.preventDefault();copyObject();
    }else if(command&&key==='v'&&clipboard){
      event.preventDefault();pasteObjects();
    }else if(command&&key==='d'&&item()){
      event.preventDefault();duplicateObjects();
    }else if(command&&key==='a'&&event.target.closest('.ppt-editor-canvas')){
      event.preventDefault();layerSelection=new Set(current().objects.map((_,index)=>index));
      selected=current().objects.length-1;renderSelection();
    }else if(command&&key==='m'){
      event.preventDefault();if(!event.repeat)addSlide('heading');
    }else if(!command&&event.key==='F5'){
      event.preventDefault();if(!event.repeat)present(event.shiftKey?active:0);
    }else if(!command&&(event.key==='PageUp'||event.key==='PageDown')){
      event.preventDefault();
      selectSlide(clamp(active+(event.key==='PageUp'?-1:1),0,app.state.slides.length-1));
    }
  }
  film.addEventListener('keydown',filmKeys);
  document.addEventListener('keydown',editorKeys);
  function placeFilm(){
    const focus=filmRow.contains(document.activeElement)?document.activeElement:null;
    // Keep the overview in the workspace; otherwise thumbnails form the mobile footer.
    if(phone.matches&&!sorter)app.host.insertBefore(filmRow,viewbar);
    else app.body.prepend(filmRow);
    if(focus&&document.activeElement!==focus)focus.focus({preventScroll:true});
  }
  function placePanels(){
    const focus=document.activeElement;
    placeTabs();
    if(phone.matches){
      ribbon.remove();
      app.host.append(drawer,app.tools);
      closePanel();
    }else{
      top.after(app.tools,ribbon);
      app.body.after(drawer);
      if(opened)closePanel();
    }
    placeFilm();
    renderContext();renderRibbon();
    if((drawer.contains(focus)||app.tools.contains(focus)||filmRow.contains(focus))&&document.activeElement!==focus)focus.focus({preventScroll:true});
  }
  phone.addEventListener('change',placePanels);
  const fixedBars=[app.host.querySelector('.ppt-offline'),top,app.tools,contextBar,filmRow,viewbar,notesEditor];
  function fitDrawer(){
    if(!phone.matches)return;
    const available=app.host.clientHeight;
    let reserved=0;
    for(const bar of fixedBars)if(bar!==filmRow||!sorter)reserved+=bar.offsetHeight;
    const work=Math.max(0,available-reserved);
    const slideHeight=app.host.clientWidth/Number(app.host.style.getPropertyValue('--ppt-ratio')||1.7778);
    const limit=Math.min(410,available*.49,Math.max(110,work-slideHeight-14));
    app.host.style.setProperty('--ppt-drawer-height',`${limit}px`);
  }
  const viewportObserver=new ResizeObserver(fitDrawer);
  for(const bar of fixedBars)viewportObserver.observe(bar);
  viewportObserver.observe(app.host);
  function viewport(){
    const view=window.visualViewport;
    if(view&&Math.abs(view.scale-1)>.03)return;
    const height=view?.height||window.innerHeight;
    app.host.style.setProperty('--ppt-top',`${Math.max(0,view?.offsetTop||0)}px`);
    app.host.style.setProperty('--ppt-height',`${height}px`);
    app.host.classList.toggle('ppt-short',height<430);
    fitDrawer();
  }
  placePanels();viewport();
  window.visualViewport?.addEventListener('resize',viewport);
  window.visualViewport?.addEventListener('scroll',viewport);
  window.addEventListener('resize',viewport);
  app.setRender(render,{
    commitPending:()=>{textEditor?.flush();commitNotes();},
    commitEditing:()=>{textEditor?.commit();commitNotes();},
    getPosition:()=>({slide:active}),
    restorePosition:position=>{
      if(!Number.isInteger(position.slide)||position.slide<0)return;
      active=position.slide;
      revealResume=true;
    }
  });
  return {...app.lifecycle,dispose(){
    textEditor.dispose();
    closeShow?.();
    for(const dialog of dialogs)dialog.close();
    observer?.disconnect();viewportObserver.disconnect();detachCanvas();detachFilm();
    document.removeEventListener('keydown',editorKeys);film.removeEventListener('keydown',filmKeys);
    phone.removeEventListener('change',placePanels);
    window.visualViewport?.removeEventListener('resize',viewport);
    window.visualViewport?.removeEventListener('scroll',viewport);
    window.removeEventListener('resize',viewport);
    app.lifecycle.dispose();
  }};
}
