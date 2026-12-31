// Ghi ván và tính thống kê, không phụ thuộc nền tảng: worker.mjs (Cloudflare) và local.mjs (chạy thử trên máy) cùng dùng.
import '../rules.js';
const {CELLS,outcome,sideToMove,other}=globalThis.caroRules();
const ID=/^[0-9a-f]{32}$/,DAY_MS=864e5,QUEUE_AGE=7*DAY_MS;
// Mức 1–3 là đấu với máy, trang chơi gửi lên; mức 4 là ván online, chỉ máy chủ của bàn mới ghi được.
export const ONLINE_LEVEL=4;
export const MAX_BODY=4000,GAMES_PER_DAY=300,ROWS_PER_DAY=20000;
// Ngày tính theo giờ Việt Nam, dạng 2026-12-31.
export const dayOf=time=>new Date(time+7*3600e3).toISOString().slice(0,10);
// Tên chỉ là chữ thuần: bỏ ký tự điều khiển, gộp khoảng trắng, tối đa 16 ký tự.
const cleanName=v=>typeof v==='string'?[...v.normalize('NFC').replace(/[\p{C}<>]/gu,'').replace(/\s+/g,' ').trim()].slice(0,16).join(''):'';

// Đọc một tin từ trang chơi thành một dòng để ghi; sai dạng thì trả về null.
// Kết quả không lấy theo lời trang chơi mà tính lại từ các nước đi.
export function parseEvent(text,now){
  if(typeof text!=='string'||text.length>MAX_BODY)return null;
  let m;try{m=JSON.parse(text)}catch{return null}
  if(!m||typeof m!=='object'||!ID.test(m.game)||!ID.test(m.visitor)||![1,2,3].includes(m.level))return null;
  // Ván chơi lúc mất mạng được gửi muộn, nên nhận giờ của máy người chơi nếu hợp lý.
  const at=Number.isFinite(m.at)&&m.at<=now&&m.at>now-QUEUE_AGE?m.at:now;
  const row={game:m.game,visitor:m.visitor,name:cleanName(m.name),level:m.level,day:dayOf(at),result:null,moves:0};
  if(m.type==='start')return row;
  if(m.type!=='end'||![1,2].includes(m.side)||!Array.isArray(m.moves)||m.moves.length<1||m.moves.length>CELLS)return null;
  if(new Set(m.moves).size!==m.moves.length||!m.moves.every(i=>Number.isInteger(i)&&i>=0&&i<CELLS))return null;
  const end=outcome(m.moves);
  // Hết giờ thì bên đang tới lượt thua.
  const winner=end?end.winner:m.timedOut===true?other(sideToMove(m.moves)):null;
  if(winner===null)return null;
  return{...row,moves:m.moves.length,result:!winner?'d':winner===m.side?'w':'l'};
}

// groups: các dòng đã gộp {day, visitor, name, level, result, count}. Trả về bảng theo ngày và bảng theo người.
export function summarize(groups){
  const days=new Map(),people=new Map();
  const add=(map,id,g,extra)=>{
    if(!map.has(id))map.set(id,{...extra,w:0,l:0,d:0,open:0,levels:{1:[0,0],2:[0,0],3:[0,0],4:[0,0]}});
    const x=map.get(id);x[g.result||'open']+=g.count;
    if(g.result){x.levels[g.level][1]+=g.count;if(g.result==='w')x.levels[g.level][0]+=g.count}
    return x;
  };
  // Tỉ lệ thắng chỉ tính ván đã xong; hòa vẫn là một ván.
  const close=x=>{const done=x.w+x.l+x.d;return{...x,done,rate:done?Math.round(x.w/done*100):null}};
  for(const g of groups){
    // Không gửi mã đầy đủ ra ngoài, vì có mã là ghi ván thay người khác được.
    const who={id:g.visitor.slice(0,6),name:g.name};
    const day=add(days,g.day,g,{day:g.day,people:new Map()});
    add(day.people,g.visitor,g,who);
    const person=add(people,g.visitor,g,{...who,days:new Set()});person.days.add(g.day);
  }
  const order=(a,b)=>b.done-a.done||b.open-a.open;
  return{
    days:[...days.values()].map(d=>({...close(d),people:[...d.people.values()].map(close).sort(order)})).sort((a,b)=>b.day.localeCompare(a.day)),
    people:[...people.values()].map(p=>close({...p,days:p.days.size})).sort(order)
  };
}
// Bảng xếp hạng cho mọi người xem: chỉ tên và số ván đã xong, không có ngày chơi hay ván bỏ dở.
// Xếp theo số ván thắng, bằng nhau thì tới tỉ lệ thắng.
const RANKING_SIZE=50;
export function ranking(groups){
  return summarize(groups).people.filter(p=>p.done).sort((a,b)=>b.w-a.w||b.rate-a.rate||b.done-a.done).slice(0,RANKING_SIZE)
    .map(({id,name,w,l,d,rate,levels})=>({id,name,w,l,d,rate,levels}));
}
export const sinceDay=(range,now)=>dayOf(now-(Math.min(365,Math.max(1,Number(range)||30))-1)*DAY_MS);

// So mã theo dấu băm nên thời gian so không tiết lộ mã đúng tới đâu.
export async function keyMatches(given,expected){
  if(!expected||typeof given!=='string')return false;
  const hash=async v=>new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(v)));
  const [a,b]=await Promise.all([hash(given),hash(expected)]);
  return a.reduce((diff,x,i)=>diff|x^b[i],0)===0;
}

// Xử lý một yêu cầu. store có record(row) trả về false khi quá giới hạn, và groups(since).
export async function handle(request,{store,key,origins}){
  const origin=request.headers.get('Origin'),{pathname,searchParams}=new URL(request.url);
  const headers={'Vary':'Origin','Cache-Control':'no-store',...(origins(origin)?{'Access-Control-Allow-Origin':origin}:{})};
  const reply=(status,data)=>new Response(data===undefined?null:JSON.stringify(data),{status,headers:{...headers,'Content-Type':'application/json; charset=utf-8'}});
  if(!origins(origin))return reply(403,{error:'origin'});
  if(request.method==='OPTIONS')return new Response(null,{status:204,headers:{...headers,'Access-Control-Allow-Headers':'Authorization','Access-Control-Allow-Methods':'GET, POST','Access-Control-Max-Age':'86400'}});
  if(request.method==='POST'&&pathname==='/ghi'){
    if(Number(request.headers.get('Content-Length'))>MAX_BODY)return reply(413,{error:'size'});
    const row=parseEvent(await request.text(),Date.now());if(!row)return reply(400,{error:'bad-request'});
    return await store.record(row)?reply(200,{ok:true}):reply(403,{error:'limit'});
  }
  if(request.method==='GET'&&pathname==='/xep-hang')return reply(200,{people:ranking(await store.groups(sinceDay(searchParams.get('ngay'),Date.now())))});
  if(request.method==='GET'&&pathname==='/thong-ke'){
    // Mã có thể có dấu nên trang gửi ở dạng mã hóa phần trăm.
    let given;try{given=decodeURIComponent(request.headers.get('Authorization')?.replace(/^Bearer /,'')||'')}catch{/* Sai dạng thì coi như sai mã. */}
    if(!await keyMatches(given,key))return reply(401,{error:'key'});
    return reply(200,{today:dayOf(Date.now()),...summarize(await store.groups(sinceDay(searchParams.get('ngay'),Date.now())))});
  }
  return reply(404,{error:'missing'});
}
