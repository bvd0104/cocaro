// Chạy: node --test test/
import test from 'node:test';
import assert from 'node:assert/strict';
import '../replies.js';
const {answer,GREETING,HEARD,UNKNOWN}=globalThis.caroReplies();

test('máy đáp đúng ý, kể cả khi nghe nhầm dấu hoặc có lời chào đi kèm',()=>{
  for(const said of ['Xin chào','xin chao!','Chào bạn nhé','Hello','Alo'])assert.equal(answer(said),GREETING,said);
  assert.equal(answer('Bạn nghe rõ không?'),HEARD);
  assert.match(answer('Chào bạn, luật chơi thế nào?'),/năm quân/);
  assert.match(answer('Cảm ơn bạn'),/Không có gì/);
  assert.match(answer('Đánh ở đâu bây giờ'),/Gợi ý/);
  assert.match(answer('Bạn tên là gì'),/máy đánh cờ/);
});
test('chỉ so trọn từ, không hiểu thì gợi ý câu nói được',()=>{
  for(const said of ['nghỉ hè','trời hôm nay đẹp','','???'])assert.equal(answer(said),UNKNOWN,said);
});
