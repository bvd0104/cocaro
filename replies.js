// Câu máy đáp khi người chơi nói vào mic. Chỉ so từ khóa ngay trên trang nên trả lời được vài câu đơn giản.
globalThis.caroReplies=()=>{
  // Bỏ dấu và dấu câu, vì máy nghe hay nhầm dấu; hai khoảng trắng ở đầu và cuối để so trọn từ.
  const plain=text=>` ${text.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/đ/g,'d').replace(/[^a-z0-9]+/g,' ').trim()} `;
  const GREETING='Chào bạn đã đến với trò chơi!',HEARD='Mình nghe thấy bạn rồi, mic hoạt động tốt.';
  const UNKNOWN='Mình chỉ biết vài câu thôi. Bạn thử nói xin chào, luật chơi hoặc cảm ơn nhé.';
  // Câu hỏi cụ thể đứng trước lời chào, để "chào bạn, luật chơi thế nào" được đáp đúng ý.
  const RULES=[
    [['nghe ro','nghe thay','nghe duoc','thu mic','test','mot hai ba','1 2 3','123'],HEARD],
    [['luat','cach choi','choi the nao','choi nhu the nao','choi sao','choi lam sao'],'Bạn xếp năm quân liền nhau là thắng, nhưng bị chặn cả hai đầu thì chưa tính.'],
    [['ten gi','ten la gi','ban la ai','may la ai'],'Mình là máy đánh cờ caro, rất vui được chơi với bạn.'],
    [['goi y','giup','danh dau','danh o dau','chi minh'],'Bạn bấm nút Gợi ý, mình chỉ cho một nước hay nhé.'],
    [['kho qua','de qua','do kho','muc kho','muc de'],'Bạn vào Tùy chọn để đổi độ khó nhé.'],
    [['van moi','choi lai','van khac'],'Bạn bấm nút Ván mới là chơi lại ngay.'],
    [['di lai','danh nham','di nham'],'Bạn bấm nút Đi lại là lùi được một nước.'],
    [['nhanh len','lau qua','lau the'],'Chờ mình nghĩ một chút nhé.'],
    [['cam on','thank','thanks'],'Không có gì, chúc bạn chơi vui!'],
    [['xin loi'],'Không sao đâu, mình chơi tiếp nhé.'],
    [['khoe khong'],'Mình khỏe, cảm ơn bạn. Còn bạn thì sao?'],
    [['gioi qua','gioi the','gioi ghe','hay qua','hay the'],'Cảm ơn bạn, bạn cũng đánh hay lắm!'],
    [['tam biet','bye','bai bai','nghi day'],'Tạm biệt bạn, hẹn gặp lại!'],
    [['chao','hello','hi','hey','alo','a lo'],GREETING]
  ];
  const answer=text=>{const said=plain(text);return RULES.find(([keys])=>keys.some(k=>said.includes(` ${k} `)))?.[1]||UNKNOWN};
  return{answer,GREETING,HEARD,UNKNOWN};
};
