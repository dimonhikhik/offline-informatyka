import { el,download } from '../../components/ui.js';
import { createAutosave } from '../../core/storage/autosave.js';
import { storageError } from '../../core/storage/database.js';
import { guideFor } from '../../practice/guide.js';
import { blankProject,readProject,projectBlob,scriptBlob,projectExtension,cleanProjectName,addProjectFile,checkFilename,maxFileSize,maxTotalSize } from './project.js';
import { createRunner } from './runner.js';
import { createGuide } from './guide.js';
import { createTkView } from './tk-view.js';
import { libraries,normalizePackages,readPackages,savePackages } from './libraries.js';
import { createCode } from './code.js';
import { createChecks } from './checks.js';
import { createPlayback } from './playback.js';
import { icon } from './icons.js';
import { block,action,compact,prefs,modal,historyDialog,revisions,diagnosticPanel,explain,shareScript } from './studio.js';

if(typeof document!=='undefined'){
  await Promise.all(['studio','code','checks'].map(file=>new Promise((resolve,reject)=>{
    const link=el('link',{rel:'stylesheet',href:new URL(file+'.css',import.meta.url)});
    link.onload=resolve;link.onerror=reject;document.head.append(link);
  })));
  // A previously cached shell may still import the old editor layout.
  for(const sheet of document.styleSheets){
    if(sheet.href?.split('?')[0]!==new URL('../../styles/main.css',import.meta.url).href)continue;
    const i=Array.from(sheet.cssRules).findIndex(r=>r.href==='./python.css');
    if(i>=0)sheet.deleteRule(i);
  }
}
const isScript=name=>/\.py$/i.test(name);
const phone=()=>matchMedia('(max-width:675px) and (min-height:481px), (max-width:559px)').matches;
const button=(label,onClick,attrs={})=>el('button',{type:'button',onClick,...attrs},label);

export function mount(root,{filesystem,notify,fileId,rememberWork,resume}){
  let project=blankProject(),record,active=project.entry,disposed=false,opening=false,loading=Promise.resolve(),manual=false;
  let state='boot',runtimePackages=[],guideKey,session=false,dialog,selectedPackages=readPackages(),failedPackages=[];
  let offlineReady=false,reloadReady=false,interactiveInput=false,tab='result',revision=0,runRevision,seek=false,pending,diagnostic;
  let transcript='',chunks=[],outputFrame,lastInput,answers=[],frames=[];
  const positions=new Map(),points=new Map();
  const enabled={
    tests:prefs.get('tests',false)===true,
    examples:prefs.get('examples',false)===true,
    steps:prefs.get('steps',false)===true
  };
  const host=el('section',{className:'python-editor py-lab','aria-label':'Середовище Python','data-theme':prefs.get('theme','light')});
  const name=el('input',{className:'py-title',value:'Моя програма',maxlength:125,'aria-label':'Назва проєкту',onInput:()=>autosave.change()});
  const cursor=el('span',{className:'py-cursor'});
  const status=el('span',{className:'python-status',role:'status'},'Готуємо Python…');
  const version=el('span',{className:'py-version'},'Python');
  const files=el('div',{className:'python-file-tabs','aria-label':'Файли проєкту'});
  const activeFile=()=>project.files.find(file=>file.name===active);
  const code=createCode({
    onChange(text){activeFile().text=text;edited();},
    onBreakpoints(lines){points.set(active,lines);},
    onCursor(line,col){cursor.textContent='Ряд. '+line+' · Стовп. '+col;},
    onFocus(focused){if(focused&&phone()&&!inputForm.matches(':focus-within'))collapse(true);}
  });
  const editor=code.editor;
  code.element.addEventListener('focusin',event=>{if(phone()&&event.target.matches('input'))collapse(true);});
  const getPosition=()=>({file:active,...code.getPosition()});
  const autosave=createAutosave(async()=>{
    const pythonVersions=revisions(record,manual);manual=false;
    record=await filesystem.saveFile({...record,name:cleanProjectName(name.value)+projectExtension,
      blob:projectBlob(project),pythonVersions,moduleId:'python'});
    if(!disposed)rememberWork?.(record,{position:getPosition()});
  },(phase,error)=>{
    if(disposed)return;
    const text={dirty:'Є зміни',saving:'Зберігаємо…',saved:'Збережено',error:'Помилка збереження'}[phase];
    saveButton.dataset.state=phase;
    saveButton.lastChild.textContent=text;
    saveButton.title=phase==='error'?storageError(error):text+' · Мої файли';
    if(phase==='error')notify(saveButton.title);
  },650);
  async function save(){
    if(!record&&!autosave.dirty())autosave.change();
    manual=autosave.dirty();
    try{await autosave.flush();}catch(error){notify(storageError(error));}
  }
  async function history(){
    try{
      await autosave.flush();
      if(!disposed)historyDialog(host,record,next=>loadDocument(()=>({next,title:name.value,stored:record,restore:true})));
    }catch(error){notify(storageError(error));}
  }
  function edited(){
    revision++;checks.invalidate();autosave.change();
    if(playback.current()||diagnostic){
      playback.reset();diagnostic=undefined;issue.replaceChildren();code.highlight(0);paintOutput();
      generated.hidden=issue.hidden=false;
      if(state==='ready')status.textContent='Код змінено';
    }
    updateControls();
  }
  function renderFiles(){
    files.replaceChildren(...project.files.map(f=>{
      const item=action(isScript(f.name)?'FileCode':'FileText',f.name,()=>openFile(f.name),
        {'aria-pressed':String(f.name===active)});
      if(f.name===project.entry)item.append(el('small',{},'Головний'));
      return item;
    }));
    const current=files.querySelector('[aria-pressed=true]');
    if(current.offsetLeft<files.scrollLeft||current.offsetLeft+current.offsetWidth>files.scrollLeft+files.clientWidth)
      files.scrollLeft=current.offsetLeft;
    const otherSize=project.files.reduce((size,f)=>size+(f.name===active?0:f.text.length),0);
    editor.maxLength=Math.min(maxFileSize,maxTotalSize-otherSize);
    mainFile.disabled=!isScript(active)||active===project.entry;
    removeFile.disabled=active===project.entry;
    exportPy.disabled=!isScript(active);
    share.disabled=!isScript(active);
    runButton.title='Запустити '+project.entry+' · Ctrl+Enter';
    runFile.textContent=project.entry;
    const prefix=editor.value.slice(0,editor.selectionStart);
    cursor.textContent='Ряд. '+prefix.split('\n').length+' · Стовп. '+(prefix.length-prefix.lastIndexOf('\n'));
    updateControls();
  }
  function openFile(filename,position){
    if(!project.files.some(f=>f.name===filename))return;
    if(active!==filename)positions.set(active,getPosition());
    else if(!position)position=getPosition();
    active=filename;
    code.open(activeFile().text,active,{...(position??positions.get(active)),breakpoints:points.get(active)});
    const marker=playback.current()??diagnostic;
    if(marker?.file===active)code.highlight(marker.line,playback.current()?'step':'error');
    renderFiles();
  }
  const checks=createChecks({project:()=>project,change:()=>{syncTask();autosave.change();},run:testRun,stop,notify});
  const task=action('NotebookText','Завдання',()=>{
    if(project.task)toggleTask(taskBox.hidden);else checks.editTask();
  });
  const taskText=el('span',{});
  const taskBox=block('py-task',icon('Lightbulb'),taskText,compact('Pencil','Редагувати умову',checks.editTask));
  function toggleTask(open){
    taskBox.hidden=!enabled.tests||!open;
    task.setAttribute('aria-pressed',String(!taskBox.hidden));
  }
  function syncTask(){
    if(taskText.textContent===project.task)return;
    taskText.textContent=project.task;toggleTask(!!project.task);
  }
  const examples=block('python-guide-pane');
  const tk=createTkView(message=>{if(session||busy())runner.send(message);});
  const tkIntro=el('p',{},'Запусти програму з Tkinter, щоб побачити її вікно.');
  const tkPane=block('python-window',tkIntro,tk.element);
  const terminal=el('pre',{className:'python-terminal',tabindex:0,'aria-label':'Вивід програми'});
  const stdin=el('textarea',{rows:3,maxlength:20000,'aria-label':'Рядки для input()',placeholder:'Один рядок на кожен input()',
    onInput:()=>{project.input=stdin.value;autosave.change();syncInput();}});
  const inputExplanation=el('p',{});
  const inputCount=el('small',{});
  const inputToggle=compact('Keyboard','Вхідні дані',()=>{
    prepared.open=!prepared.open;
    if(prepared.open)stdin.focus({preventScroll:true});
  },{'aria-expanded':'false',className:'py-input-toggle'});
  const prepared=el('details',{className:'python-stdin'},el('summary',{},icon('Keyboard'),'Вхідні дані',inputCount,icon('ChevronDown')),inputExplanation,stdin);
  prepared.addEventListener('toggle',()=>inputToggle.setAttribute('aria-expanded',String(prepared.open)));
  function syncInput(){
    inputCount.textContent=project.input?project.input.split('\n').length+' ряд.':'';
    inputToggle.title='Вхідні дані'+(project.input?' · '+inputCount.textContent:'');
    inputToggle.classList.toggle('py-has-input',!!project.input);
  }
  const inputValue=el('input',{type:'text',maxlength:2000,'aria-label':'Відповідь для input()',autocomplete:'off',autocapitalize:'off'});
  const inputPrompt=el('label',{for:'python-answer'});
  inputValue.id='python-answer';
  const inputForm=el('form',{className:'python-live-input',hidden:true,onSubmit:event=>{
    event.preventDefault();
    if(state!=='input')return;
    const value=inputValue.value;
    answers.push(value);inputValue.value='';inputForm.hidden=true;
    setState('running','Виконуємо…');runner.send({type:'input',value});
  }},inputPrompt,block('py-row',inputValue,el('button',{type:'submit',className:'py-primary'},icon('CornerDownLeft'),'Ввести')));
  const playback=createPlayback({points,source:name=>project.files.find(f=>f.name===name)?.text,display:frame=>{
    if(frame.file!==active)openFile(frame.file);
    code.highlight(frame.line,'step');paintOutput(frame.offset);
    issue.hidden=true;generated.hidden=true;
    setState('ready','Крок · рядок '+frame.line);
  },finish:()=>{code.highlight(0);finish(!diagnostic);}});
  const runFile=el('span',{});
  const issue=block('py-diagnostic'),generated=block('py-generated');
  const welcome=el('p',{className:'py-welcome'},'Натисни «Запустити», щоб побачити результат.');
  const log=block('py-log',welcome,terminal,issue,generated);
  const repeat=compact('ListRestart','Повторити з тими ж даними',()=>run('repeat'));
  const copy=compact('Copy','Скопіювати вивід',async()=>{
    const value=terminal.textContent+(issue.hidden?'':diagnostic?.detail??'');
    try{await navigator.clipboard.writeText(value);}
    catch{
      const area=el('textarea',{rows:8,readonly:true},value);
      modal(host,'Скопіюй вивід',area);area.select();
    }
  });
  const clear=compact('Eraser','Очистити консоль',()=>{clearOutput();updateControls();});
  const result=block('python-result',block('py-row py-console-head',icon('Terminal'),runFile,inputToggle,repeat,copy,clear),
    log,inputForm,playback.vars,prepared);
  const panes={result,tk:tkPane,tests:checks.element,examples};
  const tabs=block('py-tabs');
  const tabButtons={};
  for(const [id,mark,label] of [['result','Terminal','Консоль'],['tk','AppWindow','Tkinter'],['tests','ListChecks','Тести'],['examples','BookOpen','Приклади']]){
    const btn=action(mark,label,()=>{
      if(phone()&&tab===id&&!host.classList.contains('py-collapsed'))collapse(true);else show(id);
    },{'data-tab':id});
    tabs.append(btn);tabButtons[id]=btn;
  }
  function collapse(value){
    host.classList.toggle('py-collapsed',value);
    for(const [id,b] of Object.entries(tabButtons))b.setAttribute('aria-pressed',String(tab===id&&(!value||!phone())));
  }
  function show(id){
    if(id==='code'){collapse(phone());return;}
    tab=id;host.classList.remove('py-focus');
    for(const [key,pane] of Object.entries(panes))pane.hidden=key!==id;
    collapse(false);
  }

  function paintOutput(offset=transcript.length){
    cancelAnimationFrame(outputFrame);outputFrame=undefined;
    terminal.replaceChildren();
    for(const {start,text,stream} of chunks){
      if(start>=offset)break;
      terminal.append(el('span',{'data-stream':stream},text.slice(0,offset-start)));
    }
    log.scrollTop=log.scrollHeight;
  }
  function appendOutput(text,stream='stdout'){
    if(!text||transcript.length>=100000)return;
    const start=transcript.length;
    text=text.slice(0,100000-start);transcript+=text;
    const last=chunks.at(-1);
    if(last?.stream===stream)last.text+=text;else chunks.push({start,text,stream});
    outputFrame??=requestAnimationFrame(()=>paintOutput(playback.current()?.offset));
  }
  function clearOutput(){
    transcript='';chunks=[];diagnostic=undefined;frames=[];
    playback.reset();code.highlight(0);
    issue.replaceChildren();generated.replaceChildren();welcome.hidden=true;paintOutput();
  }
  function jump(file,line,column){
    if(file!==active)openFile(file);
    if(file===active)code.jump(line,column);
  }
  function fix(file,line,offset){
    jump(file,line,offset+1);
    if(active===file)code.insert(':');
  }
  function finish(ok){
    issue.hidden=false;generated.hidden=false;
    if(diagnostic){
      const source=project.files.find(f=>f.name===diagnostic.file)?.text;
      issue.replaceChildren(diagnosticPanel(diagnostic,source,jump,fix));
      if(diagnostic.name==='EOFError'&&!interactiveInput)prepared.open=true;
      if(source!=null){
        if(active!==diagnostic.file)openFile(diagnostic.file);
        code.highlight(diagnostic.line,'error');
      }
      show('result');
    }
    setState('ready',!ok?'Помилка у програмі':session?'Вікно відкрите':'Виконано');
    paintOutput();
    if(diagnostic)log.scrollTop=issue.offsetTop-6;
  }
  function renderGenerated(items){
    generated.replaceChildren();
    for(const {name:filename,text} of items){
      const row=block('py-row',icon('FileText'),
        button(filename,()=>modal(host,filename,el('pre',{className:'py-history-preview'},text)),{title:'Переглянути '+filename}),
        compact('Download','Завантажити '+filename,()=>download(new Blob([text],{type:'text/plain;charset=utf-8'}),filename)),
        action('Save','До проєкту',()=>{
          try{
            const prev=project.files.find(f=>f.name===filename);
            if(prev){
              if(!confirm('Замінити вміст «'+filename+'» результатом виконання?'))return;
              if(text.length>maxFileSize||project.files.reduce((n,f)=>n+(f===prev?0:f.text.length),text.length)>maxTotalSize)
                throw Error('Зменш обсяг файлів проєкту.');
              prev.text=text;points.delete(filename);
            }else addProjectFile(project,filename,text);
            openFile(filename);edited();row.remove();
          }catch(error){notify(error.message);}
        },{title:'Зберегти '+filename+' у проєкт'}));
      generated.append(row);
    }
  }
  function busy(){return state==='running'||state==='input';}
  function updateControls(){
    runButton.disabled=opening||busy()||state==='boot';
    stepButton.disabled=opening||busy()||state!=='ready';
    stopButton.disabled=!session&&!busy()&&!playback.current()&&!pending;
    stopButton.hidden=stopButton.disabled;
    inputToggle.disabled=busy();
    switches.steps.disabled=busy();
    switches.tests.disabled=busy()&&checks.busy();
    repeat.disabled=!lastInput||stepButton.disabled;
    clear.disabled=busy();copy.disabled=!transcript&&!diagnostic;
    undo.disabled=!code.canUndo();redo.disabled=!code.canRedo();
    host.dataset.state=state;host.dataset.playback=String(!!playback.current());
    runButton.lastChild.textContent=state==='error'?'Повторити':'Запустити';
  }
  function setState(next,text){state=next;status.textContent=text;updateControls();}
  function clearSession(){
    inputForm.hidden=true;inputValue.value='';tk.clear();tkIntro.hidden=false;session=false;
  }
  function sendRun(stdin,debug=false,testing=false){
    const main=project.files.find(f=>f.name===project.entry);
    runRevision=revision;
    runner.send({type:'run',code:main.text,name:main.name,files:project.files.filter(f=>f!==main),stdin,debug,testing});
  }
  function run(mode){
    if(opening||busy())return;
    if(state==='error'){clearOutput();runner.start();return;}
    if(state!=='ready')return;
    if(mode==='step'&&playback.current()){show('result');playback.next();return;}
    editor.blur();clearSession();clearOutput();show('result');prepared.open=false;
    answers=mode==='repeat'?[...lastInput]:project.input?project.input.split('\n'):[];
    seek=enabled.steps&&mode!=='step'&&Array.from(points.values()).some(list=>list.length);
    const debug=mode==='step'||seek;
    setState('running',debug?'Записуємо кроки…':'Виконуємо…');
    sendRun(answers,debug);
  }
  function settleTest(error){
    if(!pending)return;
    const test=pending;pending=null;clearTimeout(test.timer);
    test.resolve({output:test.output,error:error||test.error});
  }
  function testRun(input){
    if(opening||state!=='ready')throw Error('Дочекайся готовності Python.');
    clearSession();clearOutput();
    setState('running','Перевіряємо…');
    return new Promise(resolve=>{
      const timer=setTimeout(()=>{
        // Keep the batch waiting until the fresh worker can accept the next test.
        pending.error='Час виконання перевищив 5 с. Перевір умову циклу.';
        pending.recovering=true;
        runner.restart();
      },5000);
      pending={resolve,timer,output:''};
      sendRun(input?input.split('\n'):[],false,true);
    });
  }
  function stop(){
    if(playback.current()&&!session){playback.end();return;}
    if(pending?.recovering){checks.cancel();settleTest('Зупинено');updateControls();return;}
    if(!session&&!busy())return;
    checks.cancel();settleTest('Зупинено');
    clearSession();playback.reset();code.highlight(0);
    appendOutput('\nВиконання зупинено.\n');runner.restart();
  }
  function receive(message){
    if(disposed)return;
    const {type}=message;
    if(type==='loading'){
      if(pending&&!pending.recovering){checks.cancel();settleTest('Перезапуск Python');}
      runtimePackages=[];failedPackages=[];renderGuide();setState('boot','Готуємо Python…');return;
    }
    if(type==='ready'||type==='offline'){
      offlineReady=!!message.offlineReady;reloadReady=!!message.offlineReload;
      offline.lastChild.textContent=reloadReady?'Офлайн-копія':offlineReady?'Офлайн у вкладці':'Потрібна мережа';
      offline.title=offline.lastChild.textContent;offline.setAttribute('aria-label',offline.title);
      offline.dataset.ready=reloadReady?'reload':offlineReady?'tab':'no';
      if(type==='offline')return;
      runtimePackages=normalizePackages(message.packages);
      failedPackages=normalizePackages(message.failedPackages);
      interactiveInput=!!message.interactiveInput;
      inputExplanation.textContent=interactiveInput?'Заповни наперед або вводь відповіді під час виконання.':'У цьому браузері заповни по одному рядку на кожен виклик input() перед запуском.';
      if(!interactiveInput&&/\binput\s*\(/.test(activeFile().text))prepared.open=true;
      renderGuide();version.textContent='Python '+message.version;setState('ready','Готово');
      if(pending?.recovering){settleTest();updateControls();}
      if(failedPackages.length)notify('Не вдалося підключити '+failedPackages.map(key=>libraries[key][0]).join(', ')+'. Повтори спробу в налаштуваннях.');
      return;
    }
    if(type==='status'){status.textContent=message.message;return;}
    if(type==='error'){
      clearSession();
      if(pending)settleTest(message.message);
      else{welcome.hidden=true;appendOutput(message.message+'\n','stderr');show('result');}
      setState(message.fatal===false?'ready':'error','Не вдалося запустити');return;
    }
    if(pending){
      if(type==='output'&&message.stream==='stdout')pending.output+=message.text;
      if(type==='diagnostic')pending.error=message.name+' · '+explain(message);
      if(type==='done'){
        settleTest(message.interactive?'Вікно Tkinter потребує ручної перевірки.':undefined);
        setState('ready','Перевірено');
      }
      return;
    }
    if(type==='output'){appendOutput(message.text,message.stream);return;}
    if(type==='input'){
      inputPrompt.textContent=message.prompt||'Введи значення';
      setState('input','Очікуємо введення');inputForm.hidden=false;show('result');
      prepared.open=false;inputValue.focus({preventScroll:true});return;
    }
    if(type==='tk'&&message.model){
      const visible=!!(message.model.windows?.length||message.model.dialog);
      if(visible&&!session){show('tk');status.textContent='Вікно відкрите';}
      session=visible;tk.update(message.model);tkIntro.hidden=visible;updateControls();return;
    }
    if(type==='trace'&&runRevision===revision){
      frames=message.frames;
      if(message.truncated)notify('Записано 500 кроків. Програму зупинено. Для повного запуску прибери точки зупинки.');
    }
    if(type==='diagnostic'){
      if(runRevision===revision)diagnostic=message;
      else appendOutput(message.detail,'stderr');
    }
    if(type==='files'&&runRevision===revision)renderGenerated(message.files);
    if(type==='done'){
      session=!!message.interactive;inputForm.hidden=true;lastInput=answers;
      if(frames.length){
        show('result');playback.start(frames,seek);frames=[];
      }else finish(message.ok);
    }
  }
  const runner=createRunner(receive,selectedPackages);

  async function loadDocument(create){
    if(opening||disposed)return;
    opening=true;host.inert=true;updateControls();
    try{
      await autosave.flush();
      const {next,title,stored,restore}=await create();
      if(disposed)return;
      if(session||busy()||pending)stop();
      clearOutput();positions.clear();points.clear();code.reset();
      lastInput=undefined;project=next;record=stored;name.value=cleanProjectName(title);
      stdin.value=project.input;prepared.open=false;syncInput();
      checks.reset();syncTask();toggleTask(!!project.task);
      const saved=stored&&!restore?resume?.position:undefined;
      active=project.files.some(f=>f.name===saved?.file)?saved.file:project.entry;
      openFile(active,saved??{});show('result');welcome.hidden=false;
      if(state==='ready')status.textContent='Готово';
      if(restore)manual=true;
      if(record&&!restore)rememberWork?.(record,{position:getPosition()});else autosave.change();
    }catch(error){if(!disposed)notify(storageError(error));}
    finally{opening=false;host.inert=false;if(!disposed)updateControls();}
  }
  function renderGuide(){
    const key=enabled.examples?runtimePackages.join(','):null;
    if(key===guideKey)return;
    guideKey=key;
    if(enabled.examples)examples.replaceChildren(createGuide({packages:runtimePackages,examplesOnly:true,onExample:openExample}));
    else examples.replaceChildren();
  }
  function openExample(example){
    return loadDocument(()=>({next:blankProject(example),title:example.title}));
  }
  function help(){
    const guide=createGuide({packages:runtimePackages,onExample:example=>{box.close();openExample(example);}});
    const box=modal(host,'Довідка Python',guide);
    box.classList.add('py-help');
    guide.querySelector('input').focus({preventScroll:true});
  }
  const projectInput=el('input',{type:'file',hidden:true,accept:'.py,.python.json',onChange:event=>{
    const [file]=event.target.files;event.target.value='';
    if(file)loadDocument(async()=>({next:await readProject(file,file.name),title:file.name}));
  }});
  const fileInput=el('input',{type:'file',hidden:true,multiple:true,accept:'.py,.txt,.csv,.json','aria-label':'Додати файли',onChange:async event=>{
    const additions=[...event.target.files];event.target.value='';
    const target=project;
    for(const file of additions){
      try{
        if(file.size>600000)throw new Error('Файл завеликий: '+file.name);
        const text=(await file.text()).replace(/^\uFEFF/,'').replace(/\r\n?/g,'\n');
        if(target!==project||disposed)return;
        openFile(addProjectFile(project,file.name,text));edited();show('code');
      }catch(error){notify(error.message);}
    }
  }});

  function fileDialog(rename){
    if(dialog?.open)return;
    const previous=active,input=el('input',{maxlength:80,value:rename?active:'модуль.py','aria-label':'Назва файла',required:true});
    const error=el('p',{className:'python-note',role:'alert'});
    const form=el('form',{onSubmit:event=>{
      event.preventDefault();
      try{
        if(rename){
          const next=checkFilename(input.value,project,previous);
          if(previous===project.entry&&!isScript(next))throw new Error('Головний файл має мати розширення .py.');
          const position=getPosition();
          activeFile().name=next;code.rename(previous,next);
          if(previous!==next){points.set(next,points.get(previous)??[]);points.delete(previous);}
          if(project.entry===previous)project.entry=next;
          positions.delete(previous);active=next;
          openFile(next,position);
        }else openFile(addProjectFile(project,input.value));
        edited();dialog.close();show('code');
      }catch(failure){error.textContent=failure.message;}
    }},el('h2',{},rename?'Перейменувати файл':'Новий файл'),input,error,
      el('div',{className:'python-dialog-actions'},button('Скасувати',()=>dialog.close()),el('button',{className:'primary',type:'submit'},'Готово')));
    dialog=el('dialog',{className:'python-dialog'},form);
    dialog.addEventListener('close',()=>dialog.remove(),{once:true});
    host.append(dialog);dialog.showModal();input.focus();input.select();
  }

  function settingsDialog(){
    if(dialog?.open)return;
    const draft=new Set(selectedPackages),controls=new Map();
    const choices=el('fieldset',{className:'python-library-options'},el('legend',{},'Додаткові бібліотеки'));
    for(const [key,[label,,description]] of Object.entries(libraries)){
      const control=el('input',{type:'checkbox',name:key,checked:draft.has(key),onChange:()=>{
        if(control.checked)draft.add(key);else draft.delete(key);
        syncDependency();
      }});
      controls.set(key,control);
      choices.append(el('label',{},control,el('span',{},el('strong',{},label),el('small',{},description))));
    }
    function syncDependency(){
      const mpmath=controls.get('mpmath');
      mpmath.checked=draft.has('mpmath')||draft.has('sympy');
      mpmath.disabled=draft.has('sympy');
    }
    syncDependency();
    const form=el('form',{onSubmit:event=>{
      event.preventDefault();
      const next=normalizePackages([...draft]);
      const changed=next.join(',')!==selectedPackages.join(',');
      try{savePackages(next);}
      catch{notify('Не вдалося зберегти налаштування у браузері. Вибір діятиме до закриття редактора.');}
      selectedPackages=next;dialog.close();
      if(!changed&&!failedPackages.length&&state!=='error')return;
      checks.cancel();settleTest('Зупинено');clearSession();
      runner.restart(selectedPackages);
    }},el('h2',{id:'python-settings-title'},'Бібліотеки Python'),
      el('p',{className:'python-note'},'Без вибраних бібліотек завантажується лише базовий Python зі стандартними модулями. Вибір зберігається в цьому браузері.'),
      ...runtimePackages.map(key=>action('CodeXml','Вставити '+libraries[key][1],()=>{
        dialog.close();
        if(!isScript(active))openFile(project.entry);
        const start=editor.selectionStart?editor.value.lastIndexOf('\n',editor.selectionStart-1)+1:0;
        editor.setSelectionRange(start,start);
        code.insert(editor.value.slice(start).match(/^[ \t]*/)[0]+libraries[key][1]+'\n');
      })),choices,
      el('p',{className:'python-note'},'Зміна бібліотек перезапустить Python і зупинить поточну програму. Код залишиться в редакторі.'),
      el('div',{className:'python-dialog-actions'},button('Скасувати',()=>dialog.close()),el('button',{className:'primary',type:'submit'},'Застосувати')));
    dialog=el('dialog',{className:'python-dialog python-settings','aria-labelledby':'python-settings-title'},form);
    dialog.addEventListener('close',()=>dialog.remove(),{once:true});
    host.append(dialog);dialog.showModal();
  }

  const mainFile=action('Pin','Зробити головним',()=>{project.entry=active;edited();renderFiles();});
  const removeFile=action('Trash2','Видалити файл',()=>{
    if(active===project.entry||!confirm('Видалити «'+active+'» з проєкту?'))return;
    const previous=active;
    project.files=project.files.filter(f=>f.name!==previous);
    openFile(project.entry);points.delete(previous);positions.delete(previous);code.forget(previous);edited();
  });
  const exportPy=action('FileDown','Завантажити .py',()=>download(scriptBlob(activeFile().text),active));
  const share=action('Share2','Поділитися .py',()=>shareScript(host,activeFile()),
    {hidden:location.protocol!=='https:'||!location.hostname.endsWith('.github.io')});
  const saveButton=action('CircleCheck','Автозбереження',save,{className:'python-save','aria-label':'Зберегти'});
  const runButton=action('Play','Запустити',()=>run(),{className:'py-run'});
  const stopButton=compact('Square','Зупинити',stop,{className:'py-stop'});
  const stepButton=action('StepForward','Крок',()=>run('step'),{className:'py-step',title:'Покроковий перегляд · F6'});
  const undo=compact('Undo2','Скасувати дію',code.undo,{className:'py-wide'});
  const redo=compact('Redo2','Повторити дію',code.redo,{className:'py-wide'});
  const offline=action('HardDrive','Підготовка',()=>modal(host,'Робота без мережі',el('p',{},
    !offlineReady?'Дочекайся завантаження Python.':reloadReady?
      'Базовий Python збережено в браузері. Можна навіть перезавантажити сторінку без мережі.':
      'Можна запускати й зупиняти програми без мережі. Залиш цю вкладку відкритою.'),
    el('p',{},'Для додаткових бібліотек може знадобитися підключення до сервера.')),{className:'py-offline'});
  function menu(key,mark,label,...items){
    const node=el('details',{className:'python-menu '+key},el('summary',{'aria-label':label,title:label},icon(mark),el('span',{},label)),
      block('python-menu-body',...items));
    node.addEventListener('click',event=>{
      if(event.target.closest('button,a')&&!event.target.closest('[data-keep]'))node.open=false;
    });
    return node;
  }
  const fileMenu=menu('py-file','Folder','Файл',
    action('FilePlus','Новий проєкт',()=>loadDocument(()=>({next:blankProject(),title:'Моя програма'}))),
    action('FolderOpen','Відкрити проєкт або .py',()=>projectInput.click()),
    action('Save','Зберегти в «Мої файли»',save),
    action('History','Історія версій',history),el('hr'),exportPy,share,
    action('Download','Завантажити проєкт',()=>{
      try{download(projectBlob(project),cleanProjectName(name.value)+projectExtension);}
      catch(error){notify(error.message);}
    }),el('hr'),action('FilePlus','Новий файл',()=>fileDialog(false)),action('FileInput','Додати файли…',()=>fileInput.click()),
    action('FilePenLine','Перейменувати файл',()=>fileDialog(true)),mainFile,removeFile);
  let size=prefs.get('size',0);
  const sizeLabel=el('span',{});
  function changeSize(delta){
    size=Math.max(-2,Math.min(8,(Number(size)||0)+delta));
    host.style.setProperty('--py-size','calc(var(--py-base) + '+size+'px)');
    sizeLabel.textContent='Код '+parseInt(getComputedStyle(editor).fontSize)+' px';
    if(delta)prefs.set('size',size);
  }
  const theme=action('Moon','Темна тема',()=>{
    host.dataset.theme=host.dataset.theme==='dark'?'light':'dark';
    prefs.set('theme',host.dataset.theme);syncTheme();
  });
  function syncTheme(){
    const dark=host.dataset.theme==='dark',text=dark?'Світла тема':'Темна тема';
    theme.firstChild.replaceWith(icon(dark?'Sun':'Moon'));
    theme.lastChild.textContent=theme.title=text;theme.setAttribute('aria-label',text);
  }
  async function full(){
    try{
      if(document.fullscreenElement){await document.exitFullscreen();return;}
      if(host.requestFullscreen){await host.requestFullscreen();return;}
    }catch{/* Keep a code-only mode on browsers without the full-screen API. */}
    host.classList.toggle('py-focus');
  }
  const switches={};
  function option(key,mark,label){
    const control=action(mark,label,()=>setTool(key,!enabled[key]),{role:'switch','aria-checked':String(enabled[key])});
    switches[key]=control;
    return control;
  }
  function syncTools(){
    for(const key of ['tests','examples'])tabButtons[key].hidden=!enabled[key];
    tabs.dataset.count=2+Number(enabled.tests)+Number(enabled.examples);
    stepButton.hidden=!enabled.steps;
    code.setBreakpointsEnabled(enabled.steps);
    task.hidden=!enabled.tests;
    renderGuide();
  }
  function setTool(key,value){
    enabled[key]=value;
    prefs.set(key,value);
    switches[key].setAttribute('aria-checked',String(value));
    syncTools();
    if(key==='tests')toggleTask(!!project.task);
    if(key==='steps'){
      if(!value&&playback.current())playback.end();
      if(value)show('result');
    }else if(value)show(key);
    else if(tab===key)show('result');
  }
  const settings=menu('py-options','Settings','Налаштування',
    el('div',{className:'py-menu-label'},'Показувати в редакторі'),
    option('tests','ListChecks','Тести'),option('examples','BookOpen','Приклади'),option('steps','StepForward','Кроки'),
    el('hr'),
    action('Search','Знайти й замінити',code.find),
    action('Undo2','Скасувати дію',code.undo,{className:'py-narrow'}),
    action('Redo2','Повторити дію',code.redo,{className:'py-narrow'}),
    action('BookOpen','Довідка',help),
    action('NotebookPen','Редагувати умову',()=>{
      if(!enabled.tests)setTool('tests',true);
      checks.editTask();
    }),
    action('Bug','Як працюють кроки',()=>modal(host,'Покроковий перегляд',
      el('p',{},'Увімкни «Кроки» у налаштуваннях. Кнопка «Крок» запускає програму й записує до 500 виконаних рядків. Після введення даних можна переглянути вивід і зміни змінних після кожного рядка.'),
      el('p',{},'Торкнися номера рядка, щоб поставити або прибрати точку зупинки. «Запустити» покаже запис на першій точці, а кнопка переходу — на наступній.'),
      el('p',{},'F6 — наступний крок. Ctrl+Enter або F5 — запуск. Ctrl+S — зберегти. Ctrl+F — пошук.'))),
    el('hr'),block('py-row py-font',sizeLabel,compact('ZoomOut','Зменшити шрифт',()=>changeSize(-1),{'data-keep':true}),
      compact('ZoomIn','Збільшити шрифт',()=>changeSize(1),{'data-keep':true})),
    theme,action('Maximize','На весь екран',full),action('PanelRight','Показати або сховати панель',()=>host.classList.toggle('py-focus')),
    action('Settings2','Бібліотеки Python',settingsDialog));
  function closeMenus(event){
    for(const node of [fileMenu,settings])if(node.open&&!node.contains(event?.target))node.open=false;
  }
  const top=el('header',{className:'py-top'},
    el('a',{href:'#catalog',className:'py-back',title:'До каталогу','aria-label':'До каталогу'},icon('ArrowLeft')),
    fileMenu,name,saveButton,undo,redo,runButton,stepButton,stopButton,settings,projectInput,fileInput);
  const left=block('py-left',block('py-files',files,compact('Plus','Додати файл',()=>fileDialog(false)),guideFor(fileId),task),
    taskBox,code.element,playback.bar);
  const side=block('python-side',tabs,...Object.values(panes));
  const divider=el('div',{className:'py-handle',role:'separator',tabindex:0,'aria-label':'Розмір панелі результатів',
    'aria-valuemin':25,'aria-valuemax':72});
  const main=block('python-main',left,divider,side);
  const bottom=block('py-row py-status',version,offline,cursor,status);
  host.append(top,main,bottom);root.append(host);document.body.classList.add('python-focus-mode');

  function panelSize(value,save=false){
    const key=phone()?'height':'width';
    const percent=Math.max(25,Math.min(72,Math.round(value)));
    main.style.setProperty('--py-split',percent+'%');
    divider.setAttribute('aria-valuenow',percent);
    divider.setAttribute('aria-orientation',phone()?'horizontal':'vertical');
    if(save)prefs.set(key,percent);
  }
  divider.onpointerdown=e=>{divider.setPointerCapture(e.pointerId);};
  divider.onpointermove=e=>{
    if(!divider.hasPointerCapture(e.pointerId))return;
    const rect=main.getBoundingClientRect();
    collapse(false);
    panelSize(100*(phone()?(rect.bottom-e.clientY)/rect.height:(rect.right-e.clientX)/rect.width));
  };
  divider.onlostpointercapture=()=>panelSize(divider.getAttribute('aria-valuenow'),true);
  divider.onkeydown=e=>{
    const delta={ArrowLeft:5,ArrowUp:5,ArrowRight:-5,ArrowDown:-5}[e.key];
    if(delta){e.preventDefault();collapse(false);panelSize(+divider.getAttribute('aria-valuenow')+delta,true);}
  };
  function viewport(){
    const height=window.visualViewport?.height||innerHeight;
    host.classList.toggle('py-tiny',height<265);
    host.style.setProperty('--python-height',height+'px');
    host.classList.toggle('py-short',height<480);
    panelSize(phone()?prefs.get('height',42):prefs.get('width',40));
    collapse(phone()&&host.classList.contains('py-collapsed'));
    changeSize(0);
  }
  document.addEventListener('pointerdown',closeMenus);
  window.addEventListener('resize',viewport);window.visualViewport?.addEventListener('resize',viewport);
  host.addEventListener('keydown',event=>{
    if(event.isComposing||event.target.closest('dialog'))return;
    const command=event.ctrlKey||event.metaKey;
    if(event.key==='Escape'){closeMenus();host.classList.remove('py-focus');return;}
    if(event.key==='F5'||(command&&event.key==='Enter')){event.preventDefault();run();}
    if(event.key==='F6'){
      event.preventDefault();
      if(state!=='ready'||opening)return;
      if(!enabled.steps)setTool('steps',true);
      run('step');
    }
    if(command&&event.code==='KeyS'){event.preventDefault();save();}
  });
  const beforeUnload=event=>{if(autosave.dirty()){event.preventDefault();event.returnValue='';}};
  window.addEventListener('beforeunload',beforeUnload);
  viewport();syncTheme();syncTools();toggleTask(false);show('result');openFile(active,{});runner.start();
  if(fileId)loading=loadDocument(async()=>{
    const file=await filesystem.getFile(fileId);
    if(!file)throw new Error('Файл уже видалено.');
    const native=file.name.toLowerCase().endsWith(projectExtension);
    return {next:await readProject(file.blob,file.name),title:file.name,stored:native?file:undefined};
  });

  return {
    getResumePosition(id){if(record?.id===id)return getPosition();},
    async canLeave(){
      await loading;
      if(opening)return false;
      try{await autosave.flush();return true;}
      catch{return confirm('Не вдалося зберегти проєкт. Вийти без останніх змін?');}
    },
    dispose(){
      disposed=true;runner.dispose(!session&&['ready','boot'].includes(state));autosave.dispose();dialog?.close();
      checks.dispose();settleTest();code.dispose();cancelAnimationFrame(outputFrame);
      document.removeEventListener('pointerdown',closeMenus);
      window.removeEventListener('beforeunload',beforeUnload);
      window.removeEventListener('resize',viewport);window.visualViewport?.removeEventListener('resize',viewport);
      document.body.classList.remove('python-focus-mode');
    }
  };
}
