# Cờ caro

Web cờ caro 15×15 viết bằng HTML, CSS và JavaScript thuần, theo khung của dự án cờ tướng. Không cần cài gói hay build: mở `index.html` là chơi được.

## Tính năng

- Chơi với máy ba mức Dễ, Vừa, Khó, hoặc hai người chung một máy.
- Chơi online (nút "2 người 2 máy"): mở bàn, gửi link mời hoặc mã 6 ký tự; có đồng hồ, xin hòa, đầu hàng, chơi lại đổi quân, tỉ số, tự nối lại khi rớt mạng, người thứ ba vào xem.
- Trong bàn online có khung chat (chỉ hai người chơi đọc được), tin nhắn nhanh và nút mic để nói chuyện trực tiếp.
- Luật chặn hai đầu: đủ 5 quân liền trở lên là thắng, trừ khi cả hai đầu đều bị quân đối thủ chặn sát. Mép bàn không tính là chặn. Bàn kín mà chưa ai thắng là hòa.
- Đi lại, gợi ý, đồng hồ 5, 10 hoặc 15 phút mỗi bên, tự lưu ván và thành tích trong trình duyệt.
- Màn hình cảm ứng mặc định phải chạm hai lần mới đánh, để không đánh nhầm ô; đổi được trong Tùy chọn. Bàn phím dùng mũi tên và Enter.
- Chơi với máy có nút mic "Nói chuyện": máy chào và đáp vài câu đơn giản (xin chào, luật chơi, gợi ý, cảm ơn…) bằng chữ, kèm giọng nói nếu trình duyệt có giọng tiếng Việt. Nhận lời nói dùng dịch vụ có sẵn của trình duyệt, Chrome và Safari có thể gửi tiếng tới Google, Apple; trình duyệt không hỗ trợ thì máy chỉ nghe có tiếng hay không.
- Máy nghĩ 5 giây mỗi nước; ván đã dài mà gặp nước khó thì nghĩ 9 giây và bị giục "Đi nhanh lên, suy nghĩ lâu thế!". Bạn nghĩ quá 20 giây thì máy giục lại, tối đa hai lần mỗi nước.
- Nút "Lịch sử & xếp hạng" trong Tùy chọn: 50 ván gần nhất của máy này, xếp hạng người chơi và thống kê theo từng ngày. Xếp hạng ai cũng xem được (tên và số ván đã xong, tối đa 50 người); phần theo ngày dành cho chủ trang, phải nhập mã.

## Các file

- `rules.js`: luật, dùng chung cho trang chơi, máy chơi và máy chủ.
- `ai.js`: máy chơi, tìm kiếm alpha-beta kèm dò chuỗi thắng bằng nước đánh bốn. Chạy ở luồng riêng (Web Worker) nên trang không bị khựng.
- `game.js`: giao diện và diễn biến ván. `sound.js`: âm thanh. `report.js`: gửi kết quả ván.
- `online.js`: chơi online và chat. `voice.js`: nói chuyện bằng mic qua WebRTC.
- `talk.js`: nói chuyện với máy. `replies.js`: các câu máy đáp, thêm câu mới ở đây.
- `thong-ke.js`: bảng người chơi theo ngày, phải có mã. `thong-ke.html` chỉ chuyển địa chỉ cũ về trang chơi.
- `server/`: máy chủ. `stats.mjs` xử lý thống kê, `room.mjs` giữ một bàn online, `local.mjs` để thử trên máy, `worker.mjs` cho Cloudflare.

## Chạy thử và kiểm tra

- `node tools/serve.mjs`: mở trang ở `http://localhost:5520` kèm máy chủ thống kê thử (dữ liệu nằm trong bộ nhớ, tắt là mất). Mã xem thống kê thử là `xem-thu`.
- `node --test test/`: test luật, máy chơi và thống kê.
- `node tools/match.mjs 3 2 4`: cho mức Khó đấu mức Vừa 4 ván.

## Mic và chat

- Tiếng nói ưu tiên đi thẳng giữa hai máy (WebRTC), nên hai máy biết địa chỉ IP của nhau.
- Sau 4 giây chưa nối thẳng được (hay gặp ở mạng 4G) thì tiếng đi vòng qua máy chủ của bàn: chất lượng như điện thoại, trễ hơn một chút, tốn khoảng 1,3 MB mỗi phút nói. Máy chủ chỉ chuyển, không lưu.
- Mic chỉ dùng được trên trang `https` hoặc `localhost`.
- Bàn online giữ 50 tin nhắn gần nhất và tự xóa sau 24 giờ không ai chơi.
- Thử hai người trên một máy: mở `http://localhost:5520` và `http://127.0.0.1:5520`, hai địa chỉ này lưu dữ liệu riêng.

## Máy chủ

- Đang chạy trên Cloudflare, địa chỉ nằm ở `STATS_SERVER` trong `report.js`. Trang chơi được phép gửi về nằm ở `ALLOWED_ORIGINS` trong `server/wrangler.toml`.
- Sửa `rules.js` hoặc `server/` thì phải triển khai lại: `npx wrangler deploy` trong thư mục `server`. Wrangler mới cần Node 22; với Node 20 dùng `npx wrangler@4.50.0`.
- Đặt hoặc đổi mã xem thống kê: `npx wrangler secret put STATS_KEY` trong thư mục `server`. Chưa đặt mã thì không ai xem được.
- Sửa file nào của trang thì tăng số `?v=` của file đó trong `index.html`.

Cách tính:

- Ghi ván đấu với máy và ván online (máy chủ của bàn tự ghi khi ván xong, từ hai nước trở lên). Ván hai người chung máy không ghi. Ngày tính theo giờ Việt Nam. Số liệu chỉ có từ lúc bật.
- Tỉ lệ thắng là số ván thắng trên số ván đã xong; ván bỏ dở đếm riêng.
- Mỗi trình duyệt là một người. Tên do người chơi tự đặt; đổi máy hoặc xóa dữ liệu trình duyệt thì thành người mới. Sáu ký tự sau tên giúp phân biệt người trùng tên.
- Máy chủ tính lại kết quả từ các nước đi, nhưng người cố tình vẫn có thể gửi ván giả.
- Trang có báo cho người chơi biết tên và kết quả được gửi đi, và cho phép bỏ qua phần đặt tên.
