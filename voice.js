// Nói chuyện bằng mic: tiếng đi thẳng giữa hai máy qua WebRTC, máy chủ chỉ giúp hai máy tìm thấy nhau và không nghe được.
// Mỗi người tự bật mic của mình; ai không bật vẫn nghe được đối thủ, và tắt tiếng đối thủ được.
const ICE=[{urls:['stun:stun.cloudflare.com:3478','stun:stun.l.google.com:19302']}];
let call=null,mic=null,micBusy=false,deaf=false,voiceNote='',signals=Promise.resolve(),rivalHere=false;
const speaker=new Audio();speaker.autoplay=true;speaker.setAttribute('playsinline','');
const voiceActive=()=>Boolean(mic||call);
const rtcSupported=Boolean(window.RTCPeerConnection&&navigator.mediaDevices?.getUserMedia);

// Mỗi lần gọi có mã riêng, nên tín hiệu của lần gọi cũ (tải lại trang, rớt mạng) không lẫn vào lần mới.
function newCall(remote=null){
  endCall();
  const pc=new RTCPeerConnection({iceServers:ICE}),mine=call={pc,id:newId().slice(0,12),remote,making:false,ignoring:false,sender:null,polite:online.state.polite};
  const signal=data=>{if(call===mine)sendOnline({type:'rtc',data:{from:mine.id,to:mine.remote,...data}})};
  pc.onnegotiationneeded=async()=>{
    try{mine.making=true;await pc.setLocalDescription();signal({description:pc.localDescription})}
    catch{/* Cuộc gọi vừa đóng. */}finally{mine.making=false}
  };
  pc.onicecandidate=({candidate})=>{if(candidate)signal({candidate})};
  pc.ontrack=({track})=>{speaker.srcObject=new MediaStream([track]);playSpeaker()};
  pc.onconnectionstatechange=()=>{
    if(call!==mine)return;
    if(pc.connectionState==='connected')voiceNote='';
    if(pc.connectionState==='failed'){
      voiceNote='Hai máy không nối tiếng được với nhau, thử đổi sang Wi-Fi hoặc mạng khác.';
      // Thử gọi lại, thưa dần để không quấy mạng.
      if(mic)setTimeout(()=>{if(call===mine&&mic&&rivalHere)newCall()},8000);
    }
    updateVoiceButtons();
  };
  if(mic)mine.sender=pc.addTrack(mic,new MediaStream([mic]));
  updateVoiceButtons();return mine;
}
function endCall(){
  const old=call;call=null;speaker.srcObject=null;
  if(old){old.pc.onconnectionstatechange=old.pc.onnegotiationneeded=old.pc.onicecandidate=old.pc.ontrack=null;old.pc.close()}
}
// Trình duyệt có thể chặn tự phát tiếng; khi đó chờ người chơi chạm vào trang.
function playSpeaker(){
  speaker.muted=deaf;
  speaker.play().catch(()=>{
    if(!speaker.srcObject)return;
    voiceNote='Chạm vào trang để nghe đối thủ nói.';updateVoiceButtons();
    document.addEventListener('pointerdown',()=>{voiceNote='';speaker.play().catch(()=>{});updateVoiceButtons()},{once:true});
  });
}
// Xử lý lần lượt từng tín hiệu, vì mỗi tín hiệu dựa trên kết quả của tín hiệu trước.
function voiceSignal(data){signals=signals.then(()=>takeSignal(data)).catch(()=>{/* Tín hiệu hỏng hoặc cuộc gọi vừa đóng. */})}
async function takeSignal({from,to,description,candidate}){
  if(!online?.state?.you||!rtcSupported||typeof from!=='string'||(to&&to!==call?.id))return;
  if(!call||(call.remote&&call.remote!==from)){if(!description)return;newCall(from)}
  const mine=call,{pc}=mine;mine.remote=from;
  if(description){
    const clash=description.type==='offer'&&(mine.making||pc.signalingState!=='stable');
    mine.ignoring=!mine.polite&&clash;if(mine.ignoring)return;
    await pc.setRemoteDescription(description);
    if(description.type==='offer'){
      await pc.setLocalDescription();
      if(call===mine)sendOnline({type:'rtc',data:{from:mine.id,to:from,description:pc.localDescription}});
    }
  }else if(candidate){try{await pc.addIceCandidate(candidate)}catch(error){if(!mine.ignoring)throw error}}
}

async function openMic(){
  if(micBusy||mic)return;
  if(!rtcSupported){voiceNote='Trình duyệt này không dùng được mic. Hãy mở trang bằng Chrome hoặc Safari.';updateVoiceButtons();return}
  const table=online;micBusy=true;voiceNote='Hãy cho phép trang dùng mic.';updateVoiceButtons();
  try{
    const stream=await navigator.mediaDevices.getUserMedia({audio:{echoCancellation:true,noiseSuppression:true,autoGainControl:true}}),[track]=stream.getAudioTracks();
    // Đã rời bàn trong lúc chờ cho phép thì nhả mic ngay.
    if(online!==table||!table.state?.you){track.stop();return}
    mic=track;voiceNote='';track.onended=()=>{if(mic===track)closeMic()};
    sendOnline({type:'voice',on:true});
    if(call?.sender)await call.sender.replaceTrack(track);
    else if(call)call.sender=call.pc.addTrack(track,stream);
    else if(rivalHere)newCall();
  }catch(error){
    voiceNote=error.name==='NotAllowedError'?'Mic đang bị chặn. Mở phần quyền của trang trên trình duyệt để cho phép.':error.name==='NotFoundError'?'Máy này không có mic.':'Không mở được mic, có thể ứng dụng khác đang dùng.';
  }finally{micBusy=false;updateVoiceButtons()}
}
// Tắt mic là nhả hẳn thiết bị, đèn báo mic trên máy cũng tắt; vẫn nghe được đối thủ.
function closeMic(){
  if(!mic)return;
  const track=mic;mic=null;track.stop();call?.sender?.replaceTrack(null).catch(()=>{});
  sendOnline({type:'voice',on:false});updateVoiceButtons();
}
function stopVoice(){closeMic();endCall();rivalHere=false;voiceNote=''}
// Gọi mỗi khi có trạng thái bàn mới: đối thủ rời đi thì đóng cuộc gọi, vào lại thì gọi lại nếu mình đang bật mic.
function voiceState(){
  const {state}=online,here=Boolean(state.you)&&state.players[rivalSide()]==='here';
  if(here===rivalHere)return;
  rivalHere=here;if(!here)endCall();else if(mic)newCall();
}
function voiceRejoined(){if(mic)sendOnline({type:'voice',on:true})}
function updateVoiceButtons(){
  if(!online)return;
  const {state}=online,can=Boolean(state?.you)&&connected(),rivalOn=Boolean(state&&state.you&&state.voice[rivalSide()]);
  $('#online-mic').disabled=!can||micBusy;$('#online-mic').classList.toggle('live',Boolean(mic));$('#online-mic').setAttribute('aria-pressed',Boolean(mic));
  $('#online-mic-label').textContent=mic?'Tắt mic':'Bật mic';
  $('#chat-deaf').hidden=!rivalOn;$('#chat-deaf').textContent=deaf?'Nghe đối thủ':'Tắt tiếng đối thủ';$('#chat-deaf').setAttribute('aria-pressed',deaf);
  const joined=call?.pc.connectionState==='connected';
  $('#voice-note').textContent=voiceNote||(rivalOn||mic?(!joined?(rivalHere?'Đang nối tiếng…':'Mic đang bật, chờ đối thủ vào bàn.'):rivalOn&&mic?'Hai bên đang nói chuyện.':mic?'Đối thủ nghe được bạn.':deaf?'Đã tắt tiếng đối thủ.':'Đang nghe đối thủ nói.'):'');
}
$('#online-mic').onclick=()=>mic?closeMic():openMic();
$('#chat-deaf').onclick=()=>{deaf=!deaf;speaker.muted=deaf;updateVoiceButtons()};

// Mở bằng link mời thì vào bàn luôn; lần đầu thì hỏi tên xong mới vào.
{
  const code=new URLSearchParams(location.search).get('ban')?.toUpperCase();
  if(code&&BAN.test(code)&&onlineServer){if($('#ask').open)$('#ask').addEventListener('close',()=>openTable(code),{once:true});else openTable(code)}
}
