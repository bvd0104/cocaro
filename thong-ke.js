// Bảng "Lịch sử và xếp hạng": lịch sử của máy này (game.js) và xếp hạng thì ai cũng xem được, thống kê theo ngày dành cho chủ trang có mã. Mở từ nút trong Tùy chọn hoặc địa chỉ có đuôi #thong-ke.
// Tên do người chơi tự đặt nên luôn ghi bằng textContent, không ghép vào HTML.
{
  const KEY='co-caro-ma-thong-ke',box=$('#players'),note=$('#players-note');
  let range=30,key='',asked=0;
  // Mã chỉ nhớ tới khi đóng tab.
  try{key=sessionStorage.getItem(KEY)||''}catch{/* Bị chặn thì mỗi lần mở phải nhập lại. */}
  const remember=value=>{key=value;try{if(value)sessionStorage.setItem(KEY,value);else sessionStorage.removeItem(KEY)}catch{/* Không nhớ được thì thôi. */}};
  function make(tag,text,className){const el=document.createElement(tag);if(text!==undefined)el.textContent=text;if(className)el.className=className;return el}
  const percent=x=>x.rate===null?'–':`${x.rate}%`,showDay=day=>day.split('-').reverse().join('/');
  // Xếp theo số ván thắng, bằng nhau thì tới tỉ lệ thắng.
  const byRank=(a,b)=>b.w-a.w||(b.rate??-1)-(a.rate??-1)||b.done-a.done;
  // full là bảng của chủ trang, có thêm ván bỏ dở.
  function table(people,{full=false,withDays=false}={}){
    const el=make('table'),head=make('tr'),body=make('tbody'),top=make('thead');
    for(const title of ['Tên','Thắng','Thua','Hòa','Tỉ lệ',...(full?['Bỏ dở']:[]),...(withDays?['Số ngày']:[]),'Dễ','Vừa','Khó','Online'])head.append(make('th',title));
    for(const [i,p] of [...people].sort(byRank).entries()){
      const row=make('tr'),name=make('td',`${i+1}. ${p.name||'Khách'} `),me=visitor.startsWith(p.id);
      name.append(make('small',me?'(bạn)':p.id));row.classList.toggle('me',me);row.append(name);
      for(const v of [p.w,p.l,p.d])row.append(make('td',v));
      row.append(make('td',percent(p),'rate'));
      if(full)row.append(make('td',p.open));
      if(withDays)row.append(make('td',p.days));
      for(const l of [1,2,3,4])row.append(make('td',p.levels[l]?.[1]?p.levels[l].join('/'):'–'));
      body.append(row);
    }
    top.append(head);el.append(top,body);return el;
  }
  function showPeople(people,options){
    $('#players-people').replaceChildren(table(people,options));$('#players-report').hidden=!people.length;
    note.textContent=people.length?`${people.length} người trong ${range} ngày qua. Cột Dễ, Vừa, Khó, Online là số ván thắng trên số ván đã xong.`:`Chưa có ai chơi trong ${range} ngày qua.`;
  }
  function show({days,people,today}){
    $('#players-days').replaceChildren(...days.map((d,i)=>{
      const item=make('details',undefined,'day'),line=make('summary'),wrap=make('div',undefined,'wrap');item.open=i===0;
      line.append(make('b',d.day===today?'Hôm nay':showDay(d.day)),make('span',`${d.people.length} người chơi`),make('span',`${d.done} ván xong`),make('span',`${d.open} ván bỏ dở`),make('span',`tỉ lệ thắng ${percent(d)}`));
      wrap.append(table(d.people,{full:true}));item.append(line,wrap);return item;
    }));
    showPeople(people,{full:true,withDays:true});
  }
  // message là câu báo khi phải nhập lại mã.
  async function load(message='Chủ trang nhập mã để xem ai chơi từng ngày.'){
    const id=++asked;
    $('#players-login').hidden=Boolean(key);$('#players-logout').hidden=$('#players-days').hidden=!key;$('#players-owner').textContent=key?'':message;
    choose('[data-range]',d=>Number(d.range)===range);note.textContent='Đang tải…';
    try{
      // Mã có thể có dấu, mà header chỉ nhận ký tự ASCII.
      const response=await(key?fetch(`${statsServer}/thong-ke?ngay=${range}`,{headers:{Authorization:`Bearer ${encodeURIComponent(key)}`}}):fetch(`${statsServer}/xep-hang?ngay=${range}`));
      if(id!==asked)return;
      if(response.status===401){remember('');load('Mã không đúng.');return}
      if(!response.ok)throw Error();
      const data=await response.json();if(id===asked)(data.days?show(data):showPeople(data.people));
    }catch{if(id===asked){$('#players-report').hidden=true;note.textContent='Không nối được máy chủ thống kê, thử lại sau.'}}
  }
  function open(){
    if(box.open)return;
    togglePanel(false);if($('#ask').open)$('#ask').close();showHistory();box.showModal();
    $('#ranking').hidden=!statsServer;if(statsServer)load();
  }
  $('#open-stats').onclick=open;$('#players-close').onclick=()=>box.close();
  $('#players-login').onsubmit=event=>{event.preventDefault();remember($('#players-key').value);$('#players-key').value='';load()};
  $('#players-logout').onclick=()=>{remember('');load()};
  onChoice('range',value=>{range=Number(value);load()});
  if(location.hash==='#thong-ke')open();
}
