// Chạy: node --test test/
import test from 'node:test';
import assert from 'node:assert/strict';
import {parseEvent,summarize,ranking,handle,dayOf} from '../server/stats.mjs';
import {MemoryStore,localOrigin} from '../server/local.mjs';
const id=n=>String(n).padStart(32,'0'),now=Date.now();
const xWins=[0,100,1,102,2,104,3,106,4];
const event=(extra={})=>({type:'end',game:id(1),visitor:id(2),name:'An',level:2,side:1,moves:xWins,at:now,...extra});
const parse=extra=>parseEvent(JSON.stringify(event(extra)),now);

test('kết quả tính lại từ nước đi, không tin lời trang chơi',()=>{
  assert.equal(parse({result:'l'}).result,'w');
  assert.equal(parse({side:2}).result,'l');
  assert.equal(parse({moves:[0,100,1]}),null);
  // Mới 3 nước nên tới lượt O; O hết giờ thì X thắng.
  assert.equal(parse({moves:[0,100,1],timedOut:true}).result,'w');
  assert.equal(parse({type:'start'}).result,null);
});
test('bỏ tin sai dạng',()=>{
  for(const bad of [{game:'x'},{visitor:null},{level:9},{side:3},{moves:[0,0]},{moves:[-1]},{moves:'abc'},{type:'khac'}])assert.equal(parse(bad),null,JSON.stringify(bad));
  assert.equal(parseEvent('{',now),null);assert.equal(parseEvent('null',now),null);assert.equal(parseEvent('x'.repeat(5000),now),null);
});
test('ngày theo giờ Việt Nam, tên được làm sạch',()=>{
  assert.equal(dayOf(Date.parse('2026-12-30T17:30:00Z')),'2026-12-31');
  assert.equal(parse({name:'  <b>Bình\u0000   An dài quá mười sáu'}).name,'bBình An dài quá');
});
test('gộp theo ngày và theo người, ván bỏ dở không vào tỉ lệ thắng',()=>{
  const row=(day,visitor,result,count=1)=>({day,visitor:id(visitor),name:`N${visitor}`,level:2,result,count});
  const {days,people}=summarize([row('2026-12-30',1,'w'),row('2026-12-31',1,'l',2),row('2026-12-31',1,null),row('2026-12-31',2,'w',1)]);
  assert.deepEqual(days.map(d=>[d.day,d.people.length,d.done,d.rate,d.open]),[['2026-12-31',2,3,33,1],['2026-12-30',1,1,100,0]]);
  assert.deepEqual(people.map(p=>[p.name,p.days,p.w,p.done,p.rate]),[['N1',2,1,3,33],['N2',1,1,1,100]]);
});
test('xếp hạng công khai: theo số ván thắng, không lộ ngày chơi, ván bỏ dở, mã người chơi',()=>{
  const row=(visitor,result,count)=>({day:'2026-12-31',visitor:id(visitor),name:`N${visitor}`,level:4,result,count});
  const people=ranking([row(1,'w',2),row(1,'l',2),row(2,'w',2),row(3,'w',1),row(4,null,5)]);
  assert.deepEqual(people.map(p=>p.name),['N2','N1','N3']);
  assert.deepEqual(Object.keys(people[0]).sort(),['d','id','l','levels','name','rate','w']);
  assert.equal(people[0].id.length,6);
});
test('máy chủ: ghi, thay kết quả sau khi đi lại, chặn người lạ',async()=>{
  const options={store:new MemoryStore(),key:'bi-mat',origins:localOrigin};
  const send=(path,init={},origin='http://localhost:5500')=>handle(new Request(`http://x${path}`,{...init,headers:{Origin:origin,...init.headers}}),options);
  const post=extra=>send('/ghi',{method:'POST',body:JSON.stringify(event(extra))});
  const read=async()=>(await send('/thong-ke?ngay=7',{headers:{Authorization:'Bearer bi-mat'}})).json();
  assert.equal((await post({type:'start'})).status,200);
  assert.equal((await read()).days[0].open,1);
  await post({side:2});assert.equal((await read()).people[0].l,1);
  await post();const data=await read();
  assert.deepEqual([data.people.length,data.people[0].w,data.people[0].l,data.people[0].open],[1,1,0,0]);
  assert.ok(!JSON.stringify(data).includes(id(2)),'lộ mã người chơi');
  // Người khác không ghi đè được ván này.
  assert.equal((await post({visitor:id(3)})).status,403);
  assert.equal((await send('/thong-ke')).status,401);
  assert.equal((await (await send('/xep-hang?ngay=7')).json()).people[0].w,1);
  assert.equal((await send('/xep-hang',{},'https://trang-la.example')).status,403);
  assert.equal((await send('/thong-ke',{headers:{Authorization:'Bearer %'}})).status,401);
  options.key='mã có dấu 100%';
  assert.equal((await send('/thong-ke',{headers:{Authorization:`Bearer ${encodeURIComponent(options.key)}`}})).status,200);
  assert.equal((await send('/thong-ke',{headers:{Authorization:'Bearer sai'}})).status,401);
  assert.equal((await send('/ghi',{method:'POST',body:'{}'},'https://trang-la.example')).status,403);
  assert.equal((await send('/ghi',{method:'POST',body:'{}'})).status,400);
});
