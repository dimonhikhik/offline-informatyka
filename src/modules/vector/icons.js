import { symbols } from './symbols.js';
import { svg } from './svg.js';

const paths={
  spiral:'M12 12c2-3 6 0 4 3-3 5-11 1-10-5 1-8 13-9 16 0 2 8-7 15-15 10C2 17 1 12 3 7',
  select:'M5 3L19 14L12 15L9 21Z',
  lasso:'M6 17C-1 12 3 4 12 4C22 4 25 14 16 17C10 19 5 16 6 13C7 10 12 13 9 17L5 22',
  hand:'M8 12V5C8 2 11 2 11 5V11M11 10V4C11 1 14 1 14 4V11M14 10V5C14 2 17 3 17 5V12M17 10V8C17 5 20 6 20 8V15C20 19 17 22 13 22H11C8 22 7 20 5 17L2 13C1 10 4 9 6 12L8 14',
  line:'M4 20L20 4',
  polyline:'M3 19L8 6L15 18L21 4',
  'polygon-pen':'M4 18L8 4L20 9L17 21Z',
  polygon:'M12 3L22 10L18 21H6L2 10Z',
  pencil:'M4 15L15 4L20 9L9 20L3 21ZM13 6L18 11M4 15L9 20',
  bezier:'M3 18C7 18 7 6 12 6S17 18 21 18M3 18V6M21 18V6M1 6H5M19 6H23',
  calligraphy:'M5 20L7 10L16 2L22 8L14 17ZM5 20L11 14M7 10L14 17',
  text:'M4 5V3H20V5M12 3V21M8 21H16',
  nodes:'M5 17L12 6L20 15',
  'node-add':'M2 20L8 13L18 18M17 2V10M13 6H21',
  'node-delete':'M2 20L8 13L18 18M13 6H21',
  'node-corner':'M3 19L10 6L21 16',
  'node-smooth':'M2 19C5 19 7 16 10 13S17 5 22 7M7 16L17 6',
  'node-symmetric':'M3 20C3 14 7 10 12 10S21 14 21 20M3 10H21',
  'segment-line':'M4 18L20 6',
  'segment-curve':'M4 18C5 6 13 3 20 6',
  'node-split':'M2 19L8 13M16 13L22 19M12 3V8',
  'segment-split':'M2 9L9 9M15 15H22M14 3L10 21',
  'node-mark':'M6 20V3L19 6L6 11',
  'node-join':'M2 16L7 10L17 15L22 8',
  'node-merge':'M2 12H7M4 9L7 12L4 15M22 12H17M20 9L17 12L20 15',
  contour:'M4 19V5H16Q21 5 21 10Q21 16 12 19Z',
  eyedropper:'M4 17L14 7L18 11L8 21H3ZM12 5L20 13M15 6L18 3C21 0 24 3 21 6L18 9',
  multiple:'M3 5H13V15H3ZM11 9H21V21H11M15 14L17 16L21 12',
  inspector:'M3 4H21V20H3ZM15 4V20M18 8H19M18 12H19M18 16H19',
  raster:'M3 3H21V21H3ZM3 9H21M3 15H21M9 3V21M15 3V21'
};

const anchors={
  nodes:[[5,17],[12,6],[20,15]],
  'node-add':[[8,13]],'node-delete':[[8,13]],
  'node-corner':[[10,6]],'node-smooth':[[10,13]],'node-symmetric':[[12,10]],
  'segment-line':[[4,18],[20,6]],'segment-curve':[[4,18],[20,6]],
  'node-split':[[8,13],[16,13]],'segment-split':[[9,9],[15,15]],
  'node-mark':[[6,20]],'node-join':[[7,10],[17,15]],'node-merge':[[12,12]],
  contour:[[4,19],[4,5],[21,10]]
};
const dots={
  'node-smooth':[[7,16],[17,6]],'node-symmetric':[[3,10],[21,10]],
  'node-more':[[4,12],[12,12],[20,12]]
};

export function toolSymbol(key){
  const mark=svg('svg',{viewBox:'0 0 24 24',width:22,height:22,class:'vector-tool-symbol',
    fill:'none',stroke:'currentColor','stroke-width':1.8,'stroke-linecap':'round','stroke-linejoin':'round','aria-hidden':'true',focusable:'false'});
  if(Object.hasOwn(symbols,key)){mark.innerHTML=symbols[key];return mark;}
  if(key==='rect'||key==='select-area')mark.append(svg('rect',{x:3,y:4,width:18,height:16,rx:1,
    ...(key==='select-area'?{'stroke-dasharray':'3 3'}:{})}));
  else if(key==='ellipse')mark.append(svg('ellipse',{cx:12,cy:12,rx:10,ry:7}));
  else if(paths[key])mark.append(svg('path',{d:paths[key]}));
  for(const [x,y] of anchors[key]??[])mark.append(svg('rect',{x:x-2,y:y-2,width:4,height:4,fill:'currentColor',stroke:'none'}));
  for(const [cx,cy] of dots[key]??[])mark.append(svg('circle',{cx,cy,r:key==='node-more'?2:1.5,fill:'currentColor',stroke:'none'}));
  return mark;
}
