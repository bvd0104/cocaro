// Mở trang trên máy này để thử, kèm máy chủ thống kê thử: node tools/serve.mjs
import http from 'node:http';
import {readFile} from 'node:fs/promises';
import {spawn} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import path from 'node:path';
const root=fileURLToPath(new URL('..',import.meta.url)),PORT=5520;
const types={'.html':'text/html','.js':'text/javascript','.css':'text/css','.svg':'image/svg+xml'};
spawn(process.execPath,[path.join(root,'server/local.mjs')],{stdio:'inherit'});
http.createServer(async(request,response)=>{
  const name=decodeURIComponent(new URL(request.url,'http://x').pathname).slice(1)||'index.html',type=types[path.extname(name)];
  // Chỉ phục vụ các file nằm ngay ở thư mục gốc.
  try{if(!type||/[\\/]/.test(name))throw Error();const data=await readFile(path.join(root,name));response.writeHead(200,{'Content-Type':`${type}; charset=utf-8`,'Cache-Control':'no-store'}).end(data)}
  catch{response.writeHead(404).end()}
}).listen(PORT,'127.0.0.1',()=>console.log(`Trang chơi: http://localhost:${PORT}`));
