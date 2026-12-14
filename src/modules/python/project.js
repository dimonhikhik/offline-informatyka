export const projectExtension = '.python.json';
export const maxFileSize = 160000;
export const maxTotalSize = 400000;
export const maxTaskLength = 6000;
export const maxTests = 20;
export const maxTestLength = 4096;
const maxFiles = 16;
const allowedName = /^[\p{L}\p{N}_][\p{L}\p{N}_. -]{0,74}\.(?:py|txt|csv|json)$/iu;

export function cleanProjectName(value) {
  return String(value).trim().replace(/(?:\.python\.json|\.py)$/i,'').replace(/[\\/\x00-\x1f]/g,' ').trim().slice(0,125)||'Моя програма';
}

export const savingsExample = {
  title:'Скарбничка',
  task:'Першого дня Оля відкладає 5 грн, а кожного наступного — на 5 грн більше. Скільки вона збере за n днів?',
  code:`n = int(input("Днів? "))
total = 0

# Щодня на 5 грн більше
for day in range(1, n + 1):
    total += day * 5
    print(day, "→", total)

print("Разом", total, "грн")`,
  input:'4',
  tests:[
    {input:'1',expected:'1 → 5\nРазом 5 грн'},
    {input:'4',expected:'1 → 5\n2 → 15\n3 → 30\n4 → 50\nРазом 50 грн'},
    {input:'7',expected:'1 → 5\n2 → 15\n3 → 30\n4 → 50\n5 → 75\n6 → 105\n7 → 140\nРазом 140 грн'}
  ]
};

export function testCase(data) {
  if(typeof data?.input!=='string'||typeof data?.expected!=='string')throw new Error('Перевір вхідні дані й очікуваний вивід тесту.');
  const input=data.input.replace(/\r\n?/g,'\n'),expected=data.expected.replace(/\r\n?/g,'\n');
  if(input.length>maxTestLength||expected.length>maxTestLength)throw new Error('У кожному полі тесту може бути до '+maxTestLength+' символів.');
  if(input.split('\n').length>400)throw new Error('В одному тесті може бути до 400 рядків введення.');
  return {input,expected};
}

// Optional in version 1, so older projects and examples still load.
function assignment({task='',tests=[]}={}) {
  if(typeof task!=='string'||task.length>maxTaskLength)throw new Error('Умова має бути текстом до '+maxTaskLength+' символів.');
  if(!Array.isArray(tests)||tests.length>maxTests)throw new Error('У проєкті може бути до '+maxTests+' тестів.');
  return {task,tests:tests.map(testCase)};
}

export function blankProject(example) {
  return {
    entry:'main.py',files:[{name:'main.py',text:example?.code??'print("Привіт, світе!")\n'}],
    input:example?.input??'',...assignment(example??{})
  };
}

export function checkFilename(name,project,previous) {
  const value=String(name).trim();
  if(!allowedName.test(value))throw new Error('Вкажи назву файла з розширенням .py, .txt, .csv або .json.');
  if(project.files.some(file=>file.name!==previous&&file.name.toLowerCase()===value.toLowerCase())){
    throw new Error('Файл із такою назвою вже існує.');
  }
  return value;
}

export function addProjectFile(project,name,text='') {
  const value=checkFilename(name,project);
  if(project.files.length>=maxFiles)throw new Error('У проєкті може бути до '+maxFiles+' файлів.');
  if(text.length>maxFileSize||project.files.reduce((size,file)=>size+file.text.length,0)+text.length>maxTotalSize){
    throw new Error('Зменш обсяг файлів проєкту.');
  }
  project.files.push({name:value,text});
  return value;
}

function validate(raw) {
  if(raw?.format!=='informatyka-python'||raw.version!==1||!Array.isArray(raw.files)){
    throw new Error('Непідтримуваний проєкт Python.');
  }
  const project={entry:raw.entry,files:[],input:typeof raw.input==='string'?raw.input.slice(0,20000):'',...assignment(raw)};
  for(const file of raw.files){
    if(typeof file?.name!=='string'||typeof file?.text!=='string')throw new Error('Пошкоджений файл проєкту.');
    addProjectFile(project,file.name,file.text);
  }
  if(typeof project.entry!=='string'||!/\.py$/i.test(project.entry)||!project.files.some(file=>file.name===project.entry)){
    throw new Error('У проєкті має бути головний файл Python.');
  }
  return project;
}

export async function readProject(blob,name) {
  if(blob.size>2000000)throw new Error('Файл проєкту має бути меншим за 2 МБ.');
  const text=(await blob.text()).replace(/^\uFEFF/,'').replace(/\r\n?/g,'\n');
  if(name.toLowerCase().endsWith(projectExtension)){
    let data;
    try{data=JSON.parse(text);}catch{throw new Error('Проєкт Python пошкоджений.');}
    return validate(data);
  }
  if(!/\.py$/i.test(name)||text.length>maxFileSize)throw new Error('Вибери файл .py або проєкт .python.json.');
  const filename=allowedName.test(name)?name.replace(/\.py$/i,'.py'):'main.py';
  return {entry:filename,files:[{name:filename,text}],input:'',...assignment()};
}

export function projectBlob(project) {
  const payload={format:'informatyka-python',version:1,...project};
  validate(payload);
  return new Blob([JSON.stringify(payload)],{type:'application/json;charset=utf-8'});
}

export function scriptBlob(text) {
  return new Blob([text],{type:'text/x-python;charset=utf-8'});
}
