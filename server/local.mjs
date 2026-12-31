// Máy chủ thống kê và bàn online để chạy thử trên máy này, không cần cài gói: node server/local.mjs
// Dữ liệu chỉ nằm trong bộ nhớ, tắt là mất. Bản thật là worker.mjs.
import http from 'node:http';
import {createHash} from 'node:crypto';
import {pathToFileURL} from 'node:url';
import {handle,GAMES_PER_DAY,ROWS_PER_DAY} from './stats.mjs';
import {Room,CODE_PATTERN,REPLACED,parseMessage} from './room.mjs';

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

function frame(content,opcode=1){
  const data=Buffer.from(content),head=data.length<126?Buffer.from([0x80|opcode,data.length]):Buffer.from([0x80|opcode,126,data.length>>8,data.length&255]);
  return Buffer.concat([head,data]);
}
// Tách các khung WebSocket từ trình duyệt; tin của trò chơi luôn ngắn nên không nhận khung dài hoặc bị chia nhỏ.
function readFrames(socket,onText){
  let buffer=Buffer.alloc(0);
  socket.on('data',chunk=>{
    buffer=Buffer.concat([buffer,chunk]);
    while(buffer.length>=6){
      const opcode=buffer[0]&15;let length=buffer[1]&127,at=2;
      if(length===127)return socket.destroy();
      if(length===126){if(buffer.length<8)return;length=buffer.readUInt16BE(2);at=4}
      if(buffer.length<at+4+length)return;
      const mask=buffer.subarray(at,at+4),data=Buffer.from(buffer.subarray(at+4,at+4+length));
      for(let i=0;i<length;i++)data[i]^=mask[i&3];
      buffer=buffer.subarray(at+4+length);
      if(opcode===8)return socket.end(frame('',8));
      if(opcode===9)socket.write(frame(data,10));
      if(opcode===1)onText(data.toString());
    }
  });
}
const closeFrame=code=>frame(Buffer.from([code>>8,code&255]),8);
// Nối WebSocket của các bàn online vào một máy chủ http.
export function serveTables(server,store){
  const tables=new Map(),send=(socket,data)=>socket.write(frame(JSON.stringify(data)));
  function publish(code){
    const table=tables.get(code);if(!table)return;
    const {room,sockets}=table;clearTimeout(table.timer);
    if(!room.state){tables.delete(code);for(const socket of sockets.keys())socket.end(closeFrame(1000));return}
    room.tick(Date.now());for(const row of room.takeReport(Date.now()))store?.record(row);
    const present=new Set(sockets.values());for(const [socket,token] of sockets)send(socket,room.view(token,present));
    const deadline=room.deadline();if(deadline)table.timer=setTimeout(publish,Math.max(0,deadline-Date.now())+5,code);
  }
  server.on('upgrade',(request,socket)=>{
    const code=request.url.match(/^\/ban\/(\w+)$/)?.[1];
    if(!code||!CODE_PATTERN.test(code)||!localOrigin(request.headers.origin))return socket.destroy();
    const accept=createHash('sha1').update(request.headers['sec-websocket-key']+'258EAFA5-E914-47DA-95CA-C5AB0DC85B11').digest('base64');
    socket.write(`HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: ${accept}\r\n\r\n`);
    readFrames(socket,text=>{
      const m=parseMessage(text);if(!m)return;
      let table=tables.get(code);const token=table?.sockets.get(socket);
      if(m.type==='enter'){
        if(token)return;
        table??={room:new Room(),sockets:new Map()};
        const error=table.room.enter(m,Date.now());
        if(error){send(socket,{type:'error',error});socket.end(closeFrame(1000));return}
        for(const [old,owner] of table.sockets)if(owner===m.token){table.sockets.delete(old);old.end(closeFrame(REPLACED))}
        tables.set(code,table);table.room.leave(m.token);table.sockets.set(socket,m.token);send(socket,table.room.chatFor(m.token));
      }else if(token){
        const {direct,quiet}=table.room.act(token,m,Date.now());
        for(const {to,data} of direct)for(const [x,owner] of table.sockets)if(owner===to)send(x,data);
        if(quiet)return;
      }else return;
      publish(code);
    });
    socket.on('error',()=>{});
    socket.on('close',()=>{
      const table=tables.get(code),token=table?.sockets.get(socket);if(!token)return;
      table.sockets.delete(socket);if(![...table.sockets.values()].includes(token))table.room.leave(token);publish(code);
    });
  });
  return server;
}

if(import.meta.url===pathToFileURL(process.argv[1]).href){
  const PORT=8788,store=new MemoryStore(),key=process.env.STATS_KEY||'xem-thu';
  const server=http.createServer(async(request,response)=>{
    const chunks=[];let size=0;
    for await(const chunk of request){size+=chunk.length;if(size>10000){response.writeHead(413).end();return}chunks.push(chunk)}
    const body=request.method==='POST'?Buffer.concat(chunks):undefined;
    const answer=await handle(new Request(`http://127.0.0.1:${PORT}${request.url}`,{method:request.method,headers:request.headers,body}),{store,key,origins:localOrigin});
    response.writeHead(answer.status,Object.fromEntries(answer.headers));response.end(Buffer.from(await answer.arrayBuffer()));
  });
  serveTables(server,store).listen(PORT,'127.0.0.1',()=>console.log(`Máy chủ thử: http://127.0.0.1:${PORT}`));
}
