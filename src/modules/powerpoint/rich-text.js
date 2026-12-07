export const TEXT_FONTS=['Arial','Aptos','Calibri','Georgia','Times New Roman','Verdana','Courier New'];
const maxText=5000,maxRuns=1000;
const styleKeys=['bold','italic','underline','color','size','font'];
const blockTags=new Set(['DIV','P','LI','H1','H2','H3','H4','H5','H6','BLOCKQUOTE','PRE']);
const ignoredTags=new Set(['SCRIPT','STYLE','IFRAME','OBJECT','SVG','IMG','VIDEO','AUDIO']);

function fontName(value){
  const first=String(value||'').split(',')[0].trim().replace(/^['"]|['"]$/g,'');
  return TEXT_FONTS.find(font=>font.toLowerCase()===first.toLowerCase());
}

function runStyle(value){
  const style={};
  for(const key of ['bold','italic','underline'])if(typeof value[key]==='boolean')style[key]=value[key];
  if(typeof value.color==='string'&&/^#[0-9a-f]{6}$/i.test(value.color))style.color=value.color.toLowerCase();
  if(Number.isFinite(value.size))style.size=Math.max(10,Math.min(120,value.size));
  const font=fontName(value.font);
  if(font)style.font=font;
  return style;
}

function sameStyle(left,right){
  return styleKeys.every(key=>left[key]===right[key]);
}

function appendRun(runs,text,style){
  if(!text)return;
  const previous=runs[runs.length-1];
  if(previous&&sameStyle(previous,style))previous.text+=text;
  else runs.push({text,...style});
}

export function normalizedRuns(value,plainText){
  if(!Array.isArray(value)||!value.length||value.length>maxRuns)return [];
  const expected=String(plainText??'').slice(0,maxText),runs=[];
  let total=0;
  for(const run of value){
    if(!run||typeof run.text!=='string')return [];
    const text=run.text.slice(0,maxText-total);
    appendRun(runs,text,runStyle(run));
    total+=text.length;
    if(total===maxText)break;
  }
  // A plain-text edit invalidates old character formatting instead of showing stale content.
  return runs.map(run=>run.text).join('')===expected?runs:[];
}

export function runsFor(object){
  const runs=normalizedRuns(object.runs,object.text);
  return runs.length?runs:[{text:String(object.text??'').slice(0,maxText)}];
}

function paragraphsFor(object){
  const paragraphs=[[]];
  for(const run of runsFor(object)){
    const {text,...style}=run,lines=text.split('\n');
    for(let i=0;i<lines.length;i++){
      if(i)paragraphs.push([]);
      appendRun(paragraphs[paragraphs.length-1],lines[i],style);
    }
  }
  return paragraphs;
}

function appendSpan(parent,run,object){
  const span=document.createElement('span');
  span.textContent=run.text;
  if(run.bold!==undefined)span.style.fontWeight=run.bold?'700':'400';
  if(run.italic!==undefined)span.style.fontStyle=run.italic?'italic':'normal';
  span.style.textDecoration=(run.underline??object.underline)?'underline':'none';
  if(run.color)span.style.color=run.color;
  if(run.font)span.style.fontFamily=run.font;
  if(run.size)span.style.fontSize=run.size/(object.size||32)+'em';
  parent.append(span);
}

export function appendRichText(parent,object){
  const paragraphs=paragraphsFor(object),list=object.bullets==='bullet'||object.bullets==='number';
  const container=document.createElement(list?(object.bullets==='bullet'?'ul':'ol'):'div');
  if(list){
    container.className='slide-object-list';
    container.style.margin='0';container.style.paddingInlineStart='1.35em';
  }
  paragraphs.forEach((paragraph,index)=>{
    const line=list?document.createElement('li'):container;
    if(!list&&index)container.append(document.createElement('br'));
    for(const run of paragraph)appendSpan(line,run,object);
    if(list){
      if(!paragraph.length)line.append(document.createElement('br'));
      container.append(line);
    }
  });
  parent.append(container);
  return container;
}

function cssColor(value){
  const hex=String(value||'');
  if(/^#[0-9a-f]{6}$/i.test(hex))return hex.toLowerCase();
  if(/^#[0-9a-f]{3}$/i.test(hex))return '#'+hex.slice(1).split('').map(char=>char+char).join('').toLowerCase();
  const match=hex.match(/^rgba?\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)(?:\s*,\s*1(?:\.0*)?)?\s*\)$/i);
  return match?'#'+match.slice(1).map(value=>Math.min(255,Number(value)).toString(16).padStart(2,'0')).join(''):undefined;
}

function cssSize(value,parentSize){
  const match=String(value||'').trim().match(/^([\d.]+)(px|pt|em|%|cqw)$/);
  if(!match)return undefined;
  const amount=Number(match[1]);
  return amount*({px:1,pt:4/3,em:parentSize,'%':parentSize/100,cqw:9.6}[match[2]]);
}

function elementStyle(node,inherited,object){
  const style={...inherited},css=node.style;
  if(node.tagName==='B'||node.tagName==='STRONG')style.bold=true;
  if(node.tagName==='I'||node.tagName==='EM')style.italic=true;
  if(node.tagName==='U')style.underline=true;
  if(css.fontWeight)style.bold=css.fontWeight==='bold'||Number(css.fontWeight)>=600;
  if(css.fontStyle)style.italic=css.fontStyle==='italic'||css.fontStyle==='oblique';
  const decoration=css.textDecorationLine||css.textDecoration;
  if(decoration)style.underline=decoration.includes('underline');
  const color=cssColor(css.color||node.getAttribute('color'));
  if(color)style.color=color;
  const font=fontName(css.fontFamily||node.getAttribute('face'));
  if(font)style.font=font;
  const size=cssSize(css.fontSize,style.size||object.size||32);
  if(Number.isFinite(size))style.size=size;
  if(node.tagName==='FONT'&&!css.fontSize&&node.hasAttribute('size')){
    const sizes=[10,13,16,18,24,32,48],value=Number(node.getAttribute('size'));
    if(value>=1&&value<=7)style.size=sizes[value-1];
  }
  return runStyle(style);
}

export function readRichText(element,object){
  const runs=[];
  let length=0;
  function add(text,style={}){
    const value=text.replace(/\r\n?/g,'\n').replace(/\u00a0/g,' ').slice(0,maxText-length);
    appendRun(runs,value,style);length+=value.length;
  }
  function breakLine(){
    if(length&&!runs[runs.length-1].text.endsWith('\n'))add('\n');
  }
  function visit(node,inherited){
    if(length>=maxText)return;
    if(node.nodeType===3){add(node.nodeValue||'',inherited);return;}
    if(node.nodeType!==1||ignoredTags.has(node.tagName))return;
    const block=blockTags.has(node.tagName);
    if(block)breakLine();
    const contentStart=length;
    if(node.tagName==='BR'){
      if(node.parentNode.childNodes.length!==1)add('\n',inherited);
      return;
    }
    const style=elementStyle(node,inherited,object);
    for(const child of node.childNodes)visit(child,style);
    if(block&&node.nextSibling){
      if(length===contentStart)add('\n');
      else breakLine();
    }
  }
  const initialStyle=elementStyle(element,{},object);
  for(const child of element.childNodes)visit(child,initialStyle);
  const text=runs.map(run=>run.text).join('');
  for(const run of runs)for(const key of styleKeys){
    if(run[key]===object[key])delete run[key];
  }
  return {text,runs:normalizedRuns(runs,text)};
}

export function clearRunOverrides(object,keys=styleKeys){
  if(!object.runs)return;
  for(const run of object.runs)for(const key of keys)delete run[key];
  const runs=normalizedRuns(object.runs,object.text);
  if(runs.length)object.runs=runs;
  else delete object.runs;
}

export function richPptxRuns(object){
  const paragraphs=paragraphsFor(object),result=[];
  paragraphs.forEach((paragraph,index)=>{
    const fragments=paragraph.length?paragraph:[{text:''}];
    fragments.forEach((run,fragment)=>{
      const options={};
      for(const key of ['bold','italic','underline'])if(run[key]!==undefined)options[key]=run[key];
      if(run.color)options.color=run.color.slice(1);
      if(run.size)options.fontSize=run.size*.75;
      if(run.font)options.fontFace=run.font;
      if(fragment===0&&(object.bullets==='bullet'||object.bullets==='number')){
        options.bullet={indent:object.size*.6,...(object.bullets==='number'?{type:'number',numberStartAt:index+1}:{})};
      }
      if(fragment===fragments.length-1&&index<paragraphs.length-1)options.breakLine=true;
      result.push({text:run.text,options});
    });
  });
  return result;
}
