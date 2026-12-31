// Máy chơi cờ caro. Cả hàm được gửi nguyên văn sang luồng tính riêng nên không được dùng biến bên ngoài, trừ tham số rules.
function caroAi(rules){
  const {SIZE,CELLS,DIRECTIONS,cellAt,winningLine,sideToMove}=rules;
  // Loại thế trên một hướng nếu đặt quân vào ô đang xét. OPEN4 là đối thủ chặn đâu cũng không kịp.
  const ONE=1,CLOSED2=2,OPEN2=3,CLOSED3=4,OPEN3=5,FOUR=6,OPEN4=7,FIVE=8;
  const WIN=1e6,TIMEOUT=Symbol('timeout');

  // ---- Nhận dạng thế ----
  // Mỗi khóa mô tả 10 ô quanh ô giữa (cách tối đa 5 ô về hai phía), 2 bit một ô: 0 trống, 1 quân mình, 2 quân đối thủ, 3 ngoài bàn.
  const known=new Uint8Array(1<<20);
  const digit=(key,k)=>key>>2*k&3;
  function isFive(key){
    let left=4,right=5;
    while(left>=0&&digit(key,left)===1)left--;
    while(right<10&&digit(key,right)===1)right++;
    return right-left>=5&&!(left>=0&&digit(key,left)===2&&right<10&&digit(key,right)===2);
  }
  function shape(key){
    if(!known[key])known[key]=findShape(key)+1;
    return known[key]-1;
  }
  function findShape(key){
    if(isFive(key))return FIVE;
    const wins=[];
    for(let k=1;k<9;k++)if(!digit(key,k)&&isFive(key|1<<2*k))wins.push(k);
    if(wins.length){
      // Có hai ô thắng vẫn chưa chắc: chặn một đầu có thể làm hỏng cả hai, vì bị chặn hai đầu thì không thắng.
      for(let k=0;k<10;k++)if(!digit(key,k)&&!wins.some(w=>w!==k&&isFive(key|2<<2*k|1<<2*w)))return FOUR;
      return OPEN4;
    }
    let best=0;
    for(let k=1;k<9;k++)if(!digit(key,k))best=Math.max(best,shape(key|1<<2*k));
    return best===OPEN4?OPEN3:best===FOUR?CLOSED3:best===OPEN3?OPEN2:best===CLOSED3?CLOSED2:best>=CLOSED2?ONE:0;
  }

  // ---- Bàn cờ, cập nhật dần theo từng quân ----
  // LINE[ô*40 + hướng*10 + vị trí] là ô ở vị trí đó, -1 là ngoài bàn.
  const LINE=new Int16Array(CELLS*40),emptyKeys=new Int32Array(CELLS*4);
  for(let at=0;at<CELLS;at++)DIRECTIONS.forEach(([dr,dc],d)=>{
    for(let k=0;k<10;k++){
      const step=k<5?k-5:k-4,to=cellAt(Math.floor(at/SIZE)+dr*step,at%SIZE+dc*step);
      LINE[at*40+d*10+k]=to;if(to<0)emptyKeys[at*4+d]|=3<<2*k;
    }
  });
  const random32=()=>Math.floor(Math.random()*2**32)|0;
  const zobrist=Array.from({length:3},()=>Array.from({length:2},()=>Int32Array.from({length:CELLS},random32)));
  const board=new Uint8Array(CELLS),keys=[null,emptyKeys.slice(),emptyKeys.slice()];
  let stack=[],hashA=0,hashB=0;
  function toggle(at,player,sign){
    const mine=keys[player],theirs=keys[3-player];
    for(let d=0;d<4;d++)for(let k=0;k<10;k++){
      const to=LINE[at*40+d*10+k];if(to<0)continue;
      // Nhìn từ ô kia thì ô này nằm ở phía đối xứng.
      const bit=sign*(1<<2*(9-k));mine[to*4+d]+=bit;theirs[to*4+d]+=2*bit;
    }
    hashA^=zobrist[player][0][at];hashB^=zobrist[player][1][at];
  }
  function place(at,player){board[at]=player;stack.push(at);toggle(at,player,1)}
  function takeBack(){const at=stack.pop();toggle(at,board[at],-1);board[at]=0}
  function load(moves){while(stack.length)takeBack();moves.forEach((at,i)=>place(at,i%2?2:1))}

  const shapeAt=(player,at,d)=>shape(keys[player][at*4+d]);
  function makesFive(player,at){
    for(let d=0;d<4;d++)if(shapeAt(player,at,d)===FIVE){
      // Khóa chỉ nhìn xa 5 ô, nên hàng dài hơn phải xét lại bằng luật thật.
      board[at]=player;const line=winningLine(board,at);board[at]=0;
      return Boolean(line);
    }
    return false;
  }
  function makesFour(player,at){for(let d=0;d<4;d++)if(shapeAt(player,at,d)>=FOUR)return true;return false}
  // Giá trị của việc đặt quân vào một ô trống. Từ SURE trở lên là chắc thắng nếu đối thủ không thắng ngay.
  const PLACE_VALUE=[0,2,8,40,45,260,300,0,0],SURE=1e5,INSTANT=1e6;
  function valueAt(player,at){
    let total=0,fours=0,threes=0,open=false,five=false;
    for(let d=0;d<4;d++){
      const s=shapeAt(player,at,d);total+=PLACE_VALUE[s];
      if(s===FIVE)five=true;else if(s===OPEN4)open=true;else if(s===FOUR)fours++;else if(s===OPEN3)threes++;
    }
    if(five&&makesFive(player,at))return INSTANT;
    if(open||fours>1)return SURE+total;
    if(fours&&threes)return total+8000;
    return threes>1?total+3000:total;
  }
  const STONE_VALUE=[0,1,4,13,13,45,55,150,150];
  function evaluate(player,bestMine){
    let total=0;
    for(const at of stack){
      const owner=board[at];let v=0;
      for(let d=0;d<4;d++)v+=STONE_VALUE[shapeAt(owner,at,d)];
      total+=owner===player?v:-v;
    }
    // Bên sắp đi được lợi một nhịp.
    return total+Math.min(bestMine,3000)*.25;
  }

  // Các ô trống cùng hàng với at, tính cả chính nó, trên những hướng mà player có thế từ mức least.
  function lineCells(player,at,least,firstOnly=false){
    const cells=new Set([at]);
    for(let d=0;d<4;d++)if(shapeAt(player,at,d)>=least){
      for(let k=0;k<10;k++){const to=LINE[at*40+d*10+k];if(to>=0&&!board[to])cells.add(to)}
      if(firstOnly)break;
    }
    return [...cells];
  }
  // Mọi nước của bên kia làm attacker không còn thắng ngay được: chặn đúng ô, hoặc chặn nốt đầu còn lại.
  function defences(attacker,fives){
    return lineCells(attacker,fives[0],FIVE,true).filter(at=>{
      place(at,3-attacker);const safe=fives.every(f=>f===at||!makesFive(attacker,f));takeBack();
      return safe;
    });
  }

  // ---- Tìm kiếm ----
  let deadline=Infinity,nodes=0;
  function countNode(){if((++nodes&127)===0&&performance.now()>deadline)throw TIMEOUT}
  // Liệt kê nước đáng xét. win là nước thắng chắc và số nước tới lúc thắng; forced là phải chặn hàng năm ngay.
  function generate(player,width){
    const rival=3-player,list=[],fives=[];let sure=-1,threat=-1,bestMine=0;
    for(let at=0;at<CELLS;at++){
      if(board[at])continue;
      const mine=valueAt(player,at);if(mine>=INSTANT)return{win:at,length:1};
      const theirs=valueAt(rival,at);
      if(theirs>=INSTANT)fives.push(at);
      if(mine>=SURE)sure=at;
      if(theirs>=SURE)threat=at;
      if(mine>bestMine)bestMine=mine;
      if(mine+theirs)list.push({at,score:mine*1.15+theirs});
    }
    const byScore=(a,b)=>b.score-a.score;
    if(fives.length){
      const allowed=new Set(defences(rival,fives));
      return{forced:true,lost:!allowed.size,block:fives[0],list:list.filter(m=>allowed.has(m.at)).sort(byScore)};
    }
    if(sure>=0)return{win:sure,length:3};
    // Đối thủ sắp có bốn thoáng: chỉ có thể chặn trên hàng đó hoặc tự đánh bốn để giành nhịp.
    if(threat>=0){
      const near=new Set(lineCells(rival,threat,FOUR));
      return{bestMine,list:list.filter(m=>near.has(m.at)||makesFour(player,m.at)).sort(byScore).slice(0,width+6)};
    }
    return{bestMine,list:list.sort(byScore).slice(0,width)};
  }

  // Bảng nhớ các thế đã tính, vì nhiều thứ tự đi khác nhau dẫn tới cùng một thế.
  const TABLE=1<<18,tableHash=new Int32Array(TABLE),tableScore=new Int32Array(TABLE),tableMove=new Int16Array(TABLE),tableDepth=new Int8Array(TABLE),tableKind=new Uint8Array(TABLE);
  const EXACT=1,LOWER=2,UPPER=3,isMate=v=>Math.abs(v)>WIN-1000;
  // Điểm tính theo bên player đang đi. ply là số nước tính từ gốc, để ưu tiên thắng sớm và thua muộn.
  function search(player,depth,alpha,beta,ply){
    countNode();
    const slot=hashA&TABLE-1,hit=tableKind[slot]&&tableHash[slot]===hashB;
    if(hit&&tableDepth[slot]>=depth){
      let v=tableScore[slot];if(isMate(v))v-=Math.sign(v)*ply;
      const kind=tableKind[slot];
      if(kind===EXACT||(kind===LOWER&&v>=beta)||(kind===UPPER&&v<=alpha))return v;
    }
    const found=generate(player,ply<3?16:11);
    if(found.win!==undefined)return WIN-ply-found.length;
    if(found.lost)return -(WIN-ply-2);
    if(!found.list.length)return 0;
    // Đang bị dọa thắng ngay thì phải tính tiếp, không được dừng ở đây mà chấm điểm.
    if(depth<=0&&!found.forced)return Math.round(evaluate(player,found.bestMine));
    const {list}=found;
    if(hit){const i=list.findIndex(m=>m.at===tableMove[slot]);if(i>0)list.unshift(...list.splice(i,1))}
    const next=found.forced?Math.max(depth,0):depth-1,floor=alpha;let best=-Infinity,bestAt=list[0].at;
    for(let i=0;i<list.length;i++){
      const {at}=list[i];place(at,player);
      // Nước đầu tính đủ, các nước sau chỉ dò xem có hơn không rồi mới tính lại.
      let v=i?-search(3-player,next,-alpha-1,-alpha,ply+1):-search(3-player,next,-beta,-alpha,ply+1);
      if(i&&v>alpha&&v<beta)v=-search(3-player,next,-beta,-alpha,ply+1);
      takeBack();
      if(v>best){best=v;bestAt=at}
      if(v>alpha)alpha=v;
      if(alpha>=beta)break;
    }
    tableHash[slot]=hashB;tableDepth[slot]=depth;tableMove[slot]=bestAt;
    tableScore[slot]=isMate(best)?best+Math.sign(best)*ply:best;
    tableKind[slot]=best<=floor?UPPER:best>=beta?LOWER:EXACT;
    return best;
  }

  // Tìm chuỗi thắng chỉ bằng các nước đánh bốn: đối thủ luôn bị ép chặn nên nhìn được rất xa. Trả về nước đầu, hoặc -1.
  let chainNodes=0;
  function fourChain(player,depth){
    if(--chainNodes<0)return -1;
    countNode();
    const rival=3-player,threats=[],fives=[];let sure=-1;
    for(let at=0;at<CELLS;at++){
      if(board[at])continue;
      const v=valueAt(player,at);if(v>=INSTANT)return at;
      if(makesFive(rival,at))fives.push(at);
      if(v>=SURE)sure=at;
      if(makesFour(player,at))threats.push({at,v});
    }
    if(sure>=0&&!fives.length)return sure;
    if(!depth)return -1;
    for(const {at} of threats.sort((a,b)=>b.v-a.v)){
      place(at,player);let wins=fives.every(f=>f===at||!makesFive(rival,f));
      if(wins){
        const mine=[];for(let i=0;i<CELLS;i++)if(!board[i]&&makesFive(player,i))mine.push(i);
        wins=mine.length>0&&defences(player,mine).every(reply=>{
          place(reply,rival);const goes=fourChain(player,depth-1)>=0;takeBack();return goes;
        });
      }
      takeBack();
      if(wins)return at;
    }
    return -1;
  }

  const pick=list=>list[Math.floor(Math.random()*list.length)];
  // Mức Dễ: chỉ nhìn một nước, chấm điểm có sai số và hay quên phòng thủ.
  function easyMove(player){
    const {win,length,forced,list,block}=generate(player,12);
    if(length===1)return win;
    if(forced)return list[0]?.at??block;
    const careless=Math.random()<.35,options=[];
    for(let at=0;at<CELLS;at++)if(!board[at]){
      const score=(valueAt(player,at)+valueAt(3-player,at)*(careless?.15:.9))*(.55+Math.random()*.9);
      if(score)options.push({at,score});
    }
    return options.sort((a,b)=>b.score-a.score)[0]?.at??board.indexOf(0);
  }
  const SETTINGS={2:{depth:4,time:900,margin:12,chain:0},3:{depth:14,time:2500,margin:4,chain:9}};
  // Chọn nước cho bên tới lượt. exact=true (gợi ý) thì luôn lấy nước tốt nhất, không chọn ngẫu nhiên.
  function chooseMove(moves,level,{time,exact=false}={}){
    if(moves.length>=CELLS)return null;
    load(moves);
    const player=sideToMove(moves),center=(CELLS-1)/2;
    if(!moves.length)return center;
    if(level===1)return easyMove(player);
    const setting=SETTINGS[level],began=performance.now(),limit=time||setting.time,depthBase=stack.length;
    tableKind.fill(0);deadline=Infinity;nodes=0;
    const found=generate(player,24);
    if(found.win!==undefined)return found.win;
    if(!found.list.length)return found.block??board.indexOf(0);
    if(found.list.length===1)return found.list[0].at;
    // Đầu ván chỉ đánh sát các quân đã có, vì điểm số lúc này chưa phân biệt được nước xa và nước gần.
    const opening=moves.length<6,beside=at=>moves.some(m=>Math.max(Math.abs(at%SIZE-m%SIZE),Math.abs(Math.floor(at/SIZE)-Math.floor(m/SIZE)))<2);
    const near=opening&&!found.forced?found.list.filter(m=>beside(m.at)):[];
    let roots=(near.length?near:found.list).map(m=>({at:m.at,score:0})),choices=[roots[0]];
    deadline=began+limit;
    const unwind=()=>{while(stack.length>depthBase)takeBack()};
    if(setting.chain){
      try{
        chainNodes=6000;const at=fourChain(player,setting.chain);if(at>=0)return at;
        // Bỏ những nước để đối thủ có chuỗi thắng; nước nào cũng thua thì giữ nguyên để chống đỡ lâu nhất.
        deadline=began+limit*.4;
        const safe=roots.filter(root=>{place(root.at,player);chainNodes=600;const lost=fourChain(3-player,6)>=0;takeBack();return !lost});
        if(safe.length){roots=safe;choices=[roots[0]]}
      }catch(e){if(e!==TIMEOUT)throw e;unwind()}
      deadline=began+limit;
    }
    // Đầu ván cho phép chọn giữa các nước gần ngang nhau để ván nào cũng khác.
    const margin=exact?0:opening?15:setting.margin;
    try{
      for(let depth=1;depth<=setting.depth&&roots.length>1;depth++){
        let best=-Infinity;const scored=[];
        for(const root of roots){
          const floor=best-margin;
          place(root.at,player);const v=-search(3-player,depth-1,-Infinity,-floor,1);takeBack();
          // Không vượt floor thì điểm chỉ là cận trên nên không đưa vào danh sách chọn.
          if(v>floor||!scored.length){scored.push(root);root.score=v;best=Math.max(best,v)}
        }
        const least=isMate(best)?best:best-margin;
        choices=scored.filter(x=>x.score>=least).sort((a,b)=>b.score-a.score);
        roots.splice(roots.indexOf(choices[0]),1);roots.unshift(choices[0]);
        if(isMate(best))break;
      }
    }catch(e){if(e!==TIMEOUT)throw e;unwind()}
    return pick(exact?choices.slice(0,1):choices).at;
  }
  return{chooseMove,shape,SHAPES:{ONE,CLOSED2,OPEN2,CLOSED3,OPEN3,FOUR,OPEN4,FIVE}};
}
globalThis.caroAi=caroAi;
