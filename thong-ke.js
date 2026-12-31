// Trang xem thống kê dành cho chủ trang. Tên do người chơi tự đặt nên luôn ghi bằng textContent, không ghép vào HTML.
// STATS_SERVER phải giống trong report.js.
const STATS_SERVER='https://co-caro-thong-ke.bvd0104.workers.dev';
const server=['localhost','127.0.0.1'].includes(location.hostname)?'http://127.0.0.1:8788':STATS_SERVER;
const $=s=>document.querySelector(s),KEY='co-caro-ma-thong-ke';
let range=30,key='';
try{key=sessionStorage.getItem(KEY)||''}catch{/* Bị chặn thì mỗi lần mở phải nhập lại. */}
const remember=value=>{key=value;try{if(value)sessionStorage.setItem(KEY,value);else sessionStorage.removeItem(KEY)}catch{/* Không nhớ được thì thôi. */}};
function make(tag,text,className){const el=document.createElement(tag);if(text!==undefined)el.textContent=text;if(className)el.className=className;return el}
const percent=x=>x.rate===null?'–':`${x.rate}%`,showDay=day=>day.split('-').reverse().join('/');
function table(people,withDays){
  const el=make('table'),head=make('tr'),body=make('tbody'),top=make('thead');
  for(const title of ['Tên','Tỉ lệ thắng',...(withDays?['Số ngày']:[]),'Đã xong','Thắng','Thua','Hòa','Bỏ dở','Dễ','Vừa','Khó'])head.append(make('th',title));
  for(const p of people){
    const row=make('tr'),name=make('td',`${p.name||'Khách'} `);name.append(make('small',p.id));row.append(name,make('td',percent(p),'rate'));
    if(withDays)row.append(make('td',p.days));
    for(const v of [p.done,p.w,p.l,p.d])row.append(make('td',v));
    row.append(make('td',p.open));
    for(const l of [1,2,3])row.append(make('td',p.levels[l][1]?p.levels[l].join('/'):'–'));
    body.append(row);
  }
  top.append(head);el.append(top,body);return el;
}
function show({days,people,today}){
  $('#days').replaceChildren(...days.map((d,i)=>{
    const box=make('details',undefined,'day'),line=make('summary'),wrap=make('div',undefined,'wrap');box.open=i===0;
    line.append(make('b',d.day===today?'Hôm nay':showDay(d.day)),make('span',`${d.people.length} người chơi`),make('span',`${d.done} ván xong`),make('span',`${d.open} ván bỏ dở`),make('span',`tỉ lệ thắng ${percent(d)}`));
    wrap.append(table(d.people));box.append(line,wrap);return box;
  }));
  $('#people').replaceChildren(table(people,true));
  $('#report').hidden=!days.length;
  $('#note').textContent=days.length?`${people.length} người trong ${range} ngày qua. Cột Dễ, Vừa, Khó là số ván thắng trên số ván đã xong.`:`Chưa có ai chơi trong ${range} ngày qua.`;
}
async function load(){
  $('#login').hidden=Boolean(key);$('#bar').hidden=!key;
  if(!server){$('#note').textContent='Máy chủ thống kê chưa được bật.';return}
  if(!key){$('#report').hidden=true;return}
  document.querySelectorAll('[data-range]').forEach(el=>{const on=Number(el.dataset.range)===range;el.classList.toggle('primary',on);el.setAttribute('aria-pressed',on)});
  $('#note').textContent='Đang tải…';
  try{
    const response=await fetch(`${server}/thong-ke?ngay=${range}`,{headers:{Authorization:`Bearer ${key}`}});
    if(response.status===401){remember('');load();$('#note').textContent='Mã không đúng.';return}
    if(!response.ok)throw Error();
    show(await response.json());
  }catch{$('#note').textContent='Không nối được máy chủ thống kê, thử lại sau.'}
}
$('#login').onsubmit=event=>{event.preventDefault();remember($('#key').value);$('#key').value='';load()};
$('#logout').onclick=()=>{remember('');$('#note').textContent='';load()};
document.querySelectorAll('[data-range]').forEach(el=>{el.onclick=()=>{range=Number(el.dataset.range);load()}});
load();
