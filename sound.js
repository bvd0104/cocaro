// Âm thanh tạo trực tiếp bằng Web Audio nên không cần tải file.
let audio=null,soundOn=true;
// Đầu ra chung: thêm độ vang căn phòng nhỏ và bộ nén để nhiều tiếng chồng nhau không bị vỡ.
let mixer=null;
function getMixer(){
  if(mixer?.context===audio)return mixer;
  const input=audio.createGain(),limiter=audio.createDynamicsCompressor(),room=audio.createConvolver(),wet=audio.createGain(),output=audio.createGain(),softClip=audio.createWaveShaper();
  room.buffer=renderBuffer(.45,(t,noise)=>noise*Math.exp(-t*13)*.5,2);
  limiter.threshold.value=-9;limiter.ratio.value=12;limiter.attack.value=.004;wet.gain.value=.22;output.gain.value=.5;
  // Bo tròn đỉnh sóng thay vì cắt cụt, nên tiếng dập mạnh vẫn dày mà không rè.
  softClip.curve=Float32Array.from({length:1025},(_,i)=>Math.tanh((i/512-1)*1.5)*1.03);
  input.connect(limiter);input.connect(room).connect(wet).connect(limiter);limiter.connect(output).connect(softClip).connect(audio.destination);
  return mixer={context:audio,input,buffers:new Map()};
}
function renderBuffer(seconds,sample,channels=1){
  const rate=audio.sampleRate,buffer=audio.createBuffer(channels,Math.ceil(rate*seconds),rate);
  for(let c=0;c<channels;c++){const data=buffer.getChannelData(c);for(let i=0;i<data.length;i++)data[i]=sample(i/rate,Math.random()*2-1)}
  return buffer;
}
// Mỗi chất liệu chỉ dựng một lần; khi phát thì đổi nhẹ cao độ và độ mạnh để không tiếng nào giống hệt tiếng nào.
function playBuffer(name,render,{volume=1,rate=1,delay=0,vary=.05}={}){
  const {input,buffers}=getMixer();if(!buffers.has(name))buffers.set(name,render());
  const source=audio.createBufferSource(),gain=audio.createGain();
  source.buffer=buffers.get(name);source.playbackRate.value=rate*(1+(Math.random()*2-1)*vary);
  gain.gain.value=volume*(1-Math.random()*vary*2);
  source.connect(gain).connect(input);source.start(audio.currentTime+delay);
}
// Cộng các dao động riêng [tần số, độ mạnh, tốc độ tắt]; tanh làm tiếng dập đanh hơn mà không vỡ.
const ring=(modes,t)=>modes.reduce((sum,[frequency,level,decay])=>sum+level*Math.sin(2*Math.PI*frequency*t)*Math.exp(-t*decay),0);
// Quân gỗ cứng: tắt rất nhanh nên nghe "cạch" chứ không ngân như chuông.
const PIECE_MODES=[[780,1,75],[1340,.8,105],[2150,.6,150],[3380,.4,210],[4900,.22,300]];
const wood=options=>playBuffer('wood',()=>renderBuffer(.12,(t,noise)=>Math.tanh((ring(PIECE_MODES,t)*.7+noise*.9*Math.exp(-t*650))*1.3)*.75),options);
// Mặt bàn gỗ dày: tiếng "cộp" trầm và chắc.
const BOARD_MODES=[[112,.8,24],[196,1,30],[273,.8,38],[388,.6,48],[561,.42,62],[815,.25,85]];
const boardThud=options=>playBuffer('board',()=>renderBuffer(.35,(t,noise)=>Math.tanh((ring(BOARD_MODES,t)*.75+noise*.35*Math.exp(-t*160))*1.4)*.8*(1-Math.exp(-t*3500))),options);
// Tiếng quân trượt trên mặt gỗ: nhiễu đã lọc bớt âm chói.
const scrape=options=>playBuffer('scrape',()=>{let smooth=0,slow=0;return renderBuffer(.16,(t,noise)=>{smooth+=(noise-smooth)*.35;slow+=(smooth-slow)*.05;return (smooth-slow)*Math.sin(Math.PI*t/.16)**2*(.75+.25*Math.sin(t*520))})},options);
const drum=options=>playBuffer('drum',()=>renderBuffer(.9,(t,noise)=>{
  const phase=2*Math.PI*(92*t+3.4*(1-Math.exp(-t*24)));
  return (Math.sin(phase)*Math.exp(-t*6.5)+.45*Math.sin(phase*1.59)*Math.exp(-t*11)+.25*Math.sin(phase*2.3)*Math.exp(-t*16)+noise*.4*Math.exp(-t*110))*.6;
}),options);
// Dây đàn gảy (Karplus-Strong): một nhịp nhiễu chạy vòng qua bộ lọc nên tắt dần giống dây thật.
function pluck(frequency,options){
  playBuffer(`pluck${frequency}`,()=>{
    const period=Math.round(audio.sampleRate/frequency),line=Float32Array.from({length:period},()=>Math.random()*2-1);let k=0;
    for(let n=0;n<2;n++)for(let i=0;i<period;i++)line[i]=(line[i]+line[(i+1)%period])/2;
    return renderBuffer(1.6,t=>{const value=line[k],next=(k+1)%period;line[k]=(value*.5+line[next]*.5)*.9965;k=next;return value*.9*Math.min(1,(1.6-t)*8)});
  },{vary:.002,...options});
}
// Đá va thành ly thủy tinh.
const ice=options=>playBuffer('ice',()=>renderBuffer(.3,(t,noise)=>ring([[2380,.5,26],[3710,.4,34],[5240,.22,48]],t)*.5+noise*.3*Math.exp(-t*900)),{vary:.12,...options});
// Rót trà: tiếng nước cao dần khi ly đầy lên.
const pour=options=>playBuffer('pour',()=>{let y1=0,y2=0;return renderBuffer(1.3,(t,noise)=>{
  const w=2*Math.PI*(700+t*900+Math.sin(t*61)*90)/audio.sampleRate,y=2*.985*Math.cos(w)*y1-.985*.985*y2+noise*.05;y2=y1;y1=y;
  return y*Math.min(1,t*9)*Math.min(1,(1.3-t)*6);
})},options);
// Nét bút trên giấy: nhiễu đã lọc, có hạt sần của mặt giấy.
const pen=options=>playBuffer('pen',()=>{let low=0,slow=0;return renderBuffer(.2,(t,noise)=>{low+=(noise-low)*.55;slow+=(low-slow)*.18;return (low-slow)*Math.sin(Math.PI*t/.2)**.7*(.7+.3*Math.sin(t*760))*1.1})},{vary:.1,...options});
const sounds={
  // X là hai nét gạch, O là một nét vòng dài.
  x:()=>{pen({volume:.8,rate:1.35});pen({volume:.95,rate:1.2,delay:.17});boardThud({volume:.22,delay:.02,rate:1.6})},
  o:()=>{pen({volume:.8,rate:.72});boardThud({volume:.22,delay:.02,rate:1.5})},
  sip:()=>{ice({volume:.6});ice({volume:.45,delay:.07,rate:1.15});ice({volume:.2,delay:.16,rate:.92})},
  refill:()=>{pour({volume:.26});ice({volume:.32,delay:.25});ice({volume:.25,delay:.6,rate:1.1});ice({volume:.3,delay:1.25,rate:1.2})},
  tick:()=>wood({volume:.3,rate:1.9}),
  message:()=>{pluck(784,{volume:.3});pluck(1047,{volume:.3,delay:.09})},
  tap:()=>wood({volume:.2,rate:1.3}),
  undo:()=>{scrape({volume:.6,rate:.85});scrape({volume:.5,rate:.95,delay:.12})},
  hint:()=>{boardThud({volume:.42,rate:1.5});boardThud({volume:.5,rate:1.7,delay:.13})},
  // Lật sang trang giấy mới.
  start:()=>{scrape({volume:.9,rate:.55});scrape({volume:.6,rate:.8,delay:.16});boardThud({volume:.35,delay:.3,rate:1.2})},
  win:()=>{
    let at=0;for(let n=0;n<7;n++){drum({volume:.25+n*.06,delay:at,rate:1.25});at+=.16-n*.012}
    drum({volume:1,delay:at+.05,rate:.95});[523,659,784,1047].forEach((f,n)=>pluck(f,{volume:.42,delay:at+.1+n*.09}));
  },
  lose:()=>{[0,.6].forEach((at,n)=>drum({volume:.7,delay:at,rate:.85-n*.07}));[330,262,220].forEach((f,n)=>pluck(f,{volume:.36,delay:.1+n*.5}))}
};
function playSound(name){if(soundOn&&audio)sounds[name]()}
// Trình duyệt chỉ cho phát tiếng sau khi người dùng chạm vào trang.
function unlockAudio(){
  const Context=window.AudioContext||window.webkitAudioContext;
  if(!audio&&Context){audio=new Context();getMixer()}
  if(audio&&audio.state!=='running')audio.resume();
}
for(const type of ['pointerdown','pointerup','click','keydown'])document.addEventListener(type,unlockAudio,true);
