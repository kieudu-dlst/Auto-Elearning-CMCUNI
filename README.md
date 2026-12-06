# StudyFlow — danh sách bài giảng

Chrome/Edge Manifest V3, HTML/CSS/JavaScript thuần, không cần build. Phiên bản 0.8.0 tự nhận danh sách enrolled của trang sau đăng nhập và tải chi tiết các môn bằng phiên hiện tại, tối đa **3 request đồng thời**, rồi hiển thị bài chưa hoàn thành. Không cần mở từng môn hoặc giữ popup mở khi tải.

## Cài đặt và cập nhật

1. Mở `chrome://extensions` hoặc `edge://extensions`, bật Developer mode.
2. Chọn Load unpacked và chọn thư mục chứa `manifest.json`. Nếu đã cài, bấm biểu tượng Reload của extension; kiểm tra phiên bản **0.8.0**.
3. **Tải lại tab `https://elearning.cmcu.edu.vn` sau khi Reload extension.** Script quan sát cần chạy trước script ứng dụng. Chỉ mở lại popup trên tab cũ là chưa đủ.
4. Đăng nhập nếu cần, mở trang có danh sách khóa học và đợi trang tải danh sách.
5. Khi trang gọi enrolled thành công, tool tự tải course-detail với tối đa 3 request. Mở popup để xem tiến độ. Popup kiểm tra trạng thái mỗi giây; tiến độ môn đang chọn được lấy mới khi mở popup, đổi môn và mỗi 15 giây khi popup đang mở. Đóng popup sẽ dừng cập nhật định kỳ.
6. Chọn môn trong dropdown: tool lấy tiến độ mới và hiển thị khi tải xong. Chỉ môn đang chọn được cập nhật định kỳ; không tải lại toàn bộ môn mỗi 15 giây. Không cần bấm nút đọc môn. Popup giữ tất cả môn trong danh sách, kể cả môn đã hoàn thành. Người dùng chọn môn để xem bài giảng và tiến độ. Biểu tượng làm mới gửi GET course-detail mới cho môn đang chọn. Bấm Run để xử lý một bài hoặc CHẠY TẤT CẢ để xử lý các môn; nút dưới đổi thành DỪNG khi đang chạy. Nếu trang không tự gọi enrolled, tool sẽ chờ; hãy vào trang có danh sách khóa học.
7. Danh sách bài chỉ xét type 6 và trạng thái chưa hoàn thành; không tự loại theo lịch, khóa môn hoặc điều kiện tiên quyết. Không tự điều hướng người dùng đến từng môn.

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

Duyệt `data.sections[].lessons[].items[]`, chỉ giữ bài giảng `type === 6`. Nếu `item.isCompleted === true` hoặc `item.progress.isCompleted === true`, bài đã hoàn thành và bị loại. Các trường hợp còn lại được coi là chưa hoàn thành, kể cả khi thiếu cờ. Không kiểm tra thêm lịch mở, khóa môn, xuất bản, học tuần tự hoặc điều kiện tiên quyết. Quyền thực tế vẫn do API server quyết định.

Sau khi lọc, tự lấy item-content và HTML iSpring để đếm slide nội dung (`data/slideN.js`), loại quiz khỏi số slide dùng tính tiến độ. Không dùng tổng mục gồm quiz làm mẫu số. Bài không có slide nội dung hoặc sai cấu trúc sẽ báo lỗi, không mặc định 1 slide.

Quy tắc 0.8.0 theo yêu cầu người dùng: đánh số slide từ 1 đến N; progress = floor(slide / N * 100). Các lượt trước N gửi isCompleted null, metaData = String(slide). Lượt N gửi progress 100, isCompleted true, metaData = String(N). Không làm quiz, không kiểm tra passed quiz. Đây là quy tắc gửi của tool, không phải mô phỏng toàn bộ trình phát website.

Payload gồm đúng 7 trường: lessonItemId, courseId, progress, isCompleted, metaData, videoId (null cho loại bài này), checkSum. Checksum MD5 viết hoa theo tool tham khảo; null được đổi thành false chỉ trong đầu vào băm. Token/tenant lấy từ phiên trang hiện tại; không dùng thông tin đăng nhập trong file mẫu.

Run/CHẠY TẤT CẢ xử lý tối đa 3 bài song song, các mốc trong cùng bài gửi nối tiếp, không chèn thời gian chờ. Đọc lại course-detail một lần mỗi môn để xác minh hoàn thành. Không báo Xong chỉ dựa trên HTTP 200. DỪNG ngừng các mốc tiếp theo; request đã tới server có thể vẫn được ghi nhận. Đóng popup không hủy hàng đợi, đóng/tải lại tab sẽ hủy.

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
node --test tests/*.test.mjs
```

Test kiểm tra fetch/XHR, giữ body gốc, lọc URL/method, chuẩn hóa dữ liệu, lỗi tenant/401/403/schema, thứ tự request, TTL, adapter, manifest/đường dẫn, giới hạn song song, hàng đợi trùng, header không lộ qua bridge và dừng khi hết phiên. Response/header giả chỉ nằm trong test. Chưa kiểm chứng trực tiếp trên phiên tài khoản thật sau thay đổi này.

## Cấu trúc

Đọc số slide theo bài bằng `loadLessonSlideInfo(itemContent)` trong `js/slide-info.js` (truyền phần `data` từ response item-content). Hàm tải một HTML tại đường dẫn static, giải mã Base64 + zlib của `presInfo`, đếm mục `data/slideN.js` và tách `data/quizN.js`. Kết quả có `totalSlides`, `totalItems`, `quizCount`, danh sách slide cùng `presentationIndex` gốc. Không dùng `s.length` hoặc số thứ tự asset lớn nhất thay số slide nội dung. Có thể đọc HTML đã có bằng `readLessonSlideInfo({ itemContent, html })`. Hàm không thực thi script, không gửi tiến độ, không mặc định 1 slide khi lỗi và đã nối vào observer để tự tải cho từng bài chưa hoàn thành. GET static không gửi token/cookie; cần xác minh CORS trên trình duyệt khi tích hợp. Bản 0.8.0 dùng totalSlides nội dung làm mẫu số theo yêu cầu người dùng, không dùng totalItems gồm quiz.

Kiểm tra bằng `node --test tests/slide-info.test.mjs`. Hai HTML người dùng cung cấp đã đọc được: 17 slide + 1 quiz và 5 slide + 1 quiz.

Hàm `extractLessonProgress` trong `js/lesson-context.js` nhận `{ courseDetail, itemContent, observedPayload? }` (truyền phần `data` của hai response GET). Hàm trả `fields`, `sources`, `missing` cùng thông tin tên/mã bài. Đây là trạng thái hiện tại dùng đối chiếu, chưa nối vào luồng GET tự động của popup và không gửi POST. ID môn/bài phải khớp; chỉ hỗ trợ type 6. Nếu có request tiến độ đã quan sát, hàm giữ nguyên cả `isCompleted: null` và không trộn với snapshot GET cũ. `videoId` thiếu được đánh dấu trong `missing`, không tự kết luận từ `videoUrl: ""`. Không suy tổng slide từ `metaData`, không tạo checksum.

Kiểm tra hàm bằng `node --test tests/lesson-context.test.mjs`.

- `popup.html`, `popup.css`, `js/popup.js`: giao diện và trạng thái.
- `js/tab-connection.js`: kiểm tra tab đúng origin.
- `js/page-observer.js`: nhận enrolled và ngữ cảnh phiên trong MAIN world, tải chi tiết môn bằng hàng đợi giới hạn 3 request.
- `js/lesson-model.js`: chuẩn hóa cấu trúc bài, loại bỏ thông tin cá nhân, đánh giá hoàn thành và điều kiện truy cập.
- `js/api-adapter.js`: đọc snapshot đã chuẩn hóa và kiểm tra dữ liệu.
- `tests/api-adapter.test.mjs`: kiểm thử không dùng tài khoản thật.





Bản 0.5.1 kiểm tra phiên bản bộ lọc trên tab trước khi đọc dữ liệu. Nếu tab vẫn chạy observer cũ, popup yêu cầu tải lại tab thay vì hiển thị số đếm từ bộ lọc cũ. Chỉ item type 6 được giữ ngay từ bước chuẩn hóa; slides và quiz không tham gia bất kỳ số đếm bài giảng nào.




## Cập nhật 0.8.0

Bộ lọc và quy tắc payload đã thay đổi nên phải Reload extension và tải lại tab. Bridge có phiên bản để chặn snapshot/bộ lọc cũ. Luồng gửi được kiểm thử với server giả; chưa chạy thử POST trên tài khoản thật sau thay đổi này.

