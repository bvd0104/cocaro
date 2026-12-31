# Cờ caro

Web cờ caro 15×15 viết bằng HTML, CSS và JavaScript thuần, theo khung của dự án cờ tướng. Không cần cài gói hay build: mở `index.html` là chơi được.

## Tính năng

- Chơi với máy ba mức Dễ, Vừa, Khó, hoặc hai người chung một máy.
- Luật chặn hai đầu: đủ 5 quân liền trở lên là thắng, trừ khi cả hai đầu đều bị quân đối thủ chặn sát. Mép bàn không tính là chặn. Bàn kín mà chưa ai thắng là hòa.
- Đi lại, gợi ý, đồng hồ 5, 10 hoặc 15 phút mỗi bên, tự lưu ván và thành tích trong trình duyệt.
- Màn hình cảm ứng mặc định phải chạm hai lần mới đánh, để không đánh nhầm ô; đổi được trong Tùy chọn. Bàn phím dùng mũi tên và Enter.
- Thống kê cho chủ trang: mỗi ngày có bao nhiêu người chơi, là ai, tỉ lệ thắng. Mở bằng nút Người chơi trong Tùy chọn, phải nhập mã.

## Các file

- `rules.js`: luật, dùng chung cho trang chơi, máy chơi và máy chủ.
- `ai.js`: máy chơi, tìm kiếm alpha-beta kèm dò chuỗi thắng bằng nước đánh bốn. Chạy ở luồng riêng (Web Worker) nên trang không bị khựng.
- `game.js`: giao diện và diễn biến ván. `sound.js`: âm thanh. `report.js`: gửi kết quả ván.
- `thong-ke.js`: bảng người chơi theo ngày, phải có mã. `thong-ke.html` chỉ chuyển địa chỉ cũ về trang chơi.
- `server/`: máy chủ thống kê. `stats.mjs` là phần xử lý chung, `local.mjs` để thử trên máy, `worker.mjs` cho Cloudflare.

## Chạy thử và kiểm tra

- `node tools/serve.mjs`: mở trang ở `http://localhost:5520` kèm máy chủ thống kê thử (dữ liệu nằm trong bộ nhớ, tắt là mất). Mã xem thống kê thử là `xem-thu`.
- `node --test test/`: test luật, máy chơi và thống kê.
- `node tools/match.mjs 3 2 4`: cho mức Khó đấu mức Vừa 4 ván.

## Máy chủ thống kê

- Đang chạy trên Cloudflare, địa chỉ nằm ở `STATS_SERVER` trong `report.js`. Trang chơi được phép gửi về nằm ở `ALLOWED_ORIGINS` trong `server/wrangler.toml`.
- Sửa `rules.js` hoặc `server/` thì phải triển khai lại: `npx wrangler deploy` trong thư mục `server`. Wrangler mới cần Node 22; với Node 20 dùng `npx wrangler@4.50.0`.
- Đặt hoặc đổi mã xem thống kê: `npx wrangler secret put STATS_KEY` trong thư mục `server`. Chưa đặt mã thì không ai xem được.
- Sửa file nào của trang thì tăng số `?v=` của file đó trong `index.html`.

Cách tính:

- Chỉ ghi ván đấu với máy. Ngày tính theo giờ Việt Nam. Số liệu chỉ có từ lúc bật.
- Tỉ lệ thắng là số ván thắng trên số ván đã xong; ván bỏ dở đếm riêng.
- Mỗi trình duyệt là một người. Tên do người chơi tự đặt; đổi máy hoặc xóa dữ liệu trình duyệt thì thành người mới. Sáu ký tự sau tên giúp phân biệt người trùng tên.
- Máy chủ tính lại kết quả từ các nước đi, nhưng người cố tình vẫn có thể gửi ván giả.
- Trang có báo cho người chơi biết tên và kết quả được gửi đi, và cho phép bỏ qua phần đặt tên.
