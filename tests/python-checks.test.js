import test from 'node:test';
import assert from 'node:assert/strict';
import {
  blankProject,readProject,projectBlob,scriptBlob,testCase,
  maxTaskLength,maxTestLength,maxTests
} from '../src/modules/python/project.js';
import { matchesOutput } from '../src/modules/python/checks.js';

test('Старі проєкти Python та окремі скрипти відкриваються без обов’язкових тестів',async()=>{
  const original={format:'informatyka-python',version:1,entry:'a.py',input:'3\n5',
    files:[{name:'a.py',text:'print(8)'},{name:'b.txt',text:'текст'}]};
  const old=await readProject(new Blob([JSON.stringify(original)]),'робота.python.json');
  assert.deepEqual(old,{entry:original.entry,input:original.input,files:original.files,task:'',tests:[]});
  const script=await readProject(scriptBlob('print(1)\r\n'),'учень.py');
  assert.deepEqual(script,{entry:'учень.py',input:'',files:[{name:'учень.py',text:'print(1)\n'}],task:'',tests:[]});
  assert.equal(blankProject({title:'Задача',code:'print(1)'}).tests.length,0);
});

test('Умова та багаторядкові тести зберігаються у версії 1, приклади мають власні копії',async()=>{
  const sample={
    task:'Виведи числа у зворотному порядку.',
    code:'a = input()\nb = input()\nprint(b)\nprint(a)',
    tests:[{input:'1\n3',expected:'3\n1'},{input:'4\n7',expected:'7\n4'}]
  };
  const project=blankProject(sample);
  assert.equal(project.task,sample.task);
  assert.equal(project.files[0].text,sample.code);
  assert.deepEqual(project.tests,sample.tests);
  project.task='Обчисли суму\nдвох чисел.';
  project.tests[0].input='-1\n 3';
  assert.equal(blankProject(sample).tests[0].input,'1\n3');
  const blob=projectBlob(project);
  assert.equal(JSON.parse(await blob.text()).version,1);
  assert.deepEqual(await readProject(blob,'курс.python.json'),project);
});

test('Перевірка відкидає пошкоджені умови, надмірні розміри й некоректні поля тестів',async()=>{
  for(const bad of [
    {task:'x'.repeat(maxTaskLength+1)},{task:[]},{tests:'none'},{tests:[{}]},
    {tests:Array(maxTests+1).fill({input:'',expected:''})},
    {tests:[{input:'\n'.repeat(400),expected:''}]},
    {tests:[{input:'',expected:'2'.repeat(maxTestLength+1)}]},
    {tests:[{input:23,expected:''}]}
  ]){
    const project={...blankProject(),...bad};
    assert.throws(()=>projectBlob(project));
    const raw={...project,format:'informatyka-python',version:1};
    await assert.rejects(readProject(new Blob([JSON.stringify(raw)]),'дані.python.json'));
  }
  assert.deepEqual(testCase({input:'1\r\n2',expected:'<div>',ignored:true}),{input:'1\n2',expected:'<div>'});
});

test('Зіставлення враховує пробіли та порожні рядки, допускає один кінцевий перенос print()',()=>{
  assert.ok(matchesOutput('1\r\n2','1\n2\n'));
  assert.ok(matchesOutput('',''));
  assert.ok(matchesOutput('текст','текст\r\n'));
  assert.ok(!matchesOutput('3',' 3'));
  assert.ok(!matchesOutput('3 ','3'));
  assert.ok(!matchesOutput('1\n2','1\n\n2'));
  assert.ok(!matchesOutput('1\n2','1\n2\n\n'));
});
