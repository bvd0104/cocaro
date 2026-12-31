// Máy chủ thống kê chạy trên Cloudflare: mọi ván nằm trong một Durable Object có SQLite.
import {DurableObject} from 'cloudflare:workers';
import {handle,GAMES_PER_DAY,ROWS_PER_DAY} from './stats.mjs';

export default {
  fetch(request,env){
    return handle(request,{store:env.STATS.get(env.STATS.idFromName('caro')),key:env.STATS_KEY,origins:origin=>env.ALLOWED_ORIGINS.split(',').includes(origin)});
  }
};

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
