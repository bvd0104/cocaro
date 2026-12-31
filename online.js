// Chơi online và chat: máy chủ giữ ván và kiểm tra luật, trang này chỉ gửi thao tác và vẽ lại trạng thái nhận được.
const CODE_CHARS='ABCDEFGHJKLMNPQRSTUVWXYZ23456789',SEAT_KEY='co-caro-cho-ngoi',BAN=/^[A-HJ-NP-Z2-9]{6}$/;
const onlineServer=statsServer.replace(/^http/,'ws'),onlineChoice={limit:0,side:1},PAGE_TITLE=document.title;
// Mã riêng của trình duyệt này, nhờ đó rớt mạng hay tải lại trang vẫn ngồi đúng chỗ cũ.
const seatToken=(()=>{let id=readStore(SEAT_KEY);if(!/^[0-9a-f]{32}$/.test(id)){id=newId();writeStore(SEAT_KEY,id)}return id})();
const newCode=()=>[...crypto.getRandomValues(new Uint8Array(6))].map(n=>CODE_CHARS[n%32]).join('');
const inviteLink=code=>`${location.origin}${location.pathname}?ban=${code}`;
const connected=()=>online?.socket?.readyState===WebSocket.OPEN;
const isFull=state=>state.players[1]!=='empty'&&state.players[2]!=='empty';
const onlineTurn=()=>Boolean(online.state&&online.state.you===turn()&&isFull(online.state)&&connected());
function sendOnline(message){if(connected())online.socket.send(JSON.stringify(message))}

function openTable(code,create=null){
  if(online)closeTable();
  // Hủy nước máy đang tính dở, kẻo nó lọt vào ván online. Ván đang chơi trên máy này vẫn được giữ.
  saveGame();cancelAi();stopTalk();
  online={code,create,state:null,socket:null,retry:0,seen:0,timer:0,shownRound:0};
  history.replaceState(null,'',`?ban=${code}`);
  $('#chat-log').replaceChildren();connectOnline();showOnlineBox('Đang kết nối…');
}
function connectOnline(){
  const table=online;if(!table)return;
  clearTimeout(table.timer);
  const socket=table.socket=new WebSocket(`${onlineServer}/ban/${table.code}`),current=()=>online===table&&table.socket===socket;
  socket.onopen=()=>{table.seen=Date.now();socket.send(JSON.stringify({type:'enter',token:seatToken,name:savedName()||'',visitor,create:table.create}))};
  socket.onmessage=event=>{
    if(!current())return;
    table.seen=Date.now();table.retry=0;const m=JSON.parse(event.data);
    if(m.type==='state'){
      const rejoined=table.create===null&&table.lost;table.create=null;table.lost=false;applyOnlineState(m);
      // Máy chủ coi mic đã tắt khi rớt mạng, nên nối lại xong phải báo lại.
      if(rejoined)voiceRejoined();
    }else if(m.type==='chat')showChat(m);
    else if(m.type==='rtc')voiceSignal(m.data);
    else if(m.error==='exists'&&table.create)openTable(newCode(),table.create);
    else if(m.type==='error')leaveOnline(m.error==='missing'?'Không có bàn này, hoặc bàn đã đóng.':'Không vào được bàn này.');
  };
  socket.onclose=event=>{
    if(!current())return;
    if(event.code===4000){leaveOnline('Bàn này đang mở ở một tab khác.');return}
    // Mất mạng thì tự nối lại, giãn dần tới 10 giây.
    table.lost=true;table.retry++;table.timer=setTimeout(connectOnline,Math.min(10000,500*2**table.retry));
    if(table.state)updateStatus();else showOnlineBox('Chưa nối được máy chủ, đang thử lại…');
  };
}
const nameOf=s=>online.state.names[s]||(!online.state.you?sideName(s):online.state.you===s?'Bạn':'Đối thủ');
const rivalSide=()=>other(online.state.you||1);
function scoreText(){
  const {score,you}=online.state;if(!(score[1]+score[2]+score.d))return'';
  const mine=you||1,rival=other(mine);
  return `Tỉ số: ${you?'Bạn':nameOf(mine)} ${score[mine]} – ${score[rival]} ${nameOf(rival)}${score.d?` · hòa ${score.d}`:''}`;
}
function applyOnlineState(state){
  const table=online,before=table.state,fresh=!before||before.round!==state.round,moved=!fresh&&state.moves.length>before.moves.length;
  const started=isFull(state)&&(!before||!isFull(before)||fresh);
  table.state=state;duo=false;thinking=false;hint=-1;timedOut=state.result?.reason==='time';
  human=state.you||1;moves=state.moves;board=boardFrom(moves);clock=state.clock;clocks=[];clockAt=performance.now();
  result=state.result?{winner:state.result.winner,line:outcome(moves,board)?.line||[]}:null;
  if(pending>=0&&(board[pending]||fresh||result))pending=-1;
  if(clockLimit!==state.limit)setClock(state.limit);
  if(fresh&&$('#result').open)$('#result').close();
  render();voiceState();
  if(moved)playSound(moves.length%2?'x':'o');
  if(!isFull(state))showOnlineBox('Gửi link cho bạn bè. Bạn bè mở link là vào bàn.');
  else if(started){if($('#online').open)$('#online').close();togglePanel(false);if(!result)playSound('start')}
  else if($('#online').open)showOnlineBox();
  // Chỉ ghi thành tích khi thấy ván kết thúc ngay lúc này, để tải lại trang không ghi trùng.
  if(result&&state.you&&!fresh&&!before.result&&moves.length>1)
    writeStore(GAMES_KEY,[...readGames(),{id:Date.now(),level:ONLINE_LEVEL,result:!result.winner?'d':result.winner===state.you?'w':'l',moves:moves.length,rival:state.names[rivalSide()]}].slice(-MAX_GAMES));
  if(!fresh&&state.you){
    const rival=rivalSide();
    if(state.draw===rival&&before.draw!==rival)showBubble('Mình xin hòa nhé?');
    if(state.again.includes(rival)&&!before.again.includes(rival)&&!state.again.includes(state.you))showBubble('Chơi lại ván nữa nhé?');
  }
  keepAwake();
  if(result&&table.shownRound!==state.round){
    table.shownRound=state.round;
    setTimeout(()=>{if(online===table&&table.state.round===state.round)openOnlineResult()},before?1100:0);
  }else if(result&&$('#result').open)updateOnlineResult();
}
const REASONS={time:'hết giờ',resign:'đầu hàng'};
function onlineResultText(){
  const {result:end,you}=online.state;
  if(!end.winner)return{title:'Hòa cờ!',reason:end.reason==='full'?'Bàn đã kín mà chưa ai thắng':'Hai bên đồng ý hòa',lost:false};
  const name=s=>s===you?'Bạn':nameOf(s),loser=other(end.winner);
  return{title:!you?`${nameOf(end.winner)} thắng!`:end.winner===you?'Bạn đã thắng!':'Bạn đã thua!',lost:loser===you,
    reason:end.reason==='line'?`${name(end.winner)} có ${result.line.length} quân liền`:`${name(loser)} ${REASONS[end.reason]}`};
}
function openOnlineResult(){
  const {title,lost}=onlineResultText(),box=$('#result');if(!result||box.open)return;
  box.classList.toggle('lost',lost);$('#result-mark').innerHTML=result.winner?MARKS[result.winner]:MARKS[1]+MARKS[2];
  $('#result-title').textContent=title;updateOnlineResult();togglePanel(false);
  if($('#online').open)$('#online').close();
  box.showModal();playSound(lost?'lose':result.winner?'win':'start');
}
function updateOnlineResult(){
  const {you,again,players}=online.state,rival=rivalSide(),asked=again.includes(you),wanted=Boolean(you)&&again.includes(rival);
  $('#result-reason').textContent=wanted&&!asked?`${nameOf(rival)} muốn chơi lại, hai bên sẽ đổi quân.`:`${onlineResultText().reason}, sau ${moves.length} nước.`;
  $('#result-score').textContent=scoreText();$('#result-new').hidden=!you;$('#result-new').disabled=asked;
  $('#result-new').textContent=asked?(players[rival]==='here'?'Đang chờ đối thủ…':'Đối thủ đã rời bàn'):wanted?'Đồng ý chơi lại':'Chơi lại, đổi quân';
}
function updateOnlineStatus(){
  const {state}=online,live=connected();
  $('#machine-turn').textContent=$('#machine-level').textContent='';
  if(!state)return;
  document.title=!result&&onlineTurn()?'● Đến lượt bạn • Cờ Caro':PAGE_TITLE;
  const {you}=state,rival=rivalSide(),now=turn(),end=result&&onlineResultText(),full=isFull(state),playing=Boolean(you)&&full&&!result&&live;
  const presence={here:'',away:' · mất kết nối',empty:' · chưa vào'},mic=s=>state.voice[s]?' · đang bật mic':'';
  $('#machine-name').textContent=nameOf(rival);
  $('#machine-side').textContent=sideName(rival)+presence[state.players[rival]]+mic(rival)+(state.watchers?` · ${state.watchers} người xem`:'');
  $('#status').textContent=!full?'Chờ bạn bè vào bàn':end?end.title:!you?`${nameOf(now)} đang đánh`:now===you?'Lượt của bạn':'Chờ đối thủ đánh';
  $('#status-sub').textContent=!live?'Mất mạng, đang nối lại…':end?(you&&state.again.includes(rival)?`${nameOf(rival)} muốn chơi lại.`:`${end.reason}.`):!you?'Bạn đang xem.'
    :state.draw===rival?`${nameOf(rival)} xin hòa.`:state.draw===you?'Đã gửi lời xin hòa.':pending>=0?'Chạm lần nữa để đánh.':sideName(you);
  $('#online-draw').disabled=!playing||state.draw===you;$('#online-draw').classList.toggle('primary',playing&&state.draw===rival);
  $('#online-draw-label').textContent=playing&&state.draw===rival?'Đồng ý hòa':'Xin hòa';
  $('#online-resign').disabled=!(playing||(result&&you&&live&&!state.again.includes(you)));$('#online-resign-label').textContent=result?'Chơi lại':'Đầu hàng';
  $('#chat-text').disabled=$('#chat-send').disabled=!you||!live;$('#chat-quick').hidden=!you;
  $('#chat-text').placeholder=you?'Nhắn cho đối thủ…':'Chỉ hai người chơi được nhắn';
  updateVoiceButtons();
}

// ---- Hộp mở bàn và mời ----
function showOnlineBox(note){
  const table=online;
  $('#online-note').textContent=note??(table?'Gửi link này để mời bạn bè.':onlineServer?'Một người mở bàn rồi gửi link, người kia mở link là vào cùng bàn.':'Máy chủ online chưa được bật.');
  $('#online-lobby').hidden=Boolean(table);$('#online-table').hidden=$('#online-leave').hidden=!table;
  $('#online-create').disabled=$('#online-enter').disabled=!onlineServer;
  if(table){$('#online-show-code').textContent=table.code;$('#online-link').value=inviteLink(table.code)}
  choose('[data-online-limit]',d=>Number(d.onlineLimit)===onlineChoice.limit);choose('[data-online-side]',d=>Number(d.onlineSide)===onlineChoice.side);
  togglePanel(false);if(!$('#online').open)$('#online').showModal();
}
function closeTable(){
  const table=online;clearTimeout(table.timer);stopVoice();online=null;table.socket.close();keepAwake();document.title=PAGE_TITLE;
  clearTimeout($('#bubble').timer);$('#bubble').hidden=true;
}
// Rời bàn thì về lại ván đang chơi trên máy này. note là lý do cần báo, nếu có.
function leaveOnline(note){
  if(!online)return;
  closeTable();history.replaceState(null,'',location.pathname);
  $('#result-new').hidden=$('#result-new').disabled=false;$('#result-new').textContent='Chơi ván mới';$('#result-score').textContent='';
  for(const id of ['#result','#online'])if($(id).open)$(id).close();
  pending=hint=-1;if(!restoreGame()){human=1;duo=false;setClock(0);start()}
  if(note)showOnlineBox(note);
}
// Trả về false nếu người chơi đổi ý.
function askLeaveOnline(){
  if(online.state?.you){
    if(!isFull(online.state))sendOnline({type:'cancel'});
    // Đối thủ đã bỏ đi thì mình rời bàn không bị tính thua.
    else if(!result&&online.state.players[rivalSide()]==='here'){if(!confirm('Rời bàn lúc này là chịu thua. Vẫn rời?'))return false;sendOnline({type:'resign'})}
  }
  leaveOnline();return true;
}
$('#online-create').onclick=()=>openTable(newCode(),{...onlineChoice});
$('#online-join').onsubmit=event=>{
  event.preventDefault();
  // Dán cả link mời hay chỉ mã bàn đều được.
  const code=$('#online-code').value.trim().toUpperCase().slice(-6);
  if(BAN.test(code))openTable(code);else $('#online-note').textContent='Mã bàn gồm 6 chữ và số.';
};
$('#online-share').onclick=async()=>{
  const url=inviteLink(online.code);
  try{
    if(navigator.share)await navigator.share({title:'Mời đánh cờ caro',text:`Vào bàn ${online.code} đánh caro với mình nhé!`,url});
    else{await navigator.clipboard.writeText(url);$('#online-note').textContent='Đã chép link, dán vào Zalo để gửi.'}
  }catch(error){if(error.name!=='AbortError'){$('#online-link').select();$('#online-note').textContent='Hãy chép link bên dưới để gửi.'}}
};
$('#online-link').onclick=()=>$('#online-link').select();
$('#online-leave').onclick=askLeaveOnline;$('#online-close').onclick=()=>$('#online').close();
$('#online-info').onclick=()=>showOnlineBox();$('#online-panel').onclick=()=>togglePanel(true);
$('#online-draw').onclick=()=>sendOnline({type:'draw'});
$('#online-resign').onclick=()=>{if(result)sendOnline({type:'again'});else if(confirm('Bạn chắc chắn đầu hàng?'))sendOnline({type:'resign'})};
onChoice('online-limit',v=>{onlineChoice.limit=Number(v);showOnlineBox()});
onChoice('online-side',v=>{onlineChoice.side=Number(v);showOnlineBox()});

// ---- Chat ----
// Tin nhắn do người chơi soạn nên luôn ghi bằng textContent.
function chatLine({mine,text,at}){
  const line=document.createElement('p'),time=document.createElement('small');
  line.className=mine?'mine':'theirs';line.textContent=text;time.textContent=new Date(at).toLocaleTimeString('vi-VN',{hour:'2-digit',minute:'2-digit'});
  line.append(time);return line;
}
// Khung chat có thể nằm ngoài màn hình nên lời của đối thủ còn hiện cạnh tên họ một lúc.
function showBubble(text,quiet=false){
  const bubble=$('#bubble');clearTimeout(bubble.timer);bubble.textContent=text;bubble.hidden=false;
  bubble.timer=setTimeout(()=>{bubble.hidden=true},6000);if(!quiet)playSound('message');
}
function showChat({list,add}){
  const log=$('#chat-log'),atEnd=log.scrollHeight-log.scrollTop-log.clientHeight<40;
  if(list)log.replaceChildren(...list.map(chatLine));
  if(add){
    log.append(chatLine(add));while(log.children.length>100)log.firstChild.remove();
    if(!add.mine)showBubble(add.text);
  }
  // Đang đọc tin cũ thì không kéo xuống.
  if(list||atEnd||add?.mine)log.scrollTop=log.scrollHeight;
}
// Máy chủ bỏ tin gửi dồn dập, nên các tin được xếp hàng và gửi cách nhau một nhịp để không mất tin nào.
const CHAT_GAP=800;
let chatQueue=[],chatTimer=0,chatAt=0;
function say(text){if(text&&connected()&&chatQueue.length<5){chatQueue.push({text,table:online});flushChat();return true}return false}
function flushChat(){
  clearTimeout(chatTimer);chatQueue=chatQueue.filter(x=>x.table===online);if(!chatQueue.length)return;
  const wait=chatAt+CHAT_GAP-Date.now();
  if(wait<=0&&connected()){chatAt=Date.now();sendOnline({type:'chat',text:chatQueue.shift().text})}
  if(chatQueue.length)chatTimer=setTimeout(flushChat,Math.max(100,wait));
}
$('#chat-form').onsubmit=event=>{event.preventDefault();const input=$('#chat-text');if(say(input.value.trim()))input.value=''};
onChoice('say',say);

// Giữ màn hình sáng khi đang chơi, vì điện thoại tắt màn hình là mất kết nối và mất tiếng. Máy không hỗ trợ thì thôi.
let awake=null;
async function keepAwake(){
  const wanted=()=>Boolean(online?.state?.you&&isFull(online.state)&&!document.hidden);
  if(!wanted()){awake?.release?.().catch(()=>{});awake=null;return}
  if(awake||!navigator.wakeLock)return;
  const mine=awake={};
  try{
    const lock=await navigator.wakeLock.request('screen');
    if(awake!==mine||!wanted()){lock.release().catch(()=>{});if(awake===mine)awake=null;return}
    awake=lock;lock.onrelease=()=>{if(awake===lock)awake=null};
  }catch{if(awake===mine)awake=null}
}

// Hỏi lại máy chủ đều đặn: vừa chỉnh đồng hồ, vừa phát hiện kết nối đã chết mà trình duyệt chưa biết.
setInterval(()=>{
  if(!connected()||(document.hidden&&!voiceActive()))return;
  if(Date.now()-online.seen>50000)online.socket.close();else sendOnline({type:'sync'});
},20000);
document.addEventListener('visibilitychange',()=>{
  if(!online)return;
  keepAwake();if(document.hidden)return;
  if(connected())sendOnline({type:'sync'});else if(online.socket.readyState===WebSocket.CLOSED)connectOnline();
});
