# StudyFlow — danh sách bài giảng

Chrome/Edge Manifest V3, HTML/CSS/JavaScript thuần, không cần build. Phiên bản 0.5.0 tự nhận danh sách enrolled của trang sau đăng nhập và tải chi tiết các môn bằng phiên hiện tại, tối đa **3 request đồng thời**, rồi hiển thị bài chưa hoàn thành. Không cần mở từng môn hoặc giữ popup mở khi tải.

## Cài đặt và cập nhật

1. Mở `chrome://extensions` hoặc `edge://extensions`, bật Developer mode.
2. Chọn Load unpacked và chọn thư mục chứa `manifest.json`. Nếu đã cài, bấm biểu tượng Reload của extension; kiểm tra phiên bản **0.5.0**.
3. **Tải lại tab `https://elearning.cmcu.edu.vn` sau khi Reload extension.** Script quan sát cần chạy trước script ứng dụng. Chỉ mở lại popup trên tab cũ là chưa đủ.
4. Đăng nhập nếu cần, mở trang có danh sách khóa học và đợi trang tải danh sách.
5. Khi trang gọi enrolled thành công, tool tự tải course-detail với tối đa 3 request. Mở popup để xem tiến độ. Popup kiểm tra trạng thái mỗi giây; tiến độ môn đang chọn được lấy mới khi mở popup, đổi môn và mỗi 15 giây khi popup đang mở. Đóng popup sẽ dừng cập nhật định kỳ.
6. Chọn môn trong dropdown: tool lấy tiến độ mới và hiển thị khi tải xong. Chỉ môn đang chọn được cập nhật định kỳ; không tải lại toàn bộ môn mỗi 15 giây. Không cần bấm nút đọc môn. Popup tự lọc và chọn môn còn bài giảng chưa hoàn thành. Biểu tượng làm mới gửi GET course-detail mới cho môn đang chọn. Nút Run đang bị vô hiệu hóa vì chức năng chạy bài giảng chưa triển khai. Nếu trang không tự gọi enrolled, tool sẽ chờ; hãy vào trang có danh sách khóa học.
7. Danh sách chính chỉ có bài đủ điều kiện mở và chưa hoàn thành; bài đã hoàn thành không hiển thị. Mở nhóm **Bài chưa xác định điều kiện** để đối chiếu các trường hợp chưa đủ dữ kiện. Không tự điều hướng người dùng đến từng môn.

Cần Chrome/Edge hỗ trợ content script Manifest V3 `world: 'MAIN'` (Chrome 111 trở lên hoặc Edge Chromium tương ứng).

## Sửa lỗi thiếu tenant

Request GET chỉ dùng `credentials: 'include'` từng trả `{ error: "Tenant ID is missing.", data: null, status: 400 }`. MAIN world không tự kế thừa tenant header/interceptor của trang. Code tham khảo có `X-Tenant-Id`, nhưng không cố định giá trị tenant hoặc token của file mẫu.

`js/page-observer.js` chạy ở `document_start` trong MAIN world, nhận response và header phiên của **đúng GET URL**:

```text
https://api.elearning.cmcu.edu.vn/api/Courses/enrolled?timeSort=true
```

Hỗ trợ trang dùng fetch hoặc XMLHttpRequest. Header cũng được nhận từ GET course-detail thành công để hỗ trợ trang mở thẳng môn học. Không sửa request/response của ứng dụng; fetch được đọc qua clone. Chỉ khi enrolled thành công mới dùng header đã quan sát để gửi các GET course-detail. Không dùng ID module hoặc client nội bộ của trang.

Tự gọi GET `/api/Courses/course-detail?CourseCode=<mã môn>&IsGT=false`, theo code tham khảo và JSON đã cung cấp. Mã môn được lấy từ enrolled và encode đúng. Đối chiếu `data.code` với mã yêu cầu; mỗi mã có snapshot riêng. JSON đính kèm chỉ dùng kiểm chứng cấu trúc, không sao chép vào extension hoặc test fixture.

Hàng đợi loại mã trùng, giới hạn 3 GET tự động trên mỗi tab. Giới hạn này không điều khiển request do chính trang gửi. Timeout 15 giây; không retry tự động. Một môn lỗi mạng/HTTP/schema không chặn các môn khác. 401/403/thiếu tenant dừng đợt tải, hủy request đang chờ, xóa dữ liệu phiên và header tạm. Danh sách enrolled mới thay thế đợt cũ, hủy request cũ và không vượt quá giới hạn client 3 request. Enrolled lặp lại với cùng header/danh sách trong lúc đang tải không tạo hàng đợi trùng.

Response đã xác minh: `{ error: null, data: [...], status: 200, statusText: "OK" }`. Chỉ chuẩn hóa `title → name`, `id`, `code` ngay trong trang; dữ liệu khác không được chuyển về popup. Không đoán trạng thái hoàn thành từ `status: null`, `isPublished` hoặc `totalLessons`.

Nếu chính request của trang vẫn thiếu tenant thì extension hiển thị lỗi tenant và không có danh sách để đọc. Khi đó cần xác minh request thành công của trang trước; bản này không sửa lỗi tenant phía ứng dụng/server.

## Quyền và dữ liệu

- `activeTab`, `scripting` để popup kiểm tra và đọc dữ liệu trên tab đang hoạt động.
- Content script chỉ tự chạy ở `https://elearning.cmcu.edu.vn/*`, frame chính; chỉ gửi GET đến các endpoint đã xác định trên `https://api.elearning.cmcu.edu.vn`. Không thêm host permission API hoặc `webRequest`; CORS của trang vẫn áp dụng.
- Tạm sao chép đúng các header trong allowlist từ enrolled: `Authorization`, `X-Tenant-Id`, `Client-Device`, `Client-Device-Type`, `Client-Host-Name`, `Accept`. Không đọc cookie hoặc storage/module Webpack; không chuyển các header này qua bridge về popup, không log/lưu vào storage hoặc ổ đĩa. Header phiên chỉ ở closure MAIN world để hỗ trợ GET khi bấm đọc lại; được xóa khi hủy đợt, lỗi xác thực hoặc đóng/tải lại tab. Nếu không quan sát được Authorization hoặc X-Tenant-Id, báo chờ ngữ cảnh, không tự đoán giá trị.
- Chỉ giữ tên/ID/mã môn, trường trạng thái và điều kiện bài đã chuẩn hóa trong bộ nhớ của tài liệu hiện tại. Danh sách email mở lại không được giữ: chỉ còn cờ có giới hạn người dùng. Không lưu vào extension storage hoặc ổ đĩa. Snapshot mất khi tải lại/đóng tab. Chi tiết bài quá 5 phút không được dùng; danh sách tên/mã môn được giữ trong phiên tài liệu để có thể tiếp tục cập nhật tiến độ.
- Request mới xóa snapshot cũ ngay khi bắt đầu; response cũ không ghi đè request mới hơn. Lỗi 401/403/tenant/schema không trả lại danh sách cũ. Thời điểm nhận response được hiển thị trong popup; khi đổi tài khoản hãy tải lại tab trước khi lấy dữ liệu.
- Script và bridge ở MAIN world chia sẻ môi trường với trang, không phải ranh giới chống trang độc hại. Adapter vẫn kiểm tra cấu trúc dữ liệu; giao diện dùng `textContent`.

## Danh sách và trạng thái

Popup hiển thị tên, ID/mã nếu có và **Số môn nhận được**. Không yêu cầu tổng số; nội bộ vẫn giữ `total: null`, `complete: false` vì chưa xác minh phân trang. Không tự gọi thêm trang hoặc đoán query.

Chưa có request: hướng dẫn tải lại/mở danh sách trên trang. Request đang chạy: báo đang tải, sau 15 giây báo chưa hoàn tất. Chi tiết bài quá 5 phút: cần lấy tiến độ mới. 401 báo phiên có thể hết hạn; 403, thiếu tenant, HTTP, lỗi mạng và sai schema có thông báo riêng.

## Bộ lọc bài cần học

Duyệt `data.sections[].lessons[].items[]`. Chỉ đưa bài giảng e-learning có `type === 6` vào danh sách và số đếm hoàn thành/chưa hoàn thành. Đây là loại bài giảng đã đối chiếu trong response thực tế. Slides/tài liệu (`type: 2`), bài tập/quiz (`type: 1`) và các loại khác không nằm trong bộ lọc. Quy tắc không dựa riêng vào `hasGrading`, vì bài tập cũng có cờ này.

- Nếu `item.isCompleted` hoặc `item.progress.isCompleted` là `true`, loại khỏi danh sách cần học. JSON thực tế có trường hợp cờ ngoài `false`, cờ trong `true`; chỉ kiểm tra cờ ngoài sẽ báo sai. Nếu không có cờ `true` và có ít nhất một cờ `false`, coi là chưa hoàn thành; thiếu cả hai là chưa xác định. Không suy ra hoàn thành từ phần trăm hoặc điểm.
- Kiểm tra course đã ghi danh/không khóa và `isPublished` của section, lesson, item. Bị khóa/chưa xuất bản được loại; thiếu trạng thái là chưa xác định.
- Kiểm tra lịch section `openCondition.activeTime` và lịch item `activeTime`, có xét mở lại. `null` biểu diễn không có lịch theo mô hình tham khảo; trường thiếu/ngày sai là chưa xác định. Ngày có timezone được so sánh theo timestamp. Hai mốc sentinel năm 0001/9999 trong mẫu biểu diễn không giới hạn; các ngày khác thiếu timezone không tự đoán múi giờ.
- Lịch mở lại còn hạn có danh sách email riêng: chưa xác định người dùng áp dụng, không coi mặc nhiên được mở. Lịch mở lại có `userEmails: []` được coi áp dụng chung theo logic tham khảo; cần đối chiếu giao diện thật khi kiểm thử.
- `sequentialLearning: true` hoặc điều kiện tiên quyết khác rỗng: chưa xác minh quy tắc đầy đủ, xếp chưa xác định khi lịch cho phép, không tự suy ra đủ điều kiện. Khi lịch thường và lịch mở lại đều đóng thì loại theo lịch.
- Tính lại điều kiện thời gian mỗi lần bấm đọc, không giữ kết luận mở từ thời điểm nhận response. Kết quả là đánh giá từ dữ liệu đã quan sát, không thay thế quyết định cấp quyền của server. Đối chiếu với khóa/mở trên trang trước khi mở rộng quy tắc.

Giao diện StudyFlow chỉ hiển thị các môn còn bài giảng chưa hoàn thành; môn đang tải/lỗi vẫn được giữ kèm nhãn trạng thái, không bị coi là hoàn thành. Bài đang khóa và chưa xác định được thông báo riêng. Không hiển thị ID hoặc mã loại trên từng dòng bài giảng. Chỉ có hàng đợi GET chi tiết môn. Chưa triển khai quét nội dung bài, checksum, cập nhật tiến độ, LearnerActiveLog hoặc xử lý tiến độ hàng loạt. Không chạy POST của code mẫu, không dùng token/tenant ghi cứng trong file mẫu. Người dùng không cần cài Node.js để dùng extension; Node chỉ dùng chạy test khi phát triển.

## Kiểm thử

1. Reload extension **và tải lại tab**, đợi các khóa học xuất hiện; popup phải hiển thị danh sách khớp response enrolled của trang, cùng thời điểm nhận.
2. Bấm nút nhiều lần: Network không được phát sinh request enrolled do extension. Trang có thể tự tạo request theo hoạt động của nó; extension không điều khiển việc đó.
3. Domain khác: không inject/gọi API. Tab cũ chưa tải lại: hiện hướng dẫn, không gọi fetch thiếu tenant.
4. Khi request của trang lỗi: không dùng danh sách thành công cũ. Response rỗng hợp lệ: hiển thị danh sách rỗng, không lỗi schema.
5. Kiểm tra tên môn chứa HTML được hiển thị như văn bản.
6. Ở trang chính, không mở từng môn: phải thấy GET course-detail tự động cho các mã enrolled. Với hơn 3 môn, mỗi thời điểm chỉ có tối đa 3 request tự động chưa hoàn tất. Chọn các môn trong popup và đối chiếu đúng mã; lỗi không được trả kết quả cũ.
7. Đối chiếu một bài hoàn thành, một bài chưa hoàn thành còn hạn, một bài đóng, một bài có điều kiện riêng. Các trường hợp chưa đủ dữ kiện phải nằm ở nhóm chưa xác định, không nằm trong danh sách chắc chắn mở.

Chạy kiểm thử tự động bằng Node, không cần package:

```sh
node --test tests/auto-refresh.test.mjs tests/lesson-filter.test.mjs
```

Test kiểm tra fetch/XHR, giữ body gốc, lọc URL/method, chuẩn hóa dữ liệu, lỗi tenant/401/403/schema, thứ tự request, TTL, adapter, manifest/đường dẫn, giới hạn song song, hàng đợi trùng, header không lộ qua bridge và dừng khi hết phiên. Response/header giả chỉ nằm trong test. Chưa kiểm chứng trực tiếp trên phiên tài khoản thật sau thay đổi này.

## Cấu trúc

- `popup.html`, `popup.css`, `js/popup.js`: giao diện và trạng thái.
- `js/tab-connection.js`: kiểm tra tab đúng origin.
- `js/page-observer.js`: nhận enrolled và ngữ cảnh phiên trong MAIN world, tải chi tiết môn bằng hàng đợi giới hạn 3 request.
- `js/lesson-model.js`: chuẩn hóa cấu trúc bài, loại bỏ thông tin cá nhân, đánh giá hoàn thành và điều kiện truy cập.
- `js/api-adapter.js`: đọc snapshot đã chuẩn hóa và kiểm tra dữ liệu.
- `tests/api-adapter.test.mjs`: kiểm thử không dùng tài khoản thật.




