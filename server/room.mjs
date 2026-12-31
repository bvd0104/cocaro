// Một bàn online: giữ ván, kiểm tra luật, chuyển tin nhắn và tín hiệu nối mic giữa hai người chơi.
// Không phụ thuộc nền tảng: worker.mjs (Cloudflare) và local.mjs (chạy thử) cùng dùng.
import '../rules.js';
import {dayOf,ONLINE_LEVEL} from './stats.mjs';
const {CELLS,boardFrom,outcome,other,sideToMove}=globalThis.caroRules();
export const CODE_PATTERN=/^[A-HJ-NP-Z2-9]{6}$/,REPLACED=4000;
const TOKEN=/^[0-9a-f]{32}$/,CHAT_KEEP=50,CHAT_LENGTH=200,CHAT_GAP_MS=600,RTC_LENGTH=20000;
const clean=(v,length)=>typeof v==='string'?[...v.normalize('NFC').replace(/[\p{Cc}\p{Cs}\u202a-\u202e\u2066-\u2069]/gu,' ').replace(/\s+/g,' ').trim()].slice(0,length).join(''):'';
const swap=x=>({1:x[2],2:x[1]});

export class Room{
  constructor(state=null){this.state=state}
  seatOf(token){const seats=this.state?.seats;return seats?.[1]===token?1:seats?.[2]===token?2:null}
  get full(){return Boolean(this.state?.seats[1]&&this.state.seats[2])}
  get running(){return this.full&&!this.state.result}

  // Trả về mã lỗi nếu không vào được, null nếu được. Người thứ ba trở đi là người xem.
  enter({token,create,name,visitor},now){
    if(!TOKEN.test(token))return'bad-request';
    if(create){
      if(this.state)return this.seatOf(token)?null:'exists';
      const {limit,side}=create;if(![0,5,10,15].includes(limit)||![0,1,2].includes(side))return'bad-request';
      const seat=side||(Math.random()<.5?1:2);
      this.state={limit,seats:{1:null,2:null,[seat]:token},names:{1:'',2:''},score:{1:0,2:0,d:0},round:0,chat:[],voice:[]};this.deal(now);
    }
    if(!this.state)return'missing';
    if(!this.seatOf(token)){const free=[1,2].find(s=>!this.state.seats[s]);if(free)this.state.seats[free]=token}
    this.rename(token,name);
    // Mã khách dùng chung với thống kê ván đấu máy; chỉ giữ ở máy chủ, không gửi cho ai trong bàn.
    const seat=this.seatOf(token);if(seat)(this.state.visitors??={1:null,2:null})[seat]=TOKEN.test(visitor)?visitor:null;
    return null;
  }
  rename(token,name){const seat=this.seatOf(token);if(seat)this.state.names[seat]=clean(name,16)}
  // Người chơi mất kết nối thì mic của họ coi như đã tắt.
  leave(token){if(this.state)this.state.voice=this.state.voice.filter(t=>t!==token)}

  deal(now){const s=this.state;Object.assign(s,{moves:[],clock:{1:s.limit*60000,2:s.limit*60000},at:now,result:null,draw:null,again:[],reported:false,round:s.round+1})}
  // Giờ chỉ chạy sau nước đầu tiên, giống khi chơi trên một máy.
  tick(now){
    const s=this.state;if(!s)return;
    if(this.running&&s.limit&&s.moves.length){
      const turn=sideToMove(s.moves);s.clock[turn]=Math.max(0,s.clock[turn]-(now-s.at));
      if(!s.clock[turn])this.finish(other(turn),'time');
    }
    s.at=now;
  }
  deadline(){const s=this.state;return this.running&&s.limit&&s.moves.length?s.at+s.clock[sideToMove(s.moves)]:null}
  finish(winner,reason){const s=this.state;Object.assign(s,{result:{winner,reason},draw:null,again:[]});s.score[winner||'d']++}

  // Kết quả ván vừa xong để ghi thống kê, mỗi người một dòng; mỗi ván chỉ trả về một lần. Chưa đánh đủ hai nước thì không tính.
  takeReport(now){
    const s=this.state;if(!s?.result||s.reported)return[];
    s.reported=true;const {visitors:v}=s,{winner}=s.result;
    if(s.moves.length<2||!v||v[1]===v[2])return[];
    return[1,2].filter(seat=>v[seat]).map(seat=>({game:[...crypto.getRandomValues(new Uint8Array(16))].map(n=>n.toString(16).padStart(2,'0')).join(''),
      visitor:v[seat],name:s.names[seat],day:dayOf(now),level:ONLINE_LEVEL,result:!winner?'d':winner===seat?'w':'l',moves:s.moves.length}));
  }

  // Nhận một thao tác của người đang ngồi bàn; không hợp lệ thì bỏ qua.
  // Trả về {direct: [{to, data}], quiet}: tin gửi riêng cho từng người, quiet là trạng thái bàn không đổi nên khỏi phát lại.
  act(token,m,now){
    const s=this.state,seat=this.seatOf(token),rival=seat&&s.seats[other(seat)],direct=[];
    if(!seat)return{direct,quiet:m.type!=='sync'};
    if(m.type==='rtc'){
      // Máy chủ chỉ chuyển, không lưu: tín hiệu để hai máy tìm thấy nhau, và tiếng nói khi hai máy không nối thẳng được.
      if(rival&&m.data&&typeof m.data==='object')direct.push({to:rival,data:{type:'rtc',data:m.data}});
      return{direct,quiet:true};
    }
    if(m.type==='chat'){
      const text=clean(m.text,CHAT_LENGTH),last=s.chat.findLast(x=>x.from===token);
      if(!text||(last&&now-last.at<CHAT_GAP_MS))return{direct,quiet:true};
      const line={from:token,text,at:now};s.chat=[...s.chat,line].slice(-CHAT_KEEP);
      // Chỉ hai người chơi đọc được, người xem thì không.
      for(const to of [token,rival])if(to)direct.push({to,data:{type:'chat',add:this.chatLine(line,to)}});
      return{direct,save:true,quiet:true};
    }
    this.tick(now);
    if(m.type==='move')this.move(seat,m.at,now);
    if(m.type==='name')this.rename(token,m.name);
    if(m.type==='voice'){this.leave(token);if(m.on===true)s.voice.push(token)}
    if(m.type==='resign'&&this.running)this.finish(other(seat),'resign');
    if(m.type==='draw'&&this.running){if(s.draw===other(seat))this.finish(0,'draw');else s.draw=seat}
    if(m.type==='again'&&s.result&&!s.again.includes(seat)){
      s.again.push(seat);
      // Cả hai cùng muốn chơi lại thì đổi bên cho công bằng.
      if(s.again.length===2){s.seats=swap(s.seats);s.names=swap(s.names);if(s.visitors)s.visitors=swap(s.visitors);s.score={...swap(s.score),d:s.score.d};this.deal(now)}
    }
    if(m.type==='cancel'&&!this.full)this.state=null;
    return{direct};
  }
  move(seat,at,now){
    const s=this.state;if(!this.running||seat!==sideToMove(s.moves)||!Number.isInteger(at)||at<0||at>=CELLS||s.moves.includes(at))return;
    s.moves.push(at);s.draw=null;s.at=now;
    const end=outcome(s.moves,boardFrom(s.moves));if(end)this.finish(end.winner,end.winner?'line':'full');
  }

  chatLine(line,viewer){return{mine:line.from===viewer,text:line.text,at:line.at}}
  chatFor(token){return{type:'chat',list:this.seatOf(token)?this.state.chat.map(x=>this.chatLine(x,token)):[]}}
  // Những gì một người được thấy; không bao giờ gửi mã riêng (token) của ai.
  view(token,present){
    const s=this.state,you=this.seatOf(token),rival=you&&s.seats[other(you)],by=f=>({1:f(1),2:f(2)});
    return{type:'state',you,limit:s.limit,round:s.round,moves:s.moves,clock:s.clock,result:s.result,draw:s.draw,again:s.again,names:s.names,score:s.score,
      // Hai máy cùng gọi nhau một lúc thì máy "polite" nhường; phải cố định dù có đổi bên.
      polite:rival?token<rival:false,
      voice:by(x=>s.voice.includes(s.seats[x])),
      players:by(x=>!s.seats[x]?'empty':present.has(s.seats[x])?'here':'away'),
      watchers:[...present].filter(t=>!this.seatOf(t)).length};
  }
}

// Đọc một tin từ trình duyệt; quá dài hoặc sai dạng thì trả về null. Chỉ tín hiệu nối mic mới được dài.
export function parseMessage(text){
  if(typeof text!=='string'||text.length>RTC_LENGTH)return null;
  let m;try{m=JSON.parse(text)}catch{return null}
  if(!m||typeof m!=='object'||typeof m.type!=='string'||(m.type!=='rtc'&&text.length>1500))return null;
  return m;
}
