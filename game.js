// Giao diện và diễn biến ván cờ. Luật nằm ở rules.js, máy chơi ở ai.js, âm thanh ở sound.js, gửi thống kê ở report.js.
const rules=caroRules(),{SIZE,CELLS,other,sideToMove,boardFrom,outcome,notation}=rules;
const $=s=>document.querySelector(s);
const LEVELS={1:'Dễ',2:'Vừa',3:'Khó'},ONLINE_LEVEL=4,CLOCKS=[0,5,10,15],sideName=s=>s===1?'Quân X':'Quân O';
const MARKS={
  1:'<svg class="mark x" viewBox="0 0 100 100" aria-hidden="true"><path pathLength="100" d="M22 20C40 41 60 62 80 82"/><path pathLength="100" d="M80 19C61 40 41 60 20 81"/></svg>',
  2:'<svg class="mark o" viewBox="0 0 100 100" aria-hidden="true"><path pathLength="100" d="M53 17C31 15 16 32 17 52C18 71 33 84 52 83C71 82 84 68 83 48C82 29 69 16 47 18"/></svg>'
};

// Dữ liệu lưu trong trình duyệt; bị chặn hoặc hết chỗ thì vẫn chơi được, chỉ là không lưu.
const SAVE_KEY='co-caro-van',GAMES_KEY='co-caro-thanh-tich',OPTIONS_KEY='co-caro-tuy-chon',MAX_GAMES=1000;
function readStore(key){try{return JSON.parse(localStorage.getItem(key))}catch{return null}}
function writeStore(key,value){try{localStorage.setItem(key,JSON.stringify(value))}catch{/* Không lưu được thì bỏ qua. */}}
const newId=()=>[...crypto.getRandomValues(new Uint8Array(16))].map(n=>n.toString(16).padStart(2,'0')).join('');

// ---- Trạng thái ván ----
// human là bên của người chơi; khi hai người chung máy (duo) thì là bên ngồi phía dưới màn hình.
let moves=[],board=boardFrom([]),human=1,duo=false,level=2,result=null,timedOut=false;
// clocks[i] là giờ còn lại của hai bên ngay trước nước thứ i, để đi lại thì trả lại giờ.
let clockLimit=0,clock={1:0,2:0},clocks=[],clockAt=0,clockTimer=0;
let gameId=newId(),recorded=0,thinking=false,hint=-1,pending=-1,cursor=(CELLS-1)/2,turnId=0;
let twoTaps=matchMedia('(pointer: coarse)').matches;
// online: bàn đang chơi qua mạng (xem online.js), null là chơi trên máy này.
let online=null;
const turn=()=>sideToMove(moves),ended=()=>result!==null,playerTurn=()=>online?onlineTurn():duo||turn()===human;

// ---- Máy chơi chạy ở luồng riêng để trang không bị khựng ----
// Tạo từ chính mã nguồn hai hàm, nhờ vậy mở thẳng index.html từ ổ đĩa vẫn chạy được.
let worker=null,localAi=null,waiting=null;
function startWorker(){
  const code=`const ai=(${caroAi})((${caroRules})());onmessage=({data})=>postMessage({id:data.id,move:ai.chooseMove(data.moves,data.level,data.options)});`;
  const url=URL.createObjectURL(new Blob([code],{type:'text/javascript'}));
  const made=new Worker(url);
  made.onmessage=({data})=>{if(waiting?.id===data.id){const {done}=waiting;waiting=null;done(data.move)}};
  // Luồng riêng hỏng thì tính ngay trên trang.
  made.onerror=()=>{made.terminate();worker=null;localAi??=caroAi(rules);if(waiting){const {done,request}=waiting;waiting=null;done(think(request))}};
  return made;
}
const think=({moves,level,options})=>localAi.chooseMove(moves,level,options);
function askAi(level,options={}){
  const request={id:++turnId,moves:moves.slice(),level,options};
  return new Promise(done=>{
    if(!worker&&!localAi){try{worker=startWorker()}catch{localAi=caroAi(rules)}}
    if(!worker){setTimeout(()=>{if(turnId===request.id)done(think(request))},30);return}
    waiting={id:request.id,done,request};worker.postMessage(request);
  });
}
// Bỏ nước đang tính dở; phải tắt hẳn luồng vì nó không nghe tin nhắn khi đang tính.
function cancelAi(){
  turnId++;thinking=false;
  if(waiting){waiting=null;worker?.terminate();worker=null}
}

// ---- Bàn cờ ----
const boardEl=$('#board'),cells=[];
function buildBoard(){
  const step=100/SIZE;let grid='';
  for(let i=0;i<=SIZE;i++)grid+=`M0 ${i*10}H${SIZE*10}M${i*10} 0V${SIZE*10}`;
  boardEl.innerHTML=`<svg class="grid" viewBox="0 0 ${SIZE*10} ${SIZE*10}" aria-hidden="true"><path d="${grid}"/></svg>`;
  for(let i=0;i<CELLS;i++){
    const el=document.createElement('button');el.type='button';el.className='cell';el.dataset.at=i;el.tabIndex=i===cursor?0:-1;
    boardEl.append(el);cells.push(el);
  }
  boardEl.insertAdjacentHTML('beforeend',`<svg id="win-line" class="win-line" viewBox="0 0 ${SIZE*10} ${SIZE*10}" aria-hidden="true"></svg>`);
  for(let i=0;i<SIZE;i++){
    $('#columns').insertAdjacentHTML('beforeend',`<span style="left:${(i+.5)*step}%">${String.fromCharCode(65+i)}</span>`);
    $('#rows').insertAdjacentHTML('beforeend',`<span style="top:${(i+.5)*step}%">${SIZE-i}</span>`);
  }
}
const shown=new Array(CELLS).fill(0);
function render(){
  const last=moves.at(-1),line=new Set(result?.line||[]),preview=playerTurn()&&!ended()&&!thinking;
  boardEl.className=`board ${preview?`next-${turn()}`:'locked'} ${ended()?'over':''}`;
  cells.forEach((el,i)=>{
    // Chỉ vẽ lại ô có thay đổi, để nét bút của quân mới được chạy đúng một lần.
    const mark=board[i]||(i===pending?turn()+2:0);
    if(shown[i]!==mark){
      shown[i]=mark;el.innerHTML=mark?MARKS[mark>2?mark-2:mark]:'';el.classList.toggle('ghost',mark>2);
    }
    el.classList.toggle('filled',board[i]>0);el.classList.toggle('last',i===last);
    el.classList.toggle('hinted',i===hint);el.classList.toggle('win',line.has(i));
    el.setAttribute('aria-label',`${notation(i)}, ${board[i]?sideName(board[i]):'trống'}${i===last?', nước vừa đánh':''}${i===hint?', gợi ý':''}`);
  });
  const ends=[...line].sort((a,b)=>a-b),point=i=>[(i%SIZE)*10+5,Math.floor(i/SIZE)*10+5];
  if(ends.length){const [[x1,y1],[x2,y2]]=[point(ends[0]),point(ends.at(-1))];$('#win-line').innerHTML=`<line pathLength="100" x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}"/>`}
  else $('#win-line').innerHTML='';
  renderHistory();renderOptions();updateStatus();
}
function renderHistory(){
  $('#move-count').textContent=`${moves.length} nước`;
  const cell=i=>`<span class="${i===moves.length-1?'active-move':''}">${i<moves.length?`${i%2?'O':'X'} ${notation(moves[i])}`:''}</span>`;
  $('#history').innerHTML=moves.length?moves.map((_,i)=>i%2?'':`<div class="move-row"><span>${i/2+1}.</span>${cell(i)}${cell(i+1)}</div>`).join(''):'<div class="empty">Chưa có nước nào.</div>';
  $('#history').scrollTop=$('#history').scrollHeight;
}
function choose(selector,isOn){document.querySelectorAll(selector).forEach(el=>{const on=isOn(el.dataset);el.classList.toggle('active',on);el.setAttribute('aria-pressed',on)})}
function renderOptions(){
  $('.app').classList.toggle('duo',duo);$('.app').classList.toggle('online',Boolean(online));
  choose('[data-opponent]',d=>d.opponent===opponent());choose('[data-level]',d=>Number(d.level)===level);
  choose('[data-side]',d=>Number(d.side)===human);choose('[data-clock]',d=>Number(d.clock)===clockLimit);
  choose('[data-taps]',d=>(d.taps==='2')===twoTaps);choose('[data-sound]',d=>(d.sound==='on')===soundOn);
}

// ---- Thông báo ----
function resultText(){
  const {winner}=result;
  if(!winner)return{title:'Hòa cờ!',reason:'Bàn đã kín mà chưa ai thắng',lost:false};
  const lost=!duo&&winner!==human,loser=duo?sideName(other(winner)):lost?'Bạn':'Máy';
  return{title:duo?`${sideName(winner)} thắng!`:lost?'Bạn đã thua!':'Bạn đã thắng!',lost,
    reason:timedOut?`${loser} hết giờ`:`${duo?sideName(winner):lost?'Máy':'Bạn'} có ${result.line.length} quân liền`};
}
function updateStatus(){
  const now=turn(),mine=now===human,over=ended(),text=over&&resultText();
  renderClock();
  for(const [id,s] of [['#human-avatar',human],['#machine-avatar',other(human)]])if($(id).dataset.side!==String(s)){$(id).dataset.side=s;$(id).innerHTML=MARKS[s]}
  $('#human-player').classList.toggle('active',!over&&mine);$('#machine-player').classList.toggle('active',!over&&!mine);
  if(online){updateOnlineStatus();return}
  $('#undo').disabled=!canUndo();$('#hint').disabled=over||thinking||!playerTurn();
  $('#machine-level').textContent=duo?'':LEVELS[level];$('#machine-level').className=`level level-${level}`;
  $('#talk').hidden=duo;
  $('#machine-turn').textContent=!duo&&!over&&!mine?'Đang nghĩ…':'';
  if(duo){
    for(const [title,sub,s] of [['#status','#status-sub',human],['#machine-name','#machine-side',other(human)]]){
      $(title).textContent=sideName(s);
      $(sub).textContent=over?(!result.winner?'Hòa cờ.':result.winner===s?'Thắng!':'Thua.'):s!==now?'Chờ đến lượt':pending>=0?'Chạm lần nữa để đánh.':'Đến lượt đánh';
    }
    return;
  }
  $('#machine-name').textContent='Máy · ';$('#machine-side').textContent=sideName(other(human));
  $('#status').textContent=over?text.title:mine?'Lượt của bạn':'Chờ máy đánh';
  $('#status-sub').textContent=over?`${text.reason}.`:!mine?'Máy đang tính.':pending>=0?'Chạm lần nữa để đánh.':hint>=0?`Gợi ý: đánh vào ô ${notation(hint)}.`:moves.length<2?'Bị chặn hai đầu thì chưa thắng.':`Máy vừa đánh ${notation(moves.at(-1))}.`;
}

// ---- Diễn biến ván ----
function start(){
  cancelAi();moves=[];board=boardFrom([]);result=null;timedOut=false;recorded=0;gameId=newId();hint=pending=-1;
  clocks=[];clock={1:clockLimit*60000,2:clockLimit*60000};clockAt=performance.now();
  if($('#result').open)$('#result').close();
  render();saveGame();if(!playerTurn())machineMove();
}
function play(at){
  // Tính nốt giờ của bên đang đi; hết giờ đúng lúc này thì nước đi không còn hiệu lực.
  tickClock();if(ended()||board[at])return;
  // Chơi online thì máy chủ mới là nơi thực hiện nước đánh.
  if(online){sendOnline({type:'move',at});return}
  const player=turn();clocks.push({...clock});
  moves.push(at);board[at]=player;hint=pending=-1;moveCursor(at,false);
  playSound(player===1?'x':'o');result=outcome(moves,board);
  if(!duo&&player===human)reportStart();
  if(ended())finish();
  render();saveGame();
  if(!ended()&&!playerTurn())machineMove();
}
// Máy luôn nghĩ một lúc rồi mới đánh; ván đã dài mà gặp nước khó thì nghĩ lâu hơn và bị giục (nudge ở talk.js).
const THINK_MS=5000,LONG_THINK_MS=9000,LONG_GAME=10,HARD_AFTER={1:0,2:450,3:1200};
let quickMoves=0;
// Nước thắng ngay hoặc chặn năm thì ai cũng thấy, không gọi là khó.
function obvious(at){
  return[1,2].some(s=>{board[at]=s;const line=rules.winningLine(board,at);board[at]=0;return Boolean(line?.length)});
}
async function machineMove(){
  thinking=true;updateStatus();boardEl.classList.add('locked');
  const began=performance.now(),answer=askAi(level),id=turnId,move=await answer;
  if(id!==turnId)return;
  const used=performance.now()-began,wait=ms=>new Promise(done=>setTimeout(done,Math.max(0,ms-(performance.now()-began))));
  // Khó là khi máy phải tính lâu; cách ít nhất ba nước mới nghĩ lâu lại một lần để ván không bị chậm.
  const hard=moves.length>=LONG_GAME&&quickMoves>=3&&used>=HARD_AFTER[level]&&!obvious(move);quickMoves=hard?0:quickMoves+1;
  // Sắp hết giờ thì phải đánh nhanh hơn.
  let pause=hard?LONG_THINK_MS:THINK_MS;if(clockLimit)pause=Math.min(pause,clock[turn()]/10);
  if(pause>THINK_MS+1000){await wait(THINK_MS+500);if(id!==turnId)return;nudge(true)}
  await wait(pause);
  if(id!==turnId)return;
  thinking=false;play(move);
}
function finish(){
  const {winner}=result,id=gameId,count=moves.length;
  recorded=Date.now();
  writeStore(GAMES_KEY,[...readGames(),{id:recorded,level:duo?0:level,result:!winner?'d':duo?(winner===1?'x':'o'):winner===human?'w':'l',moves:count}].slice(-MAX_GAMES));
  if(!duo)reportEnd();
  // Chờ một nhịp để người chơi kịp thấy hàng thắng.
  setTimeout(()=>{if(id===gameId&&ended()&&moves.length===count)openResult()},1100);
}
function openResult(){
  const {title,reason,lost}=resultText(),box=$('#result');if(box.open)return;
  box.classList.toggle('lost',lost);$('#result-mark').innerHTML=result.winner?MARKS[result.winner]:MARKS[1]+MARKS[2];
  $('#result-title').textContent=title;$('#result-reason').textContent=`${reason}, sau ${moves.length} nước.`;
  togglePanel(false);box.showModal();playSound(lost?'lose':result.winner?'win':'start');
}
const canUndo=()=>!online&&moves.length>(!duo&&human===2?1:0);
function undo(){
  if(!canUndo())return;
  cancelAi();const wasEnded=ended();
  // Lùi đến lượt gần nhất của người chơi; hai người thì lùi đúng một nước.
  do{board[moves.pop()]=0;clock=clocks.pop()}while(!playerTurn()&&moves.length);
  // Đi lại sau khi ván đã xong thì ván đó chưa tính vào thành tích.
  if(recorded){writeStore(GAMES_KEY,readGames().filter(g=>g.id!==recorded));recorded=0}
  result=null;timedOut=false;hint=pending=-1;clockAt=performance.now();
  if(wasEnded&&!duo)reportStart(true);
  render();saveGame();
}
async function showHint(){
  if(ended()||thinking||!playerTurn())return;
  thinking=true;pending=-1;render();$('#status-sub').textContent='Đang tìm nước hay…';
  const answer=askAi(3,{time:1200,exact:true}),id=turnId,move=await answer;
  if(id!==turnId)return;
  thinking=false;hint=move;render();
}
function tap(at){
  if(ended()||thinking||!playerTurn()||board[at])return;
  // Màn hình cảm ứng có ô nhỏ: chạm lần đầu để ướm, chạm lại đúng ô đó mới đánh.
  if(twoTaps&&pending!==at){pending=at;moveCursor(at,false);playSound('tap');render();return}
  play(at);
}
function moveCursor(at,focus=true){cells[cursor].tabIndex=-1;cursor=at;cells[at].tabIndex=0;if(focus)cells[at].focus()}

// ---- Đồng hồ ----
// Giờ chỉ chạy sau nước đầu tiên và dừng khi trang bị ẩn.
function tickClock(){
  const now=performance.now(),elapsed=now-clockAt;clockAt=now;
  if(!clockLimit||ended()||!moves.length||document.hidden)return;
  const s=turn(),before=clock[s],left=clock[s]=Math.max(0,before-elapsed);
  if(left&&left<=10000&&Math.ceil(left/1000)!==Math.ceil(before/1000)&&playerTurn())playSound('tick');
  renderClock();
  // Online thì máy chủ quyết định hết giờ, ở đây chỉ đếm để hiển thị.
  if(online)return;
  if(!left){cancelAi();timedOut=true;result={winner:other(s),line:[]};hint=pending=-1;finish();render();saveGame()}
}
function renderClock(){
  $('.app').classList.toggle('timed',clockLimit>0);
  for(const [id,s] of [['#human-clock',human],['#machine-clock',other(human)]]){
    const seconds=Math.ceil(clock[s]/1000),el=$(id);
    el.textContent=clockLimit?`${Math.floor(seconds/60)}:${String(seconds%60).padStart(2,'0')}`:'';
    el.classList.toggle('running',s===turn()&&!ended()&&moves.length>0);el.classList.toggle('low',seconds<=30);
  }
}
function setClock(value){clockLimit=value;clearInterval(clockTimer);if(value)clockTimer=setInterval(tickClock,200)}

// ---- Lưu và mở lại ván ----
// Ván online nằm trên máy chủ; giữ nguyên ván đang dở trên máy này.
function saveGame(){if(!online)writeStore(SAVE_KEY,{v:1,moves,human,duo,level,clockLimit,clock,clocks,timedOut,recorded,gameId})}
// Dữ liệu có thể hỏng hoặc bị sửa tay nên kiểm tra trước khi dùng; sai thì mở ván mới.
function restoreGame(){
  const d=readStore(SAVE_KEY),time=c=>c&&Number.isFinite(c[1])&&Number.isFinite(c[2]);
  if(d?.v!==1||![1,2].includes(d.human)||!LEVELS[d.level]||!CLOCKS.includes(d.clockLimit)||!Array.isArray(d.moves)||!Array.isArray(d.clocks))return false;
  if(new Set(d.moves).size!==d.moves.length||!d.moves.every(at=>Number.isInteger(at)&&at>=0&&at<CELLS)||d.clocks.length!==d.moves.length||![d.clock,...d.clocks].every(time)||!/^[0-9a-f]{32}$/.test(d.gameId))return false;
  ({moves,human,level,clock,clocks,gameId}=d);duo=d.duo===true;timedOut=d.timedOut===true;recorded=Number(d.recorded)||0;
  board=boardFrom(moves);result=timedOut?{winner:other(turn()),line:[]}:outcome(moves,board);
  setClock(d.clockLimit);clockAt=performance.now();
  render();if(!ended()&&!playerTurn())machineMove();
  return true;
}
function readGames(){
  const list=readStore(GAMES_KEY);
  return Array.isArray(list)?list.filter(g=>g&&Number.isFinite(g.id)&&[0,1,2,3,ONLINE_LEVEL].includes(g.level)&&['w','l','d','x','o'].includes(g.result)&&Number.isInteger(g.moves)):[];
}
// Phần lịch sử trong bảng "Lịch sử và xếp hạng"; phần xếp hạng ở thong-ke.js.
function showHistory(){
  const games=readGames(),solo=games.filter(g=>LEVELS[g.level]),count=(l,r)=>games.filter(g=>g.level===l&&g.result===r).length;
  let streak=0,best=0;for(const g of solo){streak=g.result==='w'?streak+1:0;best=Math.max(best,streak)}
  const wins=solo.filter(g=>g.result==='w').length;
  $('#stats-summary').textContent=solo.length?`Thắng ${wins}/${solo.length} ván với máy (${Math.round(wins/solo.length*100)}%) · Chuỗi thắng ${streak}, dài nhất ${best}`:'Chưa có ván nào với máy.';
  $('#stats-table').innerHTML='<tr><th></th><th>Thắng</th><th>Thua</th><th>Hòa</th></tr>'+[1,2,3,ONLINE_LEVEL].map(l=>`<tr><th class="level-${l}">${LEVELS[l]||'Online'}</th>${['w','l','d'].map(r=>`<td>${count(l,r)}</td>`).join('')}</tr>`).join('');
  const last=games.slice(-50).reverse(),names={w:'Thắng',l:'Thua',d:'Hòa',x:'X thắng',o:'O thắng'};
  $('#stats-recent').innerHTML=last.map(g=>`<div class="game-row"><span>${new Date(g.id).toLocaleDateString('vi-VN',{day:'2-digit',month:'2-digit'})}</span><span>${LEVELS[g.level]?`Máy ${LEVELS[g.level]}`:g.level?'Online':'2 người'}</span><span>${g.moves} nước</span><b class="${g.result}">${names[g.result]}</b></div>`).join('')||'<div class="empty">Chơi xong một ván là có ở đây.</div>';
  // Tên đối thủ do họ tự đặt nên ghi bằng textContent, không ghép vào HTML.
  last.forEach((g,i)=>{if(g.level===ONLINE_LEVEL&&typeof g.rival==='string'&&g.rival)$('#stats-recent').children[i].children[1].textContent=`Với ${g.rival.slice(0,16)}`});
  $('#stats-clear').disabled=!games.length;
}

// ---- Nút bấm ----
const confirmRestart=()=>ended()||moves.length<2||confirm('Bỏ ván đang chơi và bắt đầu ván mới?');
function togglePanel(open){$('#panel').classList.toggle('open',open);$('#backdrop').classList.toggle('open',open);$('#open-panel').setAttribute('aria-expanded',open)}
function onChoice(name,apply){document.querySelectorAll(`[data-${name}]`).forEach(el=>{el.onclick=()=>apply(el.getAttribute(`data-${name}`))})}
const restartWith=(same,change)=>{if(same||!confirmRestart())return;change();togglePanel(false);start()};
const saveOptions=()=>writeStore(OPTIONS_KEY,{sound:soundOn,twoTaps});
const opponent=()=>online?'online':duo?'duo':'solo';
onChoice('opponent',v=>{
  if(v==='online'){showOnlineBox();return}
  if(online&&!askLeaveOnline())return;
  restartWith(v===opponent(),()=>{duo=v==='duo';stopTalk()});
});
onChoice('side',v=>restartWith(Number(v)===human,()=>{human=Number(v)}));
// Đổi độ khó cũng mở ván mới, để kết quả luôn được tính đúng cho một mức.
onChoice('level',v=>restartWith(Number(v)===level,()=>{level=Number(v)}));
onChoice('clock',v=>restartWith(Number(v)===clockLimit,()=>setClock(Number(v))));
onChoice('taps',v=>{twoTaps=v==='2';pending=-1;saveOptions();render()});
onChoice('sound',v=>{soundOn=v==='on';saveOptions();renderOptions()});
boardEl.addEventListener('click',e=>{const cell=e.target.closest('.cell');if(cell)tap(Number(cell.dataset.at))});
boardEl.addEventListener('keydown',e=>{
  const step={ArrowUp:[-1,0],ArrowDown:[1,0],ArrowLeft:[0,-1],ArrowRight:[0,1]}[e.key];if(!step)return;
  e.preventDefault();const to=rules.cellAt(Math.floor(cursor/SIZE)+step[0],cursor%SIZE+step[1]);if(to>=0)moveCursor(to);
});
$('#undo').onclick=undo;$('#hint').onclick=showHint;
$('#new-game').onclick=()=>{if(confirmRestart())start()};
$('#open-panel').onclick=()=>togglePanel(true);$('#close-panel').onclick=$('#backdrop').onclick=()=>togglePanel(false);
$('#result-new').onclick=()=>{if(online)sendOnline({type:'again'});else start()};$('#result-undo').onclick=()=>{$('#result').close();undo()};$('#result-close').onclick=()=>$('#result').close();
$('#stats-clear').onclick=()=>{if(confirm('Xóa toàn bộ lịch sử ván đấu đã lưu trên máy này? Không lấy lại được.')){writeStore(GAMES_KEY,[]);showHistory()}};
document.addEventListener('keydown',e=>{if(e.key==='Escape')togglePanel(false)});
let sips=0;$('#tea').onclick=()=>{sips=(sips+1)%5;$('#tea').className=`tea sip-${sips}`;playSound(sips?'sip':'refill')};
const buttonSounds={undo:'undo','result-undo':'undo',hint:'hint','new-game':'start','result-new':'start'};
document.addEventListener('click',e=>{const b=e.target.closest('button');if(b&&b.id!=='tea'&&!b.classList.contains('cell'))playSound(buttonSounds[b.id]||'tap')});

// Cảnh quán đổi theo giờ thật trên máy người chơi.
function updateScene(){const h=new Date().getHours();$('#scene').className=`scene ${h>=5&&h<10?'morning':h>=10&&h<16?'noon':h>=16&&h<19?'evening':'night'}`}
document.addEventListener('visibilitychange',()=>{if(document.hidden)tickBeforeHide();else{clockAt=performance.now();updateScene()}});
// Lúc này document.hidden đã bật nên tickClock không trừ giờ; chỉ cần lưu giờ còn lại.
function tickBeforeHide(){clockAt=performance.now();saveGame()}
{
  const saved=readStore(OPTIONS_KEY);
  if(typeof saved?.sound==='boolean')soundOn=saved.sound;
  if(typeof saved?.twoTaps==='boolean')twoTaps=saved.twoTaps;
}
updateScene();buildBoard();if(!restoreGame())start();
