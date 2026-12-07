const symbols={alpha:'α',beta:'β',gamma:'γ',delta:'δ',theta:'θ',lambda:'λ',mu:'μ',pi:'π',sigma:'σ',phi:'φ',omega:'ω',
  Delta:'Δ',Sigma:'Σ',times:'×',div:'÷',pm:'±',le:'≤',ge:'≥',ne:'≠',infty:'∞',sum:'∑',int:'∫',cdot:'·',approx:'≈'};

export function parseFormula(source){
  let pos=0;
  if(typeof source!=='string'||!source.trim()||source.length>200)throw Error('Уведи формулу до 200 символів.');
  function group(depth){
    if(source[pos++]!=='{')throw Error('Аргументи команди мають бути в {фігурних дужках}.');
    return row(true,depth+1);
  }
  function atom(depth){
    const char=source[pos++];
    if(char==='\\'){
      const key=source.slice(pos).match(/^[a-zA-Z]+/)?.[0];
      if(!key)throw Error('Після \\ має бути назва команди.');
      pos+=key.length;
      if(key==='frac')return {type:'fraction',a:group(depth),b:group(depth)};
      if(key==='sqrt')return {type:'root',value:group(depth)};
      if(!Object.hasOwn(symbols,key))throw Error('Невідома команда: '+key+'.');
      return {type:'text',value:symbols[key]};
    }
    if(char==='{'){pos--;return group(depth);}
    if(char==='^'||char==='_')throw Error('Спочатку введи основу степеня або індексу.');
    if(char===undefined||char==='}')throw Error('Немає символу степеня або індексу.');
    const cp=source.codePointAt(pos-1),value=String.fromCodePoint(cp);
    if(value.length>1)pos+=value.length-1;
    return {type:'text',value};
  }
  function row(closed,depth){
    if(depth>8)throw Error('Забагато вкладених команд.');
    const items=[];
    while(pos<source.length&&source[pos]!=='}'){
      let value=atom(depth);
      const script={type:'script',base:value};
      while(source[pos]==='^'||source[pos]==='_'){
        const kind=source[pos++]==='^'?'sup':'sub';
        if(script[kind])throw Error('Для однієї основи задай один степінь і один індекс.');
        script[kind]=atom(depth);
      }
      if(script.sup||script.sub)value=script;
      items.push(value);
    }
    if(closed){
      if(source[pos++]!=='}')throw Error('У формулі бракує закривальної дужки }.');
      if(!items.length)throw Error('Група у фігурних дужках не може бути порожня.');
    }
    return {type:'row',items};
  }
  const result=row(false,0);
  if(pos!==source.length)throw Error('У формулі є зайва дужка }.');
  return result;
}

function layout(ctx,node,size){
  const c=(item,factor)=>layout(ctx,item,size*factor);
  if(node.type==='text'){
    const font=size+'px Georgia,serif';ctx.font=font;
    return {w:ctx.measureText(node.value).width,a:size*.84,d:size*.22,draw(x,y){ctx.font=font;ctx.fillText(node.value,x,y);}};
  }
  if(node.type==='row'){
    const items=node.items.map(item=>c(item,1));
    return {w:items.reduce((sum,n)=>sum+n.w,0),a:Math.max(size*.84,...items.map(n=>n.a)),d:Math.max(size*.22,...items.map(n=>n.d)),
      draw(x,y){for(const n of items){n.draw(x,y);x+=n.w;}}};
  }
  if(node.type==='fraction'){
    const top=c(node.a,.76),bottom=c(node.b,.76),pad=size*.13;
    const w=Math.max(top.w,bottom.w)+2*pad,bar=-size*.24;
    const upper=bar-pad-top.d,lower=bar+pad+bottom.a;
    return {w,a:top.a-upper,d:lower+bottom.d,draw(x,y){
      top.draw(x+(w-top.w)/2,y+upper);bottom.draw(x+(w-bottom.w)/2,y+lower);
      ctx.fillRect(x,y+bar,w,Math.max(1,size*.036));
    }};
  }
  if(node.type==='root'){
    const inner=c(node.value,1),lead=size*.58,height=Math.max(size*.88,inner.a+size*.12);
    return {w:inner.w+lead+size*.09,a:height,d:inner.d,draw(x,y){
      ctx.beginPath();ctx.moveTo(x,y-size*.25);ctx.lineTo(x+size*.14,y-size*.25);
      ctx.lineTo(x+size*.27,y+size*.07);ctx.lineTo(x+lead,y-height);ctx.lineTo(x+lead+inner.w+size*.09,y-height);
      ctx.lineWidth=Math.max(1,size*.038);ctx.stroke();inner.draw(x+lead+size*.04,y);
    }};
  }
  const base=c(node.base,1),sup=node.sup?c(node.sup,.6):null,sub=node.sub?c(node.sub,.6):null;
  const upper=-base.a*.73,lower=base.d+size*.16;
  return {w:base.w+Math.max(sup?.w||0,sub?.w||0),a:Math.max(base.a,(sup?.a||0)-upper),
    d:Math.max(base.d,sub?sub.d+lower:0),draw(x,y){
      base.draw(x,y);sup?.draw(x+base.w,y+upper);sub?.draw(x+base.w,y+lower);
    }};
}

export function formulaImage(source,ink='#172033'){
  const tree=parseFormula(source),canvas=document.createElement('canvas'),ctx=canvas.getContext('2d');
  const dimensions=layout(ctx,tree,64),pad=7;
  const width=Math.ceil(dimensions.w+2*pad),height=Math.ceil(dimensions.a+dimensions.d+2*pad);
  const scale=Math.min(1,1800/Math.max(width,height));
  canvas.width=Math.ceil(width*scale);canvas.height=Math.ceil(height*scale);
  ctx.scale(scale,scale);ctx.textBaseline='alphabetic';
  ctx.fillStyle=ctx.strokeStyle=ink;
  dimensions.draw(pad,dimensions.a+pad);
  return {src:canvas.toDataURL('image/png'),ratio:width/height};
}
