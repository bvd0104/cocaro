// Máy chủ thống kê để chạy thử trên máy này, không cần cài gói: node server/local.mjs
// Dữ liệu chỉ nằm trong bộ nhớ, tắt là mất. Bản thật là worker.mjs.
import http from 'node:http';
import {pathToFileURL} from 'node:url';
import {handle,GAMES_PER_DAY,ROWS_PER_DAY} from './stats.mjs';

export class MemoryStore{
  games=new Map();names=new Map();
  record(row){
    const old=this.games.get(row.game);if(old&&old.visitor!==row.visitor)return false;
    if(!old){
      const today=[...this.games.values()].filter(g=>g.day===row.day);
      if(today.length>=ROWS_PER_DAY||today.filter(g=>g.visitor===row.visitor).length>=GAMES_PER_DAY)return false;
    }
    this.games.set(row.game,{...row,day:old?.day||row.day});this.names.set(row.visitor,row.name);
    return true;
  }
  groups(since){return[...this.games.values()].filter(g=>g.day>=since).map(g=>({...g,name:this.names.get(g.visitor),count:1}))}
}
export const localOrigin=origin=>/^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(origin||'');

if(import.meta.url===pathToFileURL(process.argv[1]).href){
  const PORT=8788,store=new MemoryStore(),key=process.env.STATS_KEY||'xem-thu';
  http.createServer(async(request,response)=>{
    const chunks=[];let size=0;
    for await(const chunk of request){size+=chunk.length;if(size>10000){response.writeHead(413).end();return}chunks.push(chunk)}
    const body=request.method==='POST'?Buffer.concat(chunks):undefined;
    const answer=await handle(new Request(`http://127.0.0.1:${PORT}${request.url}`,{method:request.method,headers:request.headers,body}),{store,key,origins:localOrigin});
    response.writeHead(answer.status,Object.fromEntries(answer.headers));response.end(Buffer.from(await answer.arrayBuffer()));
  }).listen(PORT,'127.0.0.1',()=>console.log(`Máy chủ thống kê thử: http://127.0.0.1:${PORT}`));
}
