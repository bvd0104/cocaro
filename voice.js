// Nói chuyện bằng mic: tiếng đi thẳng giữa hai máy qua WebRTC, máy chủ chỉ giúp hai máy tìm thấy nhau.
// Mạng nào chặn nối thẳng thì tiếng đi vòng qua máy chủ của bàn (phần "Đường dự phòng"); máy chủ chỉ chuyển, không lưu.
// Mỗi người tự bật mic của mình; ai không bật vẫn nghe được đối thủ, và tắt tiếng đối thủ được.
const ICE=[{urls:['stun:stun.cloudflare.com:3478','stun:stun.l.google.com:19302']}];
let call=null,mic=null,micBusy=false,deaf=false,voiceNote='',signals=Promise.resolve(),rivalHere=false;
// Hai loa riêng cho hai đường tiếng, để đổi đường không phải giành nhau một loa.
const [speaker,relaySpeaker]=[0,1].map(()=>{const el=new Audio();el.autoplay=true;el.setAttribute('playsinline','');return el});
// Sau chừng này mà chưa nối thẳng được thì dùng đường dự phòng, trong lúc đó vẫn thử nối thẳng tiếp.
const DIRECT_WAIT=4000;
let callAt=0;
const voiceActive=()=>Boolean(mic||call);
const rtcSupported=Boolean(window.RTCPeerConnection&&navigator.mediaDevices?.getUserMedia);

// Mỗi lần gọi có mã riêng, nên tín hiệu của lần gọi cũ (tải lại trang, rớt mạng) không lẫn vào lần mới.
function newCall(remote=null){
  endCall();callAt=Date.now();setTimeout(()=>{updateRelay();updateVoiceButtons()},DIRECT_WAIT+50);
  const pc=new RTCPeerConnection({iceServers:ICE}),mine=call={pc,id:newId().slice(0,12),remote,making:false,ignoring:false,sender:null,polite:online.state.polite};
  const signal=data=>{if(call===mine)sendOnline({type:'rtc',data:{from:mine.id,to:mine.remote,...data}})};
  pc.onnegotiationneeded=async()=>{
    try{mine.making=true;await pc.setLocalDescription();signal({description:pc.localDescription})}
    catch{/* Cuộc gọi vừa đóng. */}finally{mine.making=false}
  };
  pc.onicecandidate=({candidate})=>{if(candidate)signal({candidate})};
  pc.ontrack=({track})=>{speaker.srcObject=new MediaStream([track]);playSpeaker(speaker)};
  pc.onconnectionstatechange=()=>{
    if(call!==mine)return;
    updateRelay();updateVoiceButtons();
  };
  if(mic)mine.sender=pc.addTrack(mic,new MediaStream([mic]));
  updateVoiceButtons();return mine;
}
function endCall(){
  const old=call;call=null;speaker.srcObject=null;
  if(old){old.pc.onconnectionstatechange=old.pc.onnegotiationneeded=old.pc.onicecandidate=old.pc.ontrack=null;old.pc.close()}
  updateRelay();
}
// Trình duyệt có thể chặn tự phát tiếng; khi đó chờ người chơi chạm vào trang.
function playSpeaker(el){
  el.muted=deaf;
  el.play().catch(()=>{if(el.srcObject)askTouch(()=>el.play().catch(()=>{}))});
}
function askTouch(then){
  voiceNote='Chạm vào trang để nghe đối thủ nói.';updateVoiceButtons();
  document.addEventListener('pointerdown',()=>{voiceNote='';then();updateVoiceButtons()},{once:true});
}
// Xử lý lần lượt từng tín hiệu, vì mỗi tín hiệu dựa trên kết quả của tín hiệu trước.
function voiceSignal(data){
  if(typeof data.sound==='string'){playRelay(data.sound);return}
  signals=signals.then(()=>takeSignal(data)).catch(()=>{/* Tín hiệu hỏng hoặc cuộc gọi vừa đóng. */})}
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

// ---- Đường dự phòng ----
// Tiếng được hạ xuống 16 kHz, nén mỗi mẫu còn 1 byte (mu-law, như điện thoại bàn) và gửi từng mẩu 0,1 giây qua kết nối của bàn.
const RELAY_RATE=16000,RELAY_CHUNK=1600;
// Hàm này chạy trong luồng âm thanh riêng nên phải tự đủ, không dùng được gì bên ngoài.
function relayWorklet(rate,chunk){
  registerProcessor('relay-mic',class extends AudioWorkletProcessor{
    constructor(){super();this.out=new Uint8Array(chunk);this.length=this.sum=this.count=this.phase=this.peak=0}
    process([input]){
      const data=input[0];if(!data)return true;
      for(const x of data){
        this.sum+=x;this.count++;this.phase+=rate/sampleRate;if(this.phase<1)continue;
        const v=Math.max(-1,Math.min(1,this.sum/this.count)),size=Math.abs(v);this.phase-=1;this.sum=this.count=0;this.peak=Math.max(this.peak,size);
        this.out[this.length++]=(v<0?128:0)|Math.round(Math.log1p(255*size)/Math.log(256)*127);
        if(this.length===chunk){this.port.postMessage({bytes:this.out.slice(),peak:this.peak});this.length=this.peak=0}
      }
      return true;
    }
  });
}
const MU_LAW=Float32Array.from({length:256},(_,i)=>(i&128?-1:1)*(256**((i&127)/127)-1)/255);
let relay=null,relayOut=null,relayModule=null;
const directVoice=()=>call?.pc.connectionState==='connected',relayTime=()=>Boolean(call)&&!directVoice()&&Date.now()-callAt>=DIRECT_WAIT;
// Bật hoặc tắt việc gửi tiếng qua máy chủ cho khớp với tình trạng hiện tại; gọi thừa cũng không sao.
function updateRelay(){
  const track=mic&&rivalHere&&relayTime()?mic:null;
  if(relay?.track===track||(!relay&&!track))return;
  if(relay){relay.source?.disconnect();if(relay.node){relay.node.port.onmessage=null;relay.node.disconnect()}relay=null}
  if(track)startRelay(relay={track}).catch(()=>{voiceNote='Trình duyệt này không gửi được tiếng. Hãy mở trang bằng Chrome hoặc Safari bản mới.';updateVoiceButtons()});
}
async function startRelay(mine){
  unlockAudio();
  if(!relayModule){
    const url=URL.createObjectURL(new Blob([`(${relayWorklet})(${RELAY_RATE},${RELAY_CHUNK})`],{type:'text/javascript'}));
    relayModule=audio.audioWorklet.addModule(url).finally(()=>URL.revokeObjectURL(url));relayModule.catch(()=>{relayModule=null});
  }
  await relayModule;if(relay!==mine)return;
  mine.source=audio.createMediaStreamSource(new MediaStream([mine.track]));mine.node=new AudioWorkletNode(audio,'relay-mic');
  let quiet=0;
  mine.node.port.onmessage=({data:{bytes,peak}})=>{
    quiet=peak<.006?quiet+1:0;
    // Im lặng lâu thì ngừng gửi cho đỡ tốn 4G; mạng đang nghẽn thì bỏ bớt tiếng để nước đánh không bị chậm theo.
    if(quiet>5||!connected()||online.socket.bufferedAmount>12000)return;
    sendOnline({type:'rtc',data:{sound:btoa(String.fromCharCode(...bytes))}});
  };
  // Nút này không phát ra tiếng, nối vào loa chỉ để trình duyệt chịu chạy nó.
  mine.source.connect(mine.node).connect(audio.destination);
}
function playRelay(text){
  if(!online?.state?.you||text.length>8000)return;
  if(!audio||audio.state!=='running'){if(!voiceNote)askTouch(()=>{});return}
  let bytes;try{bytes=atob(text)}catch{return}
  if(!bytes.length)return;
  if(!relayOut){relayOut={to:audio.createMediaStreamDestination(),next:0};relaySpeaker.srcObject=relayOut.to.stream;playSpeaker(relaySpeaker)}
  const now=audio.currentTime;
  // Chờ sẵn một chút để mạng chập chờn không làm đứt tiếng; dồn lại quá lâu thì bỏ bớt cho khỏi trễ.
  if(relayOut.next<now)relayOut.next=now+.15;
  if(relayOut.next>now+.7)return;
  const buffer=audio.createBuffer(1,bytes.length,RELAY_RATE),data=buffer.getChannelData(0),source=audio.createBufferSource();
  for(let i=0;i<data.length;i++)data[i]=MU_LAW[bytes.charCodeAt(i)];
  source.buffer=buffer;source.connect(relayOut.to);source.start(relayOut.next);relayOut.next+=buffer.duration;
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
    updateRelay();
  }catch(error){
    voiceNote=error.name==='NotAllowedError'?'Mic đang bị chặn. Mở phần quyền của trang trên trình duyệt để cho phép.':error.name==='NotFoundError'?'Máy này không có mic.':'Không mở được mic, có thể ứng dụng khác đang dùng.';
  }finally{micBusy=false;updateVoiceButtons()}
}
// Tắt mic là nhả hẳn thiết bị, đèn báo mic trên máy cũng tắt; vẫn nghe được đối thủ.
function closeMic(){
  if(!mic)return;
  const track=mic;mic=null;track.stop();call?.sender?.replaceTrack(null).catch(()=>{});updateRelay();
  sendOnline({type:'voice',on:false});updateVoiceButtons();
}
function stopVoice(){closeMic();endCall();rivalHere=false;voiceNote=''}
// Gọi mỗi khi có trạng thái bàn mới: đối thủ rời đi thì đóng cuộc gọi, vào lại thì gọi lại nếu mình đang bật mic.
function voiceState(){
  const {state}=online,here=Boolean(state.you)&&state.players[rivalSide()]==='here';
  if(here===rivalHere)return;
  rivalHere=here;if(!here)endCall();else if(mic)newCall();
  updateVoiceButtons();
}
function voiceRejoined(){if(mic)sendOnline({type:'voice',on:true})}
function updateVoiceButtons(){
  if(!online)return;
  const {state}=online,can=Boolean(state?.you)&&connected(),rivalOn=Boolean(state&&state.you&&state.voice[rivalSide()]);
  $('#online-mic').disabled=!can||micBusy;$('#online-mic').classList.toggle('live',Boolean(mic));$('#online-mic').setAttribute('aria-pressed',Boolean(mic));
  $('#online-mic-label').textContent=mic?'Tắt mic':'Bật mic';
  $('#chat-deaf').hidden=!rivalOn;$('#chat-deaf').textContent=deaf?'Nghe đối thủ':'Tắt tiếng đối thủ';$('#chat-deaf').setAttribute('aria-pressed',deaf);
  const joined=directVoice()||relayTime();
  $('#voice-note').textContent=voiceNote||(rivalOn||mic?(!joined?(rivalHere?'Đang nối tiếng…':'Mic đang bật, chờ đối thủ vào bàn.'):rivalOn&&mic?'Hai bên đang nói chuyện.':mic?'Đối thủ nghe được bạn.':deaf?'Đã tắt tiếng đối thủ.':'Đang nghe đối thủ nói.'):'');
}
$('#online-mic').onclick=()=>mic?closeMic():openMic();
$('#chat-deaf').onclick=()=>{deaf=!deaf;speaker.muted=relaySpeaker.muted=deaf;updateVoiceButtons()};

// Mở bằng link mời thì vào bàn luôn; lần đầu thì hỏi tên xong mới vào.
{
  const code=new URLSearchParams(location.search).get('ban')?.toUpperCase();
  if(code&&BAN.test(code)&&onlineServer){if($('#ask').open)$('#ask').addEventListener('close',()=>openTable(code),{once:true});else openTable(code)}
}
