import { button,decorate } from './controls.js';
import { el } from '../office/shared.js';

const chartTypes={bar:'Стовпчаста',line:'Лінійна',pie:'Кругова'};
const palette=['#3975da','#ee9363','#41a48c','#9270ca','#e3b34a','#cf7295','#4a9da8','#7384a6'];
const defaultChart={
  type:'bar',title:'Результати дослідження',
  labels:['Група 1','Група 2','Група 3','Група 4'],values:[12,18,9,24],colors:palette.slice(0,4)
};
const formatter=new Intl.NumberFormat('uk-UA',{maximumFractionDigits:2});
const field=(label,input)=>el('label',{className:'ppt-field'},el('span',{},label),input);

function normalizeChart(input){
  if(!input||!Object.hasOwn(chartTypes,input.type))throw Error('Обери тип діаграми.');
  if(!Array.isArray(input.labels)||!Array.isArray(input.values)||input.labels.length<1||input.labels.length>8||input.values.length!==input.labels.length){
    throw Error('Додай від 1 до 8 категорій із числовими значеннями.');
  }
  const values=input.values.map(value=>{
    if(typeof value!=='number'||!Number.isFinite(value)||Math.abs(value)>1000000){
      throw Error('Введи числа від −1 000 000 до 1 000 000.');
    }
    return value;
  });
  if(input.type==='pie'&&(values.some(value=>value<0)||!values.some(value=>value>0))){
    throw Error('Для кругової діаграми потрібні невід’ємні числа й хоча б одне значення більше нуля.');
  }
  return {
    type:input.type,title:String(input.title||'').trim().slice(0,100),
    labels:input.labels.map((label,index)=>String(label||'').trim().slice(0,40)||`Категорія ${index+1}`),
    values,colors:values.map((_,index)=>/^#[a-f0-9]{6}$/i.test(input.colors?.[index])?input.colors[index]:palette[index])
  };
}

function fitText(context,value,width){
  if(context.measureText(value).width<=width)return value;
  let text=value;
  while(text.length&&context.measureText(text+'…').width>width)text=text.slice(0,-1);
  return text+'…';
}

function chartCanvas(){
  const canvas=document.createElement('canvas');
  canvas.width=1200;canvas.height=720;
  return canvas;
}

function axisRange(values){
  let min=Math.min(0,...values),max=Math.max(0,...values);
  if(min===max)max=min+1;
  const raw=(max-min)/5,power=10**Math.floor(Math.log10(raw));
  const multiplier=raw/power;
  const step=(multiplier<=1?1:multiplier<=2?2:multiplier<=5?5:10)*power;
  min=Math.floor(min/step)*step;max=Math.ceil(max/step)*step;
  return {min,max,step};
}

function legend(context,chart,{x,y,width,rowHeight=48}){
  const total=chart.values.reduce((sum,value)=>sum+value,0);
  context.textAlign='left';context.textBaseline='middle';context.font='24px Arial';
  chart.labels.forEach((label,index)=>{
    const top=y+index*rowHeight;
    context.fillStyle=chart.colors[index];context.fillRect(x,top-11,22,22);
    context.fillStyle='#293549';
    const value=chart.type==='pie'?`${formatter.format(chart.values[index]/total*100)}%`:formatter.format(chart.values[index]);
    context.fillText(fitText(context,label,width-110),x+36,top);
    context.textAlign='right';context.fillText(value,x+width,top);context.textAlign='left';
  });
}

function drawPie(context,chart){
  const centerX=330,centerY=382,radius=220;
  const total=chart.values.reduce((sum,value)=>sum+value,0);
  let start=-Math.PI/2;
  chart.values.forEach((value,index)=>{
    if(value===0)return;
    const end=start+value/total*Math.PI*2;
    context.beginPath();context.moveTo(centerX,centerY);context.arc(centerX,centerY,radius,start,end);context.closePath();
    context.fillStyle=chart.colors[index];context.fill();
    context.strokeStyle='#ffffff';context.lineWidth=4;context.stroke();
    if(value/total>=.06){
      const middle=(start+end)/2;
      context.fillStyle='#ffffff';context.font='bold 25px Arial';context.textAlign='center';context.textBaseline='middle';
      context.fillText(`${formatter.format(value/total*100)}%`,centerX+Math.cos(middle)*radius*.66,centerY+Math.sin(middle)*radius*.66);
    }
    start=end;
  });
  legend(context,chart,{x:640,y:382-(chart.labels.length-1)*24,width:460});
}

function drawAxes(context,chart){
  const left=115,right=1130,top=145,bottom=590;
  const range=axisRange(chart.values),height=bottom-top,width=right-left;
  const y=value=>bottom-(value-range.min)/(range.max-range.min)*height;
  const count=Math.round((range.max-range.min)/range.step);
  context.lineWidth=1;context.font='22px Arial';context.textBaseline='middle';context.textAlign='right';
  for(let index=0;index<=count;index++){
    const value=range.min+range.step*index,line=y(value);
    context.strokeStyle='#e4e9f0';context.beginPath();context.moveTo(left,line);context.lineTo(right,line);context.stroke();
    context.fillStyle='#607087';context.fillText(fitText(context,formatter.format(Math.abs(value)<range.step/100?0:value),92),left-16,line);
  }
  context.strokeStyle='#8795a9';context.lineWidth=2;context.beginPath();context.moveTo(left,y(0));context.lineTo(right,y(0));context.stroke();
  const slot=width/chart.values.length;
  const x=index=>left+slot*(index+.5);
  context.font='22px Arial';context.textAlign='center';context.textBaseline='top';
  chart.labels.forEach((label,index)=>{
    context.fillStyle='#3c495d';context.fillText(fitText(context,label,slot-12),x(index),bottom+20);
  });
  if(chart.type==='line'){
    context.strokeStyle=chart.colors[0];context.lineWidth=5;context.lineJoin='round';
    context.beginPath();
    chart.values.forEach((value,index)=>{
      if(index===0)context.moveTo(x(index),y(value));else context.lineTo(x(index),y(value));
    });
    context.stroke();
  }
  chart.values.forEach((value,index)=>{
    const center=x(index),position=y(value);
    context.fillStyle=chart.colors[index];
    if(chart.type==='bar'){
      const barWidth=Math.min(100,slot*.65),zero=y(0),barHeight=Math.abs(position-zero);
      context.fillRect(center-barWidth/2,Math.min(position,zero),barWidth,Math.max(barHeight,2));
    }else{
      context.beginPath();context.arc(center,position,8,0,Math.PI*2);context.fill();
      context.strokeStyle='#ffffff';context.lineWidth=3;context.stroke();
    }
    context.font='bold 22px Arial';context.textAlign='center';
    const below=value<0&&position<bottom-35;
    context.textBaseline=below?'top':'bottom';context.fillStyle='#293549';
    context.fillText(fitText(context,formatter.format(value),slot-8),center,position+(below?10:-10));
  });
}

function drawChart(canvas,chart){
  const context=canvas.getContext('2d');
  if(!context)throw Error('Браузер не підтримує малювання діаграм.');
  context.clearRect(0,0,canvas.width,canvas.height);
  context.fillStyle='#ffffff';context.fillRect(0,0,canvas.width,canvas.height);
  context.fillStyle='#172033';context.font='bold 36px Arial';context.textAlign='left';context.textBaseline='top';
  context.fillText(fitText(context,chart.title,1060),70,45);
  if(chart.type==='pie')drawPie(context,chart);else drawAxes(context,chart);
}

export async function chartData(config){
  const chart=normalizeChart(config),canvas=chartCanvas();
  drawChart(canvas,chart);
  const src=canvas.toDataURL('image/png');
  if(!src.startsWith('data:image/png;base64,'))throw Error('Не вдалося створити зображення діаграми.');
  return {src,chart,alt:`${chartTypes[chart.type]} діаграма${chart.title?' «'+chart.title+'»':''}. `+
    chart.labels.map((label,index)=>`${label} — ${formatter.format(chart.values[index])}`).join('; ')};
}

export function editChart({host,initial=null,onSubmit,notify}){
  let chart;
  try{chart=normalizeChart(initial||defaultChart);}catch{chart=normalizeChart(defaultChart);}
  let rows=chart.labels.map((label,index)=>({label,value:String(chart.values[index]),color:chart.colors[index]}));
  let busy=false,closed=false;
  const title=el('input',{type:'text',maxlength:100,value:chart.title,'aria-label':'Назва діаграми'});
  const type=el('select',{'aria-label':'Тип діаграми'},...Object.entries(chartTypes).map(([value,label])=>
    el('option',{value,selected:chart.type===value},label)));
  const preview=chartCanvas();
  preview.setAttribute('role','img');preview.setAttribute('aria-label','Попередній перегляд діаграми');
  Object.assign(preview.style,{display:'block',width:'100%',height:'auto',borderRadius:'8px',background:'#fff'});
  const error=el('p',{className:'ppt-error',role:'alert',hidden:true});
  const data=el('div',{className:'ppt-chart-data'});
  Object.assign(data.style,{display:'grid',gap:'8px',marginTop:'12px'});
  const add=button('+ Категорія',()=>{
    if(rows.length>=8)return;
    rows.push({label:`Категорія ${rows.length+1}`,value:'0',color:palette[rows.length]});
    renderRows();updatePreview();
  });
  const submit=decorate(el('button',{type:'submit',className:'ppt-primary'},initial?'Застосувати':'Додати діаграму'));

  function config(){
    return {type:type.value,title:title.value,labels:rows.map(row=>row.label),colors:rows.map(row=>row.color),values:rows.map(row=>{
      if(!row.value.trim())throw Error('Введи значення для кожної категорії.');
      const value=Number(row.value.replace(',','.'));
      if(!Number.isFinite(value))throw Error('Значення категорій мають бути числами.');
      return value;
    })};
  }
  function updatePreview(){
    try{
      const next=normalizeChart(config());drawChart(preview,next);
      preview.setAttribute('aria-label',`${chartTypes[next.type]} діаграма ${next.title}`);
      preview.style.opacity='1';error.hidden=true;
    }catch(problem){
      error.textContent=problem.message;error.hidden=false;preview.style.opacity='.4';
    }
  }
  function renderRows(){
    data.replaceChildren(...rows.map((row,index)=>{
      const label=el('input',{type:'text',maxlength:40,value:row.label,'aria-label':`Назва категорії ${index+1}`,
        onInput:event=>{row.label=event.target.value;updatePreview();}});
      const value=el('input',{type:'text',inputmode:'decimal',maxlength:20,value:row.value,'aria-label':`Значення категорії ${index+1}`,
        onInput:event=>{row.value=event.target.value;updatePreview();}});
      const color=el('input',{type:'color',value:row.color,'aria-label':`Колір категорії ${index+1}`,
        onInput:event=>{row.color=event.target.value;updatePreview();}});
      const remove=button('✕',()=>{rows.splice(index,1);renderRows();updatePreview();},
        {'aria-label':`Видалити категорію ${index+1}`,disabled:rows.length===1});
      for(const control of [label,value,color,remove])Object.assign(control.style,{width:'100%',minWidth:'0',minHeight:'44px',fontSize:'16px'});
      const rowNode=el('div',{},label,value,color,remove);
      Object.assign(rowNode.style,{display:'grid',gridTemplateColumns:'minmax(0,1fr) minmax(64px,.6fr) 44px 44px',gap:'5px'});
      return rowNode;
    }));
    add.disabled=rows.length>=8;
  }
  const form=el('form',{novalidate:true,onSubmit:async event=>{
    event.preventDefault();if(busy)return;
    busy=true;submit.disabled=true;submit.textContent='Створюємо…';
    try{
      const result=await chartData(config());
      if(closed||!host.isConnected)return;
      if(await onSubmit(result)!==false)dialog.close();
    }catch(problem){
      if(!closed){error.textContent=problem.message||'Не вдалося додати діаграму.';error.hidden=false;}
    }finally{
      busy=false;submit.disabled=false;decorate(submit,initial?'Застосувати':'Додати діаграму');
    }
  }},el('div',{className:'ppt-dialog-content'},
    el('div',{className:'ppt-field-grid'},field('Тип',type),field('Назва',title)),preview,data,add,error),
    el('div',{className:'ppt-dialog-actions'},button('Скасувати',()=>dialog.close()),submit));
  const dialog=el('dialog',{className:'office-dialog ppt-dialog ppt-chart-dialog','aria-label':initial?'Редагувати діаграму':'Додати діаграму'},
    el('header',{className:'ppt-dialog-heading'},el('h2',{},initial?'Редагувати діаграму':'Додати діаграму'),
      button('✕',()=>dialog.close(),{'aria-label':'Закрити діаграму'})),form);
  dialog.style.width='min(680px,95vw)';
  dialog.addEventListener('close',()=>{closed=true;dialog.remove();},{once:true});
  type.addEventListener('change',updatePreview);title.addEventListener('input',updatePreview);
  renderRows();updatePreview();host.append(dialog);
  try{dialog.showModal();}catch(problem){dialog.remove();notify?.(problem.message);throw problem;}
  return dialog;
}
