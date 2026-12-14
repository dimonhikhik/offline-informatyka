import { el } from '../../components/ui.js';
import { icon } from './icons.js';
import { action,compact,modal } from './studio.js';
import { maxTaskLength,maxTestLength,maxTests,testCase } from './project.js';

const field=(label,control)=>el('label',{},label,control);
const normalize=text=>text.replace(/\r\n?/g,'\n').replace(/\n$/,'');
const preview=text=>text.trim().split('\n').at(-1).slice(0,60)||'∅';

export const matchesOutput=(expected,output)=>normalize(expected)===normalize(output);

export function createChecks({project,change,run,stop,notify}){
  const element=el('section',{className:'py-checks','aria-label':'Перевірка програми'});
  const task=action('NotebookText','Умова задачі',()=>editTask());
  const add=action('Plus','Додати тест',()=>editTest());
  const all=action('Play','Перевірити всі',()=>execute([...project().tests]));
  const halt=action('Square','Зупинити перевірку',()=>{cancel();stop();});
  const status=el('span',{role:'status','aria-live':'polite'});
  const list=el('div',{className:'py-check-list'});
  const note=el('p',{},'Тести й умова зберігаються у проєкті .python.json.');
  element.append(el('div',{className:'py-check-title'},icon('ListChecks'),'Тести',status),
    el('div',{className:'py-check-tools'},all,halt,add,task),list,note);

  // Test results are transient and belong to one revision of the program.
  const results=new Map(),expanded=new Set();
  let active=null,dialog=null,disposed=false;

  function edit(title,content,apply){
    if(dialog||active||disposed)return;
    const error=el('p',{role:'alert'});
    const form=el('form',{},...content,error,
      el('div',{className:'py-check-actions'},action('X','Скасувати',()=>dialog.close()),
        el('button',{type:'submit'},icon('Check'),'Зберегти')));
    // Task editing is available from the code pane even when this tab is hidden.
    const box=modal(element.closest('.py-lab')??element,title,form);
    box.classList.add('py-check-dialog');
    dialog=box;
    box.addEventListener('close',()=>{if(dialog===box)dialog=null;},{once:true});
    const target=project();
    form.addEventListener('submit',event=>{
      event.preventDefault();
      if(target!==project()||disposed){box.close();return;}
      try{apply(target);change();draw();box.close();}
      catch(failure){error.textContent=failure.message;}
    });
    box.querySelector('textarea').focus();
  }

  function editTask(){
    const input=el('textarea',{rows:6,maxlength:maxTaskLength,placeholder:'Що потрібно зробити?'},project().task);
    edit('Умова задачі',[field('Текст завдання',input),
      el('p',{},'Залиш поле порожнім, щоб прибрати умову.')],
      target=>{target.task=input.value.trim();});
  }

  function editTest(previous){
    const area=value=>el('textarea',{rows:3,maxlength:maxTestLength,spellcheck:'false',autocapitalize:'off',
      className:'py-check-data'},value);
    const input=area(previous?.input??''),expected=area(previous?.expected??'');
    edit(previous?'Редагувати тест':'Новий тест',[
      field('Вхідні дані',input),el('p',{},'Пиши кожну відповідь для input() з нового рядка.'),
      field('Очікуваний вивід',expected),el('p',{},'Вкажи весь вивід print() без запитань input(). Пробіли важливі.')
    ],target=>{
      const data=testCase({input:input.value,expected:expected.value});
      const i=previous?target.tests.indexOf(previous):target.tests.length;
      if(i<0||i>=maxTests)throw new Error('У проєкті може бути до '+maxTests+' тестів.');
      results.delete(previous);expanded.delete(previous);
      target.tests[i]=data;expanded.add(data);
    });
  }

  function remove(item,index){
    if(active||!confirm('Видалити тест '+(index+1)+'?'))return;
    project().tests.splice(index,1);
    results.delete(item);expanded.delete(item);change();draw();
  }

  function value(label,text){
    return el('div',{},el('span',{},label),text===''?el('em',{},'Порожньо'):el('pre',{},text));
  }
  function row(item,index){
    const number=index+1,result=results.get(item),pending=active?.item===item;
    const state=pending?'pending':result?result.pass?'pass':'fail':'idle';
    const labels={pending:'Виконується',pass:'Збіг',fail:result?.error?'Помилка':'Розбіжність',idle:'Не перевірено'};
    const show=compact('Play','Перевірити тест '+number,()=>execute([item]));
    const modify=compact('Pencil','Редагувати тест '+number,()=>editTest(item));
    const del=compact('Trash2','Видалити тест '+number,()=>remove(item,index));
    show.disabled=modify.disabled=del.disabled=!!active;
    const label='Тест '+number;
    const title=el('summary',{'aria-label':label+' · '+labels[state]},
      icon('ChevronDown'),el('span',{className:'py-check-id'},label),
      el('span',{className:'py-check-sample'},preview(item.input)+' → '+preview(item.expected)),
      el('span',{className:'py-check-status'},result&&!pending?icon(result.pass?'CircleCheck':'CircleX'):null,labels[state]));
    const detail=el('details',{open:expanded.has(item)},title,
      el('div',{className:'py-check-info'},
        value('Вхідні дані',item.input),value('Очікуваний вивід',item.expected),
        result?value('Отриманий вивід',result.output):null,
        result?.error?el('p',{className:'py-check-error'},result.error):null,
        el('div',{className:'py-check-actions'},modify,del)));
    detail.addEventListener('toggle',()=>{
      if(detail.isConnected){
        if(detail.open)expanded.add(item);else expanded.delete(item);
      }
    });
    return el('div',{className:'py-check-row','data-state':state},detail,show);
  }

  function draw(){
    if(disposed)return;
    const {tests}=project();
    const passed=tests.filter(t=>results.get(t)?.pass).length;
    status.textContent=active?'Тест '+(tests.indexOf(active.item)+1)+'…':
      results.size?'Збігів '+passed+' з '+tests.length:'';
    add.disabled=!!active||tests.length>=maxTests;
    task.disabled=!!active;
    all.hidden=!!active||!tests.length;
    halt.hidden=!active;
    list.replaceChildren(...(tests.length?tests.map(row):[
      el('p',{},'Додай вхідні дані та очікуваний вивід. Перевір один приклад або запусти всі тести разом.')
    ]));
  }

  async function execute(items){
    if(disposed||active||!items.length)return;
    const sequence={item:null};
    active=sequence;
    for(const item of items)results.delete(item);
    try{
      for(const item of items){
        sequence.item=item;
        draw();
        const {output='',error=''}=await run(item.input);
        if(active!==sequence)return;
        const pass=!error&&matchesOutput(item.expected,output);
        results.set(item,{output,error,pass});
        if(!pass||items.length===1)expanded.add(item);
      }
    }catch(error){
      if(active===sequence)notify(error.message||'Не вдалося виконати тест.');
    }finally{
      if(active===sequence){active=null;draw();}
    }
  }

  function cancel(){
    if(!active)return;
    active=null;draw();
  }
  function invalidate(){
    if(!active&&!results.size)return;
    const running=!!active;
    active=null;results.clear();
    if(running)stop();
    draw();
  }
  function reset(){
    dialog?.close();
    active=null;results.clear();expanded.clear();
    draw();
  }
  function dispose(){
    disposed=true;
    reset();
  }
  draw();
  return {element,reset,busy:()=>!!active,dispose,editTask,invalidate,cancel};
}
