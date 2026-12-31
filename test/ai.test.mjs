// Chạy: node --test test/
import test from 'node:test';
import assert from 'node:assert/strict';
import '../rules.js';
import '../ai.js';
const rules=globalThis.caroRules(),{SIZE,CELLS,boardFrom,winningLine,outcome}=rules;
const ai=globalThis.caroAi(rules),{shape,SHAPES}=ai;
const at=(r,c)=>r*SIZE+c;
// Ghép nước của X và O xen kẽ thành danh sách nước đi.
const interleave=(x,o)=>x.flatMap((m,i)=>o[i]===undefined?[m]:[m,o[i]]);
const seeded=n=>()=>(n=(n*1664525+1013904223)%4294967296)/4294967296;

// Chuỗi 11 ô, ô giữa (dấu *) là quân đang đặt; # là ngoài bàn.
function shapeOf(text){
  const cells=[...text];assert.equal(cells.length,11);assert.equal(cells[5],'*');cells.splice(5,1);
  return shape(cells.reduce((key,ch,k)=>key|{_:0,X:1,O:2,'#':3}[ch]<<2*k,0));
}
test('nhận dạng thế theo luật chặn hai đầu',()=>{
  const cases={
    '___XX*XX___':'FIVE','__OXX*XXO__':0,'#####*XXXXO':'FIVE',
    '___XX*X____':'OPEN4','__OXX*X____':'FOUR',
    // Bên phải bị chặn cách một ô: đối thủ chặn sát bên trái là hết thắng.
    '__OXX*X_O__':0,'___XX*X_O__':'FOUR',
    '____X*X____':'OPEN3','___OX*X____':'CLOSED3','___X_*X____':'OPEN3',
    '_____*X____':'OPEN2','__O__*__O__':0
  };
  for(const [text,name] of Object.entries(cases))assert.equal(shapeOf(text),name&&SHAPES[name],text);
});
test('có nước thắng thì đánh ngay, kể cả khi đang bị dọa',()=>{
  const moves=interleave([at(7,3),at(7,4),at(7,5),at(7,6)],[at(9,3),at(9,4),at(9,5),at(9,6)]);
  for(const level of [1,2,3]){
    const best=ai.chooseMove(moves,level,{time:300});
    assert.ok(outcome([...moves,best]),`mức ${level} đi ${best}`);
  }
});
test('chặn bốn của đối thủ, nước chặn nào cũng phải thật sự hết thắng',()=>{
  const moves=interleave([at(7,3),at(7,4),at(7,5),at(7,6)],[at(7,2),at(3,3),at(12,12)]);
  for(const level of [1,2,3]){
    const board=boardFrom([...moves,ai.chooseMove(moves,level,{time:300})]);
    for(let i=0;i<CELLS;i++)if(!board[i]){board[i]=1;assert.equal(winningLine(board,i),null,`mức ${level} để lọt ô ${i}`);board[i]=0}
  }
});
test('chặn ba thoáng ở mức Vừa và Khó',()=>{
  const moves=interleave([at(7,6),at(7,7),at(7,8)],[at(4,4),at(10,11)]);
  for(const level of [2,3]){
    const move=ai.chooseMove(moves,level,{time:500});
    assert.equal(Math.floor(move/SIZE),7,`mức ${level} đi ${move}`);
  }
});
test('mức Khó thấy chuỗi thắng bằng các nước đánh bốn',()=>{
  // Hàng ba bị chặn một đầu cắt cột ba bị chặn một đầu tại (7,7): đánh vào đó là hai bốn cùng lúc.
  const moves=interleave([at(7,4),at(7,5),at(7,6),at(4,7),at(5,7),at(6,7)],[at(7,3),at(3,7),at(12,1),at(12,4),at(13,9),at(11,12)]);
  assert.equal(ai.chooseMove(moves,3,{time:800}),at(7,7));
});
test('luôn trả về ô trống, đi được tới khi bàn đầy',()=>{
  const random=Math.random;Math.random=seeded(7);
  try{
    for(let game=0;game<30;game++){
      const moves=[];
      while(!outcome(moves)){
        const board=boardFrom(moves),move=ai.chooseMove(moves,1);
        assert.ok(Number.isInteger(move)&&board[move]===0,`ô ${move}`);moves.push(move);
      }
    }
    // Bàn chỉ còn một ô trống.
    const almost=[];for(let i=0;i<CELLS-1;i++)almost.push(i);
    for(const level of [1,2,3])assert.equal(ai.chooseMove(almost,level,{time:200}),CELLS-1);
  }finally{Math.random=random}
});
