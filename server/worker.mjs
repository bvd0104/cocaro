// Máy chủ cờ caro trên Cloudflare: thống kê nằm trong một Durable Object, mỗi bàn online là một Durable Object riêng.
import {DurableObject} from 'cloudflare:workers';
import {handle,GAMES_PER_DAY,ROWS_PER_DAY} from './stats.mjs';
import {Room,CODE_PATTERN,REPLACED,parseMessage} from './room.mjs';
const KEEP_MS=24*3600e3;

export default {
  fetch(request,env){
    const origins=origin=>env.ALLOWED_ORIGINS.split(',').includes(origin),code=new URL(request.url).pathname.match(/^\/ban\/(\w+)$/)?.[1];
    if(code){
      if(!CODE_PATTERN.test(code))return new Response('Không có bàn này',{status:404});
      if(request.headers.get('Upgrade')!=='websocket')return new Response('Cần WebSocket',{status:426});
      if(!origins(request.headers.get('Origin')))return new Response('Không được phép',{status:403});
      return env.TABLES.get(env.TABLES.idFromName(code)).fetch(request);
    }
    return handle(request,{store:env.STATS.get(env.STATS.idFromName('caro')),key:env.STATS_KEY,origins});
  }
};

export class Table extends DurableObject{
  constructor(ctx,env){
    super(ctx,env);
    ctx.blockConcurrencyWhile(async()=>{this.room=new Room(await ctx.storage.get('state')??null)});
  }
  fetch(){
    if(this.ctx.getWebSockets().length>=30)return new Response('Bàn đã đông',{status:503});
    const pair=new WebSocketPair();this.ctx.acceptWebSocket(pair[1]);
    return new Response(null,{status:101,webSocket:pair[0]});
  }
  sockets(leaving){return this.ctx.getWebSockets().filter(x=>x!==leaving&&x.deserializeAttachment())}
  // Kết nối vừa đứt thì bỏ qua, sẽ có sự kiện đóng riêng.
  send(socket,data){try{socket.send(JSON.stringify(data))}catch{/* như trên */}}

  async webSocketMessage(socket,text){
    const m=parseMessage(text),now=Date.now();if(!m)return;
    const token=socket.deserializeAttachment();
    if(m.type==='enter'){
      if(token)return;
      const error=this.room.enter(m,now);
      if(error){this.send(socket,{type:'error',error});socket.close(1000);return}
      // Cùng một người mở lại bàn thì kết nối cũ nhường chỗ.
      for(const old of this.sockets())if(old.deserializeAttachment()===m.token){old.serializeAttachment(null);old.close(REPLACED)}
      this.room.leave(m.token);socket.serializeAttachment(m.token);
      this.send(socket,this.room.chatFor(m.token));
    }else if(token&&this.room.state){
      const {direct,quiet,save}=this.room.act(token,m,now);
      for(const {to,data} of direct)for(const x of this.sockets())if(x.deserializeAttachment()===to)this.send(x,data);
      if(save)await this.ctx.storage.put('state',this.room.state);
      if(quiet)return;
    }else return;
    await this.publish(now);
  }
  async webSocketClose(socket){await this.gone(socket)}
  async webSocketError(socket){await this.gone(socket)}
  async gone(socket){
    const token=socket.deserializeAttachment();if(!token)return;
    if(!this.sockets(socket).some(x=>x.deserializeAttachment()===token))this.room.leave(token);
    await this.publish(Date.now(),socket);
  }
  async alarm(){
    const now=Date.now(),{state}=this.room;if(!state)return;
    if(now-state.at>=KEEP_MS){this.room.state=null;await this.publish(now);return}
    this.room.tick(now);await this.publish(now);
  }
  async publish(now,leaving){
    const sockets=this.sockets(leaving),{state}=this.room;
    if(!state){for(const socket of sockets)socket.close(1000);await this.ctx.storage.deleteAlarm();await this.ctx.storage.deleteAll();return}
    if(!leaving)this.room.tick(now);
    const report=this.room.takeReport(now);
    await this.ctx.storage.put('state',state);
    await this.ctx.storage.setAlarm(Math.min(this.room.deadline()??Infinity,state.at+KEEP_MS));
    const present=new Set(sockets.map(x=>x.deserializeAttachment()));
    for(const socket of sockets)this.send(socket,this.room.view(socket.deserializeAttachment(),present));
    // Ghi sau khi đã báo cho người chơi; thống kê trục trặc thì ván cờ vẫn bình thường.
    const stats=report.length&&this.env.STATS.get(this.env.STATS.idFromName('caro'));
    for(const row of report)try{await stats.record(row)}catch(error){console.error('Không ghi được ván online',error)}
  }
}

export class Stats extends DurableObject{
  constructor(ctx,env){
    super(ctx,env);this.sql=ctx.storage.sql;
    this.sql.exec(`CREATE TABLE IF NOT EXISTS games(game TEXT PRIMARY KEY,visitor TEXT NOT NULL,day TEXT NOT NULL,level INTEGER NOT NULL,result TEXT,moves INTEGER NOT NULL);
      CREATE INDEX IF NOT EXISTS games_day ON games(day,visitor);
      CREATE TABLE IF NOT EXISTS players(visitor TEXT PRIMARY KEY,name TEXT NOT NULL);`);
  }
  record({game,visitor,name,day,level,result,moves}){
    const old=this.sql.exec('SELECT visitor FROM games WHERE game=?',game).toArray()[0];
    if(old&&old.visitor!==visitor)return false;
    if(!old){
      const {total,mine}=this.sql.exec('SELECT COUNT(*) AS total,COALESCE(SUM(visitor=?),0) AS mine FROM games WHERE day=?',visitor,day).one();
      if(mine>=GAMES_PER_DAY||total>=ROWS_PER_DAY)return false;
    }
    // Đi lại sau khi xong ván thì kết quả mới thay kết quả cũ; ngày giữ theo lúc bắt đầu.
    this.sql.exec('INSERT INTO games VALUES(?,?,?,?,?,?) ON CONFLICT(game) DO UPDATE SET level=excluded.level,result=excluded.result,moves=excluded.moves',game,visitor,day,level,result,moves);
    this.sql.exec('INSERT INTO players VALUES(?,?) ON CONFLICT(visitor) DO UPDATE SET name=excluded.name',visitor,name);
    return true;
  }
  groups(since){
    return this.sql.exec('SELECT day,visitor,name,level,result,COUNT(*) AS count FROM games JOIN players USING(visitor) WHERE day>=? GROUP BY day,visitor,level,result',since).toArray();
  }
}
