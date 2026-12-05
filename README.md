# E-learning API Tester — bước 1

Extension Chrome/Edge Manifest V3, HTML/CSS/JavaScript thuần, không cần build.

**Trạng thái:** đã có khung popup và kiểm tra kết nối tab. Tích hợp API thật đang chờ thông tin. Không có dữ liệu mẫu, chưa gửi request enrolled và chưa xác minh phiên đăng nhập API. Trạng thái hết phiên đã có thông báo giao diện, nhưng chỉ có thể kích hoạt từ adapter sau khi xác minh tín hiệu hết phiên của API.

## Cài bằng Load unpacked

1. Mở `chrome://extensions` hoặc `edge://extensions`.
2. Bật Developer mode / Chế độ nhà phát triển.
3. Chọn Load unpacked / Tải tiện ích đã giải nén, chọn thư mục chứa `manifest.json` này.
4. Mở `https://elearning.cmcu.edu.vn`, đăng nhập bình thường, đợi tải xong rồi bấm biểu tượng extension. Có thể ghim biểu tượng để dễ mở.
5. Sau khi sửa code, bấm Reload tại trang quản lý extension và mở lại popup.

Yêu cầu trình duyệt hỗ trợ Manifest V3 và `chrome.scripting.executeScript` với `world: 'MAIN'`.

## Kiểm thử thủ công

- Mở popup trên tab E-learning: hiện kết nối tab, tổng chưa xác định, đã tải 0.
- Bấm **Lấy danh sách môn học**: hiện trạng thái đang tải, sau đó thông báo chưa xác định API. Không xuất hiện môn học giả. Trạng thái đang tải có thể rất ngắn vì chưa có request mạng.
- Mở popup trên domain khác: hiện hướng dẫn mở đúng tab; không inject script vào domain đó.
- Tải lại hoặc chuyển trang rồi thử lại: kết nối được kiểm tra lại mỗi lần bấm.
- Kiểm tra Network của trang và popup: thao tác này chưa phát sinh request API enrolled.
- Kiểm tra console: code không log token, cookie, Authorization hay response thô.
- Khi adapter thật hoàn tất: kiểm tra phiên hợp lệ/hết hạn, lỗi mạng, JSON khác schema, danh sách rỗng, nhiều trang, tổng không có, tên môn chứa ký tự HTML và ID/mã bằng 0. Hiện tại các tình huống API này chưa thể kiểm thử với tài khoản thật.

## Thông tin cần bổ sung

Trong DevTools → Network trên tab E-learning, tìm request `enrolled?timeSort=true` và cung cấp:

1. Request URL đầy đủ (loại bỏ bí mật/thông tin cá nhân nếu URL có chứa).
2. HTTP method.
3. Query phân trang, gồm tên tham số và giá trị giữa các trang nếu có; nếu chưa thấy phân trang, ghi rõ chưa xác định.
4. Mẫu JSON Response đã loại bỏ thông tin cá nhân, giữ cấu trúc, trường môn học và metadata phân trang/tổng số.

Không gửi access token, cookie, Authorization, HAR chưa làm sạch hoặc Copy as fetch chứa token. Nếu chưa rõ cơ chế xác thực, có thể cung cấp **tên** header liên quan, tuyệt đối không cung cấp giá trị bí mật.

## Cấu trúc và giới hạn

- `popup.html`, `popup.css`, `js/popup.js`: giao diện tiếng Việt; dữ liệu hiển thị bằng `textContent`.
- `js/tab-connection.js`: kiểm tra đúng origin HTTPS, inject kiểm tra tài liệu vào MAIN world của frame chính. Không đọc dữ liệu xác thực.
- `js/api-adapter.js`: điểm tích hợp API; hiện chủ động trả `API_NOT_CONFIGURED`. Hợp đồng kết quả tách `courses.length`, `total` và `complete`; tổng chưa biết phải là `null`, chưa tải hết phải là `false`.

Chỉ dùng `activeTab` và `scripting`, không có host permission thường trực, background worker hay storage. `activeTab` cấp truy cập tạm thời khi người dùng bấm extension; code giới hạn thực thi vào đúng `https://elearning.cmcu.edu.vn`. Không yêu cầu dán token, không dùng ID module Webpack cố định.

MAIN world hiện chỉ kiểm tra tài liệu, **chưa** gọi cơ chế xác thực của trang. Adapter thật cần được thiết kế sau khi biết request/schema và cơ chế trang: không mặc định cookie đủ, không mặc định fetch từ MAIN world tự kế thừa interceptor của ứng dụng. Chỉ trả dữ liệu môn học đã chuẩn hóa về popup, không trả bí mật hay response thô. Phải xác minh phương thức đọc dữ liệu và phân trang trước khi gọi; không tự thử endpoint hoặc lặp trang theo phỏng đoán.

Chưa triển khai bài học, checksum, cập nhật tiến độ, LearnerActiveLog hoặc chạy hàng loạt.
