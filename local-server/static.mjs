import { readFile } from 'node:fs/promises';
import { gzip } from 'node:zlib';
import { promisify } from 'node:util';

const compress=promisify(gzip);
const compressed=new Map();

export function acceptsGzip(header=''){
  return header.split(',').some(entry=>{
    const [name,quality]=entry.trim().split(/\s*;\s*/);
    return name.toLowerCase()==='gzip'&&(!quality||Number(quality.replace(/^q\s*=\s*/i,''))>0);
  });
}

// Keep one in-flight compression per asset when a classroom opens the editor at once.
function zipped(path,tag){
  const cached=compressed.get(path);
  if(cached?.tag===tag)return cached.data;
  const data=readFile(path).then(bytes=>compress(bytes)).catch(error=>{
    if(compressed.get(path)?.data===data)compressed.delete(path);
    throw error;
  });
  if(compressed.size>=128)compressed.delete(compressed.keys().next().value);
  compressed.set(path,{tag,data});
  return data;
}

export async function serveStatic(req,res,path,info,type,pyodide){
  const tag='W/"'+info.size+'-'+info.mtimeMs+'-'+info.ctimeMs+'"';
  // The interpreter's large WebAssembly and JS files benefit from gzip. The
  // standard library and optional wheels are already ZIP archives.
  const compressible=info.size>=512&&info.size<=(pyodide?10:1)*1024*1024
    &&/^(text\/|image\/svg|application\/(json|wasm))/.test(type);
  const headers={
    'Content-Type':type,'Cache-Control':pyodide?'public, max-age=31536000, immutable':'no-cache',
    'X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer',ETag:tag,
    ...(pyodide?{'Access-Control-Allow-Origin':'*'}:{}),...(compressible?{Vary:'Accept-Encoding'}:{})
  };
  if(req.headers['if-none-match']?.split(/\s*,\s*/).some(item=>item===tag||item==='*')){
    res.writeHead(304,headers);res.end();return;
  }
  const gzip=compressible&&acceptsGzip(req.headers['accept-encoding']);
  const bytes=gzip?await zipped(path,tag):await readFile(path);
  if(gzip)headers['Content-Encoding']='gzip';
  res.writeHead(200,{...headers,'Content-Length':bytes.length});
  res.end(req.method==='HEAD'?undefined:bytes);
}
