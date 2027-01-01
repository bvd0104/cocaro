// Nói chuyện với máy khi chơi một mình: nghe qua mic, đáp bằng chữ và giọng nói. Câu đáp nằm ở replies.js.
// Trình duyệt nhận ra được lời nói thì đáp theo nội dung (Chrome và Safari có thể gửi tiếng tới Google, Apple để đổi ra chữ).
// Không nhận ra được thì chỉ nghe xem có tiếng hay không; tiếng khi đó không rời khỏi máy.
const replies=caroReplies(),SpeechRecognizer=window.SpeechRecognition||window.webkitSpeechRecognition;
const TALK_IDLE=3;
let talk=null,talkVoiceNoted=false,wordsWork=Boolean(SpeechRecognizer);
const pauseFor=ms=>new Promise(done=>setTimeout(done,ms));
function showMyBubble(text){
  const el=$('#my-bubble');clearTimeout(el.timer);el.textContent=text;el.hidden=!text;
  if(text)el.timer=setTimeout(()=>{el.hidden=true},6000);
}
function updateTalkButton(){
  const el=$('#talk');el.classList.toggle('live',Boolean(talk));el.setAttribute('aria-pressed',Boolean(talk));
  $('#talk-label').textContent=talk?'Tắt mic':'Nói chuyện';if(!talk)el.style.removeProperty('--level');
}
const vietnameseVoice=()=>window.speechSynthesis?.getVoices().find(v=>/^vi\b/i.test(v.lang.replace('_','-')));
window.speechSynthesis?.getVoices();
// Đọc thành tiếng nếu có giọng tiếng Việt; trả về null nếu không đọc được.
function sayAloud(text){
  const voice=soundOn&&vietnameseVoice();if(!voice)return null;
  const line=new SpeechSynthesisUtterance(text);line.voice=voice;line.lang=voice.lang;speechSynthesis.cancel();
  // Có trình duyệt quên báo đọc xong, nên chỉ chờ tới một lúc.
  return Promise.race([new Promise(done=>{line.onend=line.onerror=done;speechSynthesis.speak(line)}),pauseFor(2500+text.length*110)]);
}
// Đọc xong mới trả về, để mic không nghe lại chính giọng của máy.
async function speak(text){
  const saying=sayAloud(text);showBubble(text,Boolean(saying));
  if(!saying){
    if(soundOn&&!talkVoiceNoted){talkVoiceNoted=true;showMyBubble('Trình duyệt này chưa có giọng đọc tiếng Việt nên máy đáp bằng chữ.')}
    await pauseFor(900);return;
  }
  await saying;await pauseFor(250);
}
// Nghe một câu bằng bộ nhận dạng của trình duyệt. Trả về chữ nghe được, '' là không nghe thấy gì, hoặc ném mã lỗi.
function hearWords(mine){
  return new Promise((done,fail)=>{
    const ear=mine.ear=new SpeechRecognizer();let heard='',problem='';
    ear.lang='vi-VN';ear.interimResults=true;
    ear.onresult=({results})=>{heard=[...results].map(r=>r[0].transcript).join(' ').trim();if(talk===mine)showMyBubble(heard)};
    ear.onerror=({error})=>{problem=error};
    ear.onend=()=>{mine.ear=null;if(heard||['','no-speech','aborted'].includes(problem))done(heard);else fail(problem)};
    try{ear.start()}catch{fail('start')}
  });
}
// Nghe bằng độ to của tiếng: trả về true khi có người nói xong một câu, false khi im lặng quá lâu.
async function hearVolume(mine){
  if(!mine.stream){
    const stream=await navigator.mediaDevices.getUserMedia({audio:{echoCancellation:true,noiseSuppression:true}});
    if(talk!==mine){stream.getTracks().forEach(t=>t.stop());return false}
    unlockAudio();mine.stream=stream;mine.source=audio.createMediaStreamSource(stream);mine.meter=audio.createAnalyser();mine.source.connect(mine.meter);
  }
  const data=new Float32Array(mine.meter.fftSize),began=Date.now();let noise=.01,loud=0,last=0;
  while(talk===mine){
    mine.meter.getFloatTimeDomainData(data);const level=Math.sqrt(data.reduce((sum,x)=>sum+x*x,0)/data.length);
    $('#talk').style.setProperty('--level',Math.min(1,level*8).toFixed(2));
    if(level>Math.max(.015,noise*3)){loud++;last=Date.now()}else if(!loud)noise=noise*.95+level*.05;
    if(loud&&Date.now()-last>800){if(loud>=4)return true;loud=0}
    // Tiếng ồn đều kéo dài không phải lời nói; coi đó là mức nền mới.
    if(loud>200){noise=level;loud=0}
    if(!loud&&Date.now()-began>12000)return false;
    await pauseFor(50);
  }
  return false;
}
const MIC_ERRORS={NotAllowedError:'Mic đang bị chặn. Mở phần quyền của trang trên trình duyệt để cho phép.',NotFoundError:'Máy này không có mic.'};
async function startTalk(){
  if(talk||online||duo)return;
  if(!wordsWork&&!navigator.mediaDevices?.getUserMedia){showMyBubble('Trình duyệt này không dùng được mic. Hãy mở trang bằng Chrome hoặc Safari.');return}
  const mine=talk={ear:null,stream:null};updateTalkButton();showMyBubble('');
  let idle=0,count=0,note='';
  try{
    // Chào ngay lúc bấm nút, vì trình duyệt chỉ cho đọc thành tiếng sau một cú chạm.
    await speak(replies.GREETING);
    while(talk===mine){
      let reply='';
      if(wordsWork){
        try{const said=await hearWords(mine);if(said)reply=replies.answer(said)}
        catch(problem){
          if(problem==='not-allowed'){note=MIC_ERRORS.NotAllowedError;break}
          if(problem==='audio-capture'){note=MIC_ERRORS.NotFoundError;break}
          // Bộ nhận dạng không chạy ở trình duyệt này (hoặc mất mạng): chuyển sang chỉ nghe tiếng.
          wordsWork=false;continue;
        }
      }else if(await hearVolume(mine)){showMyBubble('(Máy nghe thấy tiếng bạn)');reply=[replies.HEARD,replies.GREETING,'Mình đang nghe đây, bạn đánh tiếp đi nhé.'][count++%3]}
      if(talk!==mine)return;
      if(reply){idle=0;await speak(reply)}
      else if(++idle>=TALK_IDLE){note='Mic đã tự tắt vì không nghe thấy gì.';break}
    }
  }catch(error){note=MIC_ERRORS[error?.name]||'Không mở được mic, có thể ứng dụng khác đang dùng.'}
  if(talk===mine){stopTalk();if(note)showMyBubble(note)}
}
function stopTalk(){
  if(!talk)return;
  const {ear,stream,source}=talk;talk=null;
  try{ear?.abort()}catch{/* Đã dừng rồi. */}
  source?.disconnect();stream?.getTracks().forEach(t=>t.stop());window.speechSynthesis?.cancel();
  showMyBubble('');updateTalkButton();
}

// ---- Giục đi nhanh khi chơi với máy ----
const HURRY='Đi nhanh lên, suy nghĩ lâu thế!',HURRY_AFTER=20000,HURRY_TIMES=2;
// machine=true là bạn giục máy, false là máy giục bạn. Đang bật mic thì chỉ hiện chữ, kẻo mic nghe lại chính câu đó.
function nudge(machine){
  if(machine){showMyBubble(HURRY);playSound('message');return}
  showBubble(HURRY,Boolean(!talk&&sayAloud(HURRY)));
}
let waitKey='',waited=0,nudged=0;
setInterval(()=>{
  // Chỉ tính lúc người chơi thật sự đang nhìn bàn cờ: không tính khi mở bảng khác, rời trang, hay ván mới bắt đầu.
  const key=`${gameId}:${moves.length}`,busy=document.hidden||online||duo||ended()||thinking||!playerTurn()||moves.length<2||document.querySelector('dialog[open]')||$('#panel').classList.contains('open');
  if(key!==waitKey){waitKey=key;waited=nudged=0}
  if(busy)return;
  waited+=1000;
  if(waited>=HURRY_AFTER*(nudged+1)&&nudged<HURRY_TIMES){nudged++;nudge(false)}
},1000);

$('#talk').onclick=()=>talk?stopTalk():startTalk();
document.addEventListener('visibilitychange',()=>{if(document.hidden)stopTalk()});
