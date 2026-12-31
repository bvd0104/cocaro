// Chạy: node --test test/
import test from 'node:test';
import assert from 'node:assert/strict';
import '../rules.js';
const rules=globalThis.caroRules(),{SIZE,CELLS,winningLine,outcome,notation}=rules;

// Đặt một chuỗi ký tự lên bàn từ (row, col) theo hướng (dr, dc); xét thắng tại quân X đầu tiên.
function wins(text,{row=7,col=3,dr=0,dc=1,player=1}={}){
  const board=new Uint8Array(CELLS);let at=-1;
  [...text].forEach((ch,i)=>{const index=(row+dr*i)*SIZE+col+dc*i;board[index]={X:1,O:2}[ch]||0;if(board[index]===player&&at<0)at=index});
  return winningLine(board,at)?.length||0;
}

test('đủ 5 quân liền là thắng ở cả bốn hướng',()=>{
  for(const [dr,dc,col] of [[0,1,3],[1,0,3],[1,1,3],[1,-1,10]])assert.equal(wins('XXXXX',{row:3,col,dr,dc}),5);
  assert.equal(wins('XXXX'),0);
  assert.equal(wins('XX_XXX'),0);
});
test('bị chặn hai đầu thì chưa thắng, chặn một đầu vẫn thắng',()=>{
  assert.equal(wins('OXXXXXO'),0);
  assert.equal(wins('OXXXXX_'),5);
  assert.equal(wins('_XXXXXO'),5);
  assert.equal(wins('XOOOOOX',{player:2}),0);
  assert.equal(wins('OXXXXXXO'),0);
  assert.equal(wins('OXXXXXX_'),6);
});
test('chặn cách một ô không tính là chặn sát',()=>assert.equal(wins('O_XXXXXO'),5));
test('mép bàn không tính là chặn',()=>{
  assert.equal(wins('XXXXXO',{col:0}),5);
  assert.equal(wins('OXXXXX',{col:9}),5);
});
test('không nối vòng từ cuối hàng này sang đầu hàng sau',()=>{
  const board=new Uint8Array(CELLS);for(const i of [12,13,14,15,16])board[i]=1;
  assert.equal(winningLine(board,14),null);
});
test('kết quả ván và tên ô',()=>{
  assert.equal(outcome([]),null);
  assert.equal(outcome([0,100,1,101,2,102,3,103]),null);
  assert.deepEqual(outcome([0,100,1,102,2,104,3,106,4]).winner,1);
  assert.deepEqual([notation(0),notation(112),notation(224)],['A15','H8','O1']);
});
