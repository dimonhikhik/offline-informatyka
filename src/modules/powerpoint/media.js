const limits={audio:4*1024*1024,video:8*1024*1024};
const types={
  audio:{mp3:'audio/mpeg',wav:'audio/wav',m4a:'audio/mp4'},
  video:{mp4:'video/mp4',webm:'video/webm'}
};
export const mediaAccept={audio:'.mp3,.wav,.m4a',video:'.mp4,.webm'};
export function mediaType(name){
  const ext=String(name).toLowerCase().split('.').at(-1);
  return Object.keys(types).find(kind=>Object.hasOwn(types[kind],ext));
}
export function validMedia(entry){
  const known=types[entry?.type];
  if(!known||!Object.hasOwn(known,entry.ext)||typeof entry.src!=='string')return false;
  const prefix='data:'+known[entry.ext]+';base64,';
  if(!entry.src.startsWith(prefix)||entry.src.length>prefix.length+Math.ceil(limits[entry.type]/3)*4)return false;
  const bytes=entry.src.slice(prefix.length);
  return bytes.length>0&&bytes.length%4===0&&/^[A-Za-z0-9+/]+={0,2}$/.test(bytes);
}
export function packagedMedia(name,bytes){
  const type=mediaType(name),ext=name.toLowerCase().split('.').at(-1);
  if(!type||!bytes?.length||bytes.length>limits[type])return null;
  let data='';
  for(let offset=0;offset<bytes.length;offset+=8192)data+=String.fromCharCode(...bytes.subarray(offset,offset+8192));
  return {type,ext,title:name.split('/').at(-1).slice(0,120),src:'data:'+types[type][ext]+';base64,'+btoa(data)};
}
export async function readMedia(file,kind){
  const ext=file.name.toLowerCase().split('.').at(-1);
  if(!types[kind]||!Object.hasOwn(types[kind],ext))throw Error('Вибери файл '+(mediaAccept[kind]||'підтримуваного формату')+'.');
  if(!file.size||file.size>limits[kind])throw Error('Максимальний розмір: '+limits[kind]/1024/1024+' МБ.');
  const base64=await new Promise((resolve,reject)=>{
    const reader=new FileReader();
    reader.onload=()=>resolve(String(reader.result).split(',',2)[1]);
    reader.onerror=()=>reject(Error('Не вдалося прочитати медіафайл.'));
    reader.readAsDataURL(file);
  });
  const result={type:kind,ext,title:file.name.slice(0,120),src:'data:'+types[kind][ext]+';base64,'+base64};
  if(!validMedia(result))throw Error('Не вдалося прочитати медіафайл.');
  return result;
}
