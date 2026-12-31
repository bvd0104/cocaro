// Chạy: node --test test/
import test from 'node:test';
import assert from 'node:assert/strict';
import {Room,parseMessage} from '../server/room.mjs';
const id=n=>String(n).padStart(32,'0'),A=id(1),B=id(2),C=id(3);
function table({limit=0,side=1}={}){
  const room=new Room();assert.equal(room.enter({token:A,name:'An',create:{limit,side}},0),null);
  assert.equal(room.enter({token:B,name:'Bình'},0),null);return room;
}
const all=new Set([A,B]);

test('vào bàn: đủ hai người thì người sau là người xem',()=>{
  const room=table();room.enter({token:C,name:'C'},0);
  assert.deepEqual([room.seatOf(A),room.seatOf(B),room.seatOf(C)],[1,2,null]);
  assert.equal(new Room().enter({token:A},0),'missing');
  assert.equal(room.enter({token:C,create:{limit:0,side:1}},0),'exists');
  assert.equal(room.enter({token:'x'},0),'bad-request');
  room.act(C,{type:'move',at:5},0);room.act(C,{type:'resign'},0);
  assert.deepEqual([room.state.moves,room.state.result],[[],null]);
});
test('đúng lượt mới được đánh, thắng thì cộng tỉ số, chơi lại thì đổi bên',()=>{
  const room=table();
  room.act(B,{type:'move',at:3},0);room.act(A,{type:'move',at:-1},0);room.act(A,{type:'move',at:'7'},0);assert.deepEqual(room.state.moves,[]);
  [0,100,1,102,2,104,3,106,4].forEach((at,i)=>room.act(i%2?B:A,{type:'move',at},0));
  assert.deepEqual(room.state.result,{winner:1,reason:'line'});
  room.act(A,{type:'again'},0);room.act(B,{type:'again'},0);
  assert.deepEqual([room.seatOf(A),room.state.names,room.state.score,room.state.moves],[2,{1:'Bình',2:'An'},{1:0,2:1,d:0},[]]);
});
test('hết giờ, xin hòa, đầu hàng',()=>{
  const timed=table({limit:5});timed.act(A,{type:'move',at:1},1000);assert.equal(timed.deadline(),301000);
  timed.tick(301001);assert.deepEqual(timed.state.result,{winner:1,reason:'time'});
  const room=table();room.act(A,{type:'draw'},0);assert.equal(room.state.result,null);room.act(A,{type:'draw'},0);assert.equal(room.state.result,null);
  room.act(B,{type:'draw'},0);assert.deepEqual(room.state.result,{winner:0,reason:'draw'});
});
test('chat: làm sạch, giới hạn, chỉ hai người chơi đọc được',()=>{
  const room=table();room.enter({token:C},0);
  const {direct,quiet}=room.act(A,{type:'chat',text:`  chào\u0000\n bạn 👋 ${'x'.repeat(400)}`},1000);
  assert.ok(quiet);assert.deepEqual(direct.map(d=>[d.to,d.data.add.mine]),[[A,true],[B,false]]);
  assert.ok(direct[0].data.add.text.startsWith('chào bạn 👋 x'));assert.equal([...direct[0].data.add.text].length,200);
  assert.equal(room.act(A,{type:'chat',text:'nhanh quá'},1100).direct.length,0);
  assert.equal(room.act(B,{type:'chat',text:'   '},5000).direct.length,0);
  assert.equal(room.act(C,{type:'chat',text:'xen vào'},5000).direct.length,0);
  assert.equal(room.chatFor(B).list.length,1);assert.equal(room.chatFor(C).list.length,0);
  for(let i=0;i<80;i++)room.act(B,{type:'chat',text:`${i}`},10000+i*1000);
  assert.equal(room.chatFor(A).list.length,50);
});
test('mic: chỉ chuyển cho đối thủ, tắt khi mất kết nối, không lộ mã riêng',()=>{
  const room=table();room.enter({token:C},0);
  assert.deepEqual(room.act(A,{type:'rtc',data:{x:1}},0).direct,[{to:B,data:{type:'rtc',data:{x:1}}}]);
  assert.equal(room.act(C,{type:'rtc',data:{x:1}},0).direct.length,0);
  room.act(A,{type:'voice',on:true},0);room.act(A,{type:'voice',on:true},0);
  const view=room.view(B,all);assert.deepEqual(view.voice,{1:true,2:false});
  assert.notEqual(room.view(A,all).polite,view.polite);
  for(const t of [A,B,C])assert.ok(!JSON.stringify(room.view(B,all)).includes(t));
  room.leave(A);assert.deepEqual(room.view(B,all).voice,{1:false,2:false});
});
test('thống kê: mỗi ván xong ghi một lần cho mỗi người, đổi bên vẫn đúng người',()=>{
  const room=new Room(),V=id(8),W=id(9);
  room.enter({token:A,name:'An',visitor:V,create:{limit:0,side:1}},0);room.enter({token:B,name:'Bình',visitor:W},0);
  room.act(A,{type:'resign'},0);assert.deepEqual(room.takeReport(0),[],'chưa đánh thì không tính');
  for(const t of [A,B])room.act(t,{type:'again'},0);
  // Bình cầm X.
  room.act(B,{type:'move',at:0},0);room.act(A,{type:'move',at:1},0);assert.deepEqual(room.takeReport(0),[]);
  room.act(A,{type:'resign'},0);
  const rows=room.takeReport(0);
  assert.deepEqual(rows.map(r=>[r.visitor,r.name,r.result,r.level,r.moves]),[[W,'Bình','w',4,2],[V,'An','l',4,2]]);
  assert.ok(rows.every(r=>/^[0-9a-f]{32}$/.test(r.game))&&rows[0].game!==rows[1].game);
  assert.deepEqual(room.takeReport(0),[]);
  for(const v of [V,W])assert.ok(!JSON.stringify(room.view(A,all)).includes(v),'lộ mã khách');
  // Trang bản cũ không gửi mã khách thì bỏ qua, không lỗi.
  const old=table();old.act(A,{type:'move',at:0},0);old.act(B,{type:'move',at:1},0);old.act(A,{type:'resign'},0);assert.deepEqual(old.takeReport(0),[]);
});
test('bỏ tin quá dài',()=>{
  assert.equal(parseMessage(JSON.stringify({type:'chat',text:'x'.repeat(2000)})),null);
  assert.ok(parseMessage(JSON.stringify({type:'rtc',data:'x'.repeat(9000)})));
  assert.equal(parseMessage(JSON.stringify({type:'rtc',data:'x'.repeat(30000)})),null);
  assert.equal(parseMessage('[]'),null);
});
