// Gửi kết quả ván đấu với máy về máy chủ thống kê (server/) để chủ trang biết mỗi ngày có ai chơi.
// Ván online do máy chủ của bàn tự ghi, trang không phải gửi.
// STATS_SERVER để trống là chưa bật: không hỏi tên, không gửi gì. Mở trang qua localhost thì dùng server/local.mjs.
const STATS_SERVER='https://co-caro-thong-ke.bvd0104.workers.dev';
const statsServer=['localhost','127.0.0.1'].includes(location.hostname)?'http://127.0.0.1:8788':STATS_SERVER;
const VISITOR_KEY='co-caro-khach',NAME_KEY='co-caro-ten',QUEUE_KEY='co-caro-cho-gui',MAX_QUEUE=50;
const visitor=(()=>{
  let id=readStore(VISITOR_KEY);
  if(!/^[0-9a-f]{32}$/.test(id)){id=newId();if(statsServer)writeStore(VISITOR_KEY,id)}
  return id;
})();
// null là chưa hỏi lần nào, chuỗi rỗng là không muốn đặt.
const savedName=()=>{const name=readStore(NAME_KEY);return typeof name==='string'?name:null};
let sending=false;
function report(event){
  if(!statsServer)return;
  // Xếp hàng trong trình duyệt để lúc mất mạng không bị sót ván.
  const queue=readStore(QUEUE_KEY);
  writeStore(QUEUE_KEY,[...(Array.isArray(queue)?queue:[]),event].slice(-MAX_QUEUE));flushReports();
}
async function flushReports(){
  if(sending||!statsServer)return;
  sending=true;
  try{
    for(;;){
      const queue=readStore(QUEUE_KEY);if(!Array.isArray(queue)||!queue.length)break;
      const response=await fetch(`${statsServer}/ghi`,{method:'POST',body:JSON.stringify({...queue[0],visitor,name:savedName()||''}),keepalive:true});
      // Máy chủ bận thì để lần sau; bị từ chối vì dữ liệu sai thì bỏ, gửi lại cũng vô ích.
      if(response.status>=500||response.status===429)break;
      writeStore(QUEUE_KEY,(readStore(QUEUE_KEY)||[]).slice(1));
    }
  }catch{/* Mất mạng: giữ hàng đợi, lần sau gửi tiếp. */}
  sending=false;
}
// Báo lúc người chơi đánh nước đầu tiên, nhờ vậy ván bỏ dở cũng được đếm. again=true khi đi lại sau lúc ván đã xong.
function reportStart(again=false){if(again||moves.length===human)report({type:'start',game:gameId,at:Date.now(),level})}
function reportEnd(){report({type:'end',game:gameId,at:Date.now(),level,side:human,moves:moves.slice(),timedOut})}

$('#player-name').value=savedName()||'';
function saveName(value){
  writeStore(NAME_KEY,value.trim().slice(0,16));$('#player-name').value=savedName();
  // Đang ngồi bàn online thì đối thủ thấy tên mới ngay.
  if(online)sendOnline({type:'name',name:savedName()});
}
$('#player-name').onchange=e=>saveName(e.target.value);
$('.app').classList.toggle('reporting',Boolean(statsServer));
$('#ask-form').onsubmit=()=>saveName($('#ask-name').value);
$('#ask-skip').onclick=()=>{saveName('');$('#ask').close()};
if(statsServer){if(savedName()===null)$('#ask').showModal();flushReports()}
window.addEventListener('online',flushReports);
