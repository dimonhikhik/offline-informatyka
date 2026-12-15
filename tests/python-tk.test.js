import {before, beforeEach, test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {loadPyodide} from '../src/vendor/pyodide/pyodide.mjs';

// Use the editor's bundled interpreter and actual Tk model, without a network or a display.
let py, model;
before(async()=>{
  py=await loadPyodide();
  py.registerJsModule('_school_tk',{publish:data=>{model=JSON.parse(data);}});
  py.FS.writeFile('/home/pyodide/tkinter.py',readFileSync('src/modules/python/tkinter.py','utf8'));
  py.runPython(`
import tkinter as tk
import json

def send(widget, kind, **kw):
    tk._dispatch(json.dumps(dict(id=widget._id, event=kind, **kw)))
`);
});
beforeEach(()=>py.runPython('tk._reset()\nlog=[]'));

test('Короткий запис <1> змінює текст, шрифт і кольори Label без mainloop',()=>{
  py.runPython(`
from tkinter import Tk, Label
root = Tk()
def label_click(event):
    label['text'] = 'Я навчаюсь у 8 класі'
    label['font'] = 'Arial 14'
    label['fg'] = 'red'
    label['bg'] = 'yellow'

label = Label(text='Це напис')
label.bind('<1>', label_click)
label.pack(pady=20)
send(label, 'pointer', button=1)
`);
  const label=model.windows[0].children[0];
  assert.deepEqual(label.events,['pointer']);
  assert.deepEqual(label.options,{text:'Я навчаюсь у 8 класі',font:'Arial 14',foreground:'red',background:'yellow'});
});

test('Синоніми bind замінюють одну прив’язку, + додає, unbind знімає вибраний обробник',()=>{
  py.runPython(`
root = tk.Tk()
label = tk.Label(root)
label.pack()
label.bind('<1>', lambda e: log.append('old'))
label.bind('<Button-1>', lambda e: log.append('new'))
token = label.bind('<ButtonPress-1>', lambda e: log.append('extra'), '+')
root.bind_all('<1>', lambda e: log.append(e.widget == label))
send(label, 'pointer', button=1)
label.unbind('<1>', token)
send(label, 'pointer', button=1)
label.unbind('<ButtonPress-1>')
root.unbind_all('<Button-1>')
send(label, 'pointer', button=1)
assert log == ['new','extra',True,'new',True], log
`);
  assert.deepEqual(model.windows[0].children[0].events,[]);
  assert.deepEqual(model.windows[0].events,[]);
});

test('Кнопки миші, подвійні кліки, перетягування й координати Canvas',()=>{
  py.runPython(`
root = tk.Tk()
c = tk.Canvas(root)
c.pack()
for sequence in ('<1>','<Double-1>','<Button-2>','<3>','<ButtonRelease-3>','<B1-Motion>'):
    c.bind(sequence, lambda e, name=sequence: log.append(name))
send(c,'pointer',button=1)
send(c,'pointer',button=1,count=2)
send(c,'pointer',button=2)
send(c,'pointer',button=3)
send(c,'pointer-release',button=3)
send(c,'motion',state=0)
send(c,'motion',state=256)
assert log == ['<1>','<Double-1>','<Button-2>','<3>','<ButtonRelease-3>','<B1-Motion>'], log
c.bind('<Motion>', lambda e: log.append((e.type,e.x,e.y,e.x_root,e.y_root)))
send(c,'motion',x=15,y=25,xRoot=150,yRoot=250)
assert log[-1] == (tk.EventType.Motion,15,25,150,250)
`);
});

test('Клавіші, фокус і події вибору отримують актуальне значення віджета',()=>{
  py.runPython(`
root = tk.Tk()
entry = tk.Entry(root)
entry.bind('<FocusIn>', lambda e: log.append('in'))
entry.bind('<FocusOut>', lambda e: log.append('out'))
entry.bind('<Key>', lambda e: log.append(e.char))
entry.bind('<Control-k>', lambda e: log.append('shortcut'))
entry.bind('<KeyPress-Return>', lambda e: log.append(e.keysym))
entry.bind('<KeyRelease>', lambda e: log.append(e.widget.get()))
root.bind('<Left>', lambda e: log.append('left'))
send(entry,'focus')
send(entry,'key',key='я')
send(entry,'input',value='моя',revision=1)
send(entry,'release',key='я')
send(entry,'key',key='k',state=4)
send(entry,'key',key='Enter')
send(entry,'key',key='ArrowLeft')
send(entry,'blur')
combo = tk.ttk.Combobox(root,values=['синій','жовтий'])
combo.bind('<<ComboboxSelected>>', lambda e: log.append(e.widget.get()))
send(combo,'change',value='синій')
assert log == ['in','я','моя','shortcut','Return','','left','out','синій'], log
`);
});

test('Натискання й відпускання відрізняються від command, break зупиняє обробку',()=>{
  py.runPython(`
root = tk.Tk()
button = tk.Button(root,command=lambda:log.append('cmd'))
button.bind('<1>', lambda e: log.append('press'))
button.bind('<ButtonRelease>', lambda e: log.append('release'))
root.bind('<Button>', lambda e: log.append('parent'))
def click():
    send(button,'pointer',button=1)
    send(button,'pointer-release',button=1)
    send(button,'invoke',button=1)
click()
button.bind('<1>',lambda e:'break')
click()
button.configure(state='disabled')
click()
assert log == ['press','parent','release','cmd','release'], log
`);
});
