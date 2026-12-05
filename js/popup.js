import { connectToActiveTab } from './tab-connection.js';
import { loadEnrolledCourses, validateCourseResult } from './api-adapter.js';

const ui = Object.fromEntries(['connection', 'load', 'message', 'total', 'loaded', 'courses']
  .map(id => [id, document.getElementById(id)]));
const errors = {
  NO_TAB: 'Không tìm thấy tab có thể truy cập.',
  WRONG_ORIGIN: 'Hãy mở tab https://elearning.cmcu.edu.vn rồi mở lại extension.',
  TAB_UNAVAILABLE: 'Không thể truy cập tab. Hãy tải lại trang và mở lại extension.',
  TAB_CHANGED: 'Tab đã chuyển trang. Hãy quay lại E-learning.',
  TAB_LOADING: 'Trang đang tải. Hãy đợi trang tải xong rồi thử lại.',
  INVALID_CONNECTION: 'Kết nối tab không hợp lệ.',
  API_NOT_CONFIGURED: 'Chưa xác định được API enrolled. Phần tích hợp API đang chờ Request URL đầy đủ, HTTP method, query phân trang và mẫu JSON Response đã loại bỏ thông tin cá nhân.',
  SESSION_EXPIRED: 'Phiên đăng nhập đã hết hạn hoặc không còn hợp lệ. Hãy đăng nhập lại trên tab E-learning.',
  INVALID_RESPONSE: 'Response API không đúng cấu trúc đã xác minh.'
};

function message(text, state = '') {
  ui.message.textContent = text;
  ui.message.dataset.state = state;
}
function clearCourses() {
  ui.courses.replaceChildren();
  ui.total.textContent = 'Chưa xác định';
  ui.loaded.textContent = '0';
}
function renderCourses(result) {
  validateCourseResult(result);
  ui.total.textContent = result.total === null ? 'Chưa xác định' : String(result.total);
  ui.loaded.textContent = String(result.courses.length);
  for (const course of result.courses) {
    const item = document.createElement('li');
    const name = document.createElement('span');
    name.textContent = course.name;
    item.append(name);
    const details = [];
    if (course.id !== undefined) details.push(`ID: ${course.id}`);
    if (course.code !== undefined) details.push(`Mã môn: ${course.code}`);
    if (details.length) {
      const metadata = document.createElement('span');
      metadata.className = 'metadata';
      metadata.textContent = details.join(' · ');
      item.append(metadata);
    }
    ui.courses.append(item);
  }
  message(result.complete
    ? (result.courses.length ? 'Đã tải hết danh sách môn học.' : 'Không có môn học đã đăng ký.')
    : 'Chưa tải hết danh sách. Số môn đã tải có thể nhỏ hơn tổng số môn.');
}

ui.load.addEventListener('click', async () => {
  ui.load.disabled = true;
  clearCourses();
  message('Đang tải danh sách môn học…', 'loading');
  try {
    // Kiểm tra lại tab mỗi lần bấm để tránh dùng kết nối cũ sau điều hướng.
    const connection = await connectToActiveTab();
    ui.connection.textContent = 'Đã kết nối tab E-learning; chưa xác minh phiên API.';
    renderCourses(await loadEnrolledCourses(connection));
  } catch (error) {
    message(errors[error.code] || 'Có lỗi khi lấy danh sách môn học. Hãy thử lại.',
      error.code === 'SESSION_EXPIRED' ? 'expired' : 'error');
  } finally { ui.load.disabled = false; }
});

async function initialize() {
  try {
    await connectToActiveTab();
    ui.connection.textContent = 'Đã kết nối tab E-learning; chưa xác minh phiên API.';
    message('Sẵn sàng kiểm tra. Phần tích hợp API đang chờ thông tin request enrolled.');
  } catch (error) {
    ui.connection.textContent = 'Chưa kết nối tab E-learning.';
    message(errors[error.code] || 'Không thể kiểm tra kết nối tab.', 'error');
  } finally { ui.load.disabled = false; }
}
initialize();
