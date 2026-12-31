// Luật cờ caro, không đụng tới giao diện. Viết gọn trong một hàm để game.js gửi nguyên văn sang luồng tính của máy.
function caroRules(){
  // Bàn là mảng 225 ô đọc theo hàng: 0 là trống, 1 là X (đi trước), 2 là O.
  const SIZE=15,CELLS=SIZE*SIZE,DIRECTIONS=[[0,1],[1,0],[1,1],[1,-1]];
  const other=p=>3-p,sideToMove=moves=>moves.length%2?2:1;
  const cellAt=(r,c)=>r>=0&&r<SIZE&&c>=0&&c<SIZE?r*SIZE+c:-1;

  // Trả về các ô của hàng thắng đi qua quân ở index, hoặc null.
  // Đủ 5 quân liền trở lên là thắng, trừ khi cả hai đầu đều bị quân đối thủ chặn. Mép bàn không tính là chặn.
  function winningLine(board,index){
    const player=board[index];if(!player)return null;
    const r=Math.floor(index/SIZE),c=index%SIZE;
    for(const [dr,dc] of DIRECTIONS){
      const line=[index];let blocked=0;
      for(const sign of [1,-1])for(let k=1;;k++){
        const at=cellAt(r+dr*sign*k,c+dc*sign*k);
        if(at>=0&&board[at]===player){line.push(at);continue}
        if(at>=0&&board[at]===other(player))blocked++;
        break;
      }
      if(line.length>=5&&blocked<2)return line;
    }
    return null;
  }

  function boardFrom(moves){
    const board=new Uint8Array(CELLS);
    moves.forEach((index,i)=>{board[index]=i%2?2:1});
    return board;
  }
  // Kết quả của ván theo danh sách nước đi: null là chưa xong, winner 0 là hòa.
  function outcome(moves,board=boardFrom(moves)){
    if(!moves.length)return null;
    const last=moves[moves.length-1],line=winningLine(board,last);
    if(line)return{winner:board[last],line};
    return moves.length===CELLS?{winner:0,line:[]}:null;
  }
  // Tên ô: cột A đến O, hàng 1 ở dưới cùng.
  const notation=index=>String.fromCharCode(65+index%SIZE)+(SIZE-Math.floor(index/SIZE));
  return{SIZE,CELLS,DIRECTIONS,other,sideToMove,cellAt,winningLine,boardFrom,outcome,notation};
}
globalThis.caroRules=caroRules;
