# Hướng dẫn chạy tool Kieu

## 1. Cài đặt

1. Tải mã nguồn về máy và giải nén nếu là file ZIP.
2. Mở Chrome hoặc Edge, truy cập `chrome://extensions` hoặc `edge://extensions`.
3. Bật **Chế độ dành cho nhà phát triển (Developer mode)**.
4. Chọn **Tải tiện ích đã giải nén (Load unpacked)**, rồi chọn thư mục chứa file `manifest.json`.
5. Ghim tiện ích **Kieu** lên thanh công cụ để mở nhanh.

Tool chạy trực tiếp trên trình duyệt, không cần cài Node.js hay chạy lệnh build.

## 2. Sử dụng

1. Mở https://elearning.cmcu.edu.vn và đăng nhập tài khoản.
2. **Tải lại trang (Ctrl + R)**, vào trang có danh sách khóa học và đợi danh sách xuất hiện.
3. Bấm biểu tượng **Kieu** trên thanh công cụ. Tool sẽ tự tải danh sách môn và bài giảng.
4. Chọn môn học để xem các bài chưa hoàn thành. Đợi tool đọc xong số slide để nút chạy sẵn sàng.
5. Bấm **▶ Run** để chạy một bài, hoặc **CHẠY TẤT CẢ** để chạy các bài chưa hoàn thành trong tất cả môn.
6. Theo dõi trạng thái trong popup. Bấm **DỪNG** nếu muốn ngừng các bước tiếp theo.

Có thể đóng popup khi tool đang chạy, nhưng cần giữ tab E-learning mở và không tải lại tab. Mở lại popup để xem tiến độ. Nút làm mới dùng để tải lại tiến độ của môn đang chọn.

## 3. Cập nhật và xử lý lỗi

- **Sau khi cập nhật mã nguồn:** vào trang quản lý tiện ích, bấm **Tải lại (Reload)** ở Kieu, sau đó **tải lại cả tab E-learning**.
- **Chưa thấy môn học:** vào trang danh sách khóa học, đợi tải xong rồi mở lại tiện ích.
- **Báo hết phiên đăng nhập:** đăng nhập lại E-learning, tải lại trang rồi mở lại tiện ích.
- **Nút Run chưa bấm được:** đợi tool đọc xong số slide; nếu báo lỗi, thử tải lại trang và kiểm tra lại kết nối mạng.
