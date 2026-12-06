import { connectToActiveTab } from './tab-connection.js';
import { loadEnrolledCourses, loadCourseLessons, readAutomaticState } from './api-adapter.js';
const errors = {
  AUTH_CONTEXT_MISSING: 'Chưa có ngữ cảnh phiên để tải tiến độ mới. Hãy tải lại tab E-learning.',
  WAIT_FOR_DETAIL_REQUEST: 'Chi tiết môn chưa sẵn sàng. Tool sẽ tự tải sau khi nhận danh sách enrolled từ trang chính.',
  NO_TAB: 'Không tìm thấy tab có thể truy cập.',
  WRONG_ORIGIN: 'Hãy mở tab https://elearning.cmcu.edu.vn rồi mở lại extension.',
  TAB_UNAVAILABLE: 'Không thể truy cập tab. Hãy tải lại trang và mở lại extension.',
  TAB_CHANGED: 'Tab đã chuyển trang. Hãy quay lại E-learning.',
  TAB_LOADING: 'Trang đang tải. Hãy đợi trang tải xong rồi thử lại.',
  INVALID_CONNECTION: 'Kết nối tab không hợp lệ.',
  OBSERVER_NOT_READY: 'Hãy tải lại tab E-learning sau khi Reload extension, đợi danh sách môn trên trang xuất hiện rồi mở lại popup.',
  WAIT_FOR_PAGE_REQUEST: 'Chưa nhận request enrolled của trang. Hãy vào trang có danh sách khóa học hoặc tải lại tab, đợi danh sách xuất hiện rồi bấm lại.',
  PAGE_REQUEST_LOADING: 'Trang đang tải danh sách môn học. Hãy đợi rồi bấm lại.',
  PAGE_REQUEST_TIMEOUT: 'Request của trang chưa hoàn tất sau 15 giây. Hãy kiểm tra mạng rồi tải lại tab.',
  STALE_RESPONSE: 'Dữ liệu đã quá 5 phút. Hãy tải lại tab để trang lấy danh sách mới rồi bấm lại.',
  TENANT_REQUIRED: 'Request của trang vẫn báo thiếu Tenant ID. Hãy tải lại trang và kiểm tra có request enrolled thành công không. Extension không tự đoán tenant hoặc header.',
  AUTH_REQUIRED: 'Request của trang trả 401: phiên đăng nhập có thể đã hết hạn. Hãy đăng nhập lại trên tab E-learning rồi tải lại danh sách.',
  FORBIDDEN: 'Request của trang trả 403: truy cập bị từ chối. Hãy kiểm tra quyền truy cập trên trang E-learning.',
  HTTP_ERROR: 'API trả lỗi HTTP. Hãy thử lại sau.',
  NETWORK_ERROR: 'Request của trang không thành công do lỗi mạng hoặc bị hủy. Hãy tải lại tab.',
  SESSION_EXPIRED: 'Phiên đăng nhập đã hết hạn hoặc không còn hợp lệ. Hãy đăng nhập lại trên tab E-learning.',
  INVALID_RESPONSE: 'Response API không đúng cấu trúc đã xác minh.'
};
const ui = Object.fromEntries(['connection', 'load', 'message', 'course-select', 'lesson-count',
  'lesson-message', 'lessons', 'uncertain-panel', 'uncertain-summary', 'uncertain-lessons',
  'lesson-source', 'batch-status', 'other-course'].map(id => [id, document.getElementById(id)]));
const attempts = new Map();
let lastDetailKey = '';
let optionsKey = '';
let refreshing = false;
let closed = false;
let timer;
let revision = 0;

function setStatus(element, text, state = '') {
  element.textContent = text;
  element.dataset.state = state;
}

function clearLessons() {
  ui.lessons.replaceChildren();
  ui['uncertain-lessons'].replaceChildren();
  ui['uncertain-panel'].hidden = true;
  ui['lesson-count'].textContent = '0 bài';
  ui['lesson-source'].textContent = '';
}
function appendLessons(list, items, runnable = true) {
  for (const item of items) {
    const row = document.createElement('li');
    const icon = document.createElement('span');
    icon.className = 'document-icon';
    icon.textContent = '▤';
    const copy = document.createElement('div');
    copy.className = 'lesson-copy';
    const title = document.createElement('span');
    title.className = 'lesson-title';
    title.textContent = item.title;
    const meta = document.createElement('span');
    meta.className = 'metadata';
    meta.textContent = [item.section, item.lesson].filter(Boolean).join(' · ');
    copy.append(title, meta);
    if (item.reason) {
      const reason = document.createElement('span');
      reason.className = 'metadata';
      reason.textContent = item.reason;
      copy.append(reason);
    }
    row.append(icon, copy);
    if (runnable) {
      const run = document.createElement('button');
      run.className = 'button button--primary run';
      run.type = 'button';
      run.textContent = '▶ Run';
      run.disabled = true;
      run.title = 'Chức năng chạy bài giảng chưa được triển khai';
      row.append(run);
    }
    list.append(row);
  }
}
function pending(counts) {
  return counts && counts.openIncomplete + counts.closedIncomplete + counts.unknown > 0;
}
function updateCourses(result, batch) {
  const candidates = result.courses.filter(course => typeof course.code === 'string' && course.code);
  const courses = candidates.map(course => ({ ...course, status: batch.courses.find(s => s.code === course.code) }));
  const remaining = courses.filter(course => pending(course.status?.counts));
  const unresolved = courses.filter(course => !course.status?.counts);
  const visible = courses.filter(course => pending(course.status?.counts) || !course.status?.counts);
  const key = JSON.stringify(visible.map(course => [course.code, course.name, course.status?.state]));
  if (key !== optionsKey) {
    const selected = ui['course-select'].value;
    ui['course-select'].replaceChildren();
    for (const course of visible) {
      const option = document.createElement('option');
      option.value = course.code;
      const suffix = course.status?.state === 'error' ? ' — lỗi tải dữ liệu' : !course.status?.counts ? ' — đang kiểm tra' : '';
      option.textContent = course.name + suffix;
      ui['course-select'].append(option);
    }
    if (visible.some(course => course.code === selected)) ui['course-select'].value = selected;
    if (!visible.length) {
      const option = document.createElement('option');
      option.value = '';
      option.textContent = candidates.length ? 'Không còn bài giảng cần học' : 'Chưa có môn học';
      ui['course-select'].append(option);
    }
    ui['course-select'].disabled = !visible.length;
    if (selected !== ui['course-select'].value) { revision++; lastDetailKey = ''; clearLessons(); }
    optionsKey = key;
  }
  ui.message.dataset.state = '';
  ui.message.textContent = unresolved.length
    ? `Đã tìm thấy ${remaining.length} môn còn bài giảng chưa hoàn thành · ${unresolved.length} môn chưa xác định`
    : remaining.length ? `Đã lọc ${remaining.length} môn còn bài giảng chưa hoàn thành`
    : candidates.length ? 'Không còn bài giảng chưa hoàn thành trong các môn đã nhận' : 'Chưa có môn học trong danh sách';
  ui['batch-status'].textContent = `${courses.length - unresolved.length}/${courses.length} môn đã kiểm tra · ${batch.active} đang tải`;
  return courses.find(course => course.code === ui['course-select'].value)?.status;
}
async function refreshAutomatic(force = false) {
  if (refreshing || closed) return;
  refreshing = true;
  ui.load.disabled = true;
  try {
    const connection = await connectToActiveTab();
    const result = await loadEnrolledCourses(connection);
    const batch = await readAutomaticState(connection);
    setStatus(ui.connection, 'Đã đăng nhập', 'connected');
    const status = updateCourses(result, batch);
    const code = ui['course-select'].value;
    if (!code) {
      clearLessons();
      setStatus(ui['lesson-message'], result.courses.length ? 'Không còn bài giảng chưa hoàn thành.' : 'Danh sách môn học đang trống.', result.courses.length ? 'complete' : '');
      return;
    }
    if (status && status.state !== 'ready' && !(force && status.state === 'error')) {
      clearLessons();
      setStatus(ui['lesson-message'], errors[status.error] || errors[batch.state] || 'Đang tự tải và kiểm tra bài giảng…', status.state === 'error' ? 'error' : 'loading');
      return;
    }
    const fresh = force || !attempts.has(code) || Date.now() - attempts.get(code) >= 15000;
    const key = `${code}:${status?.receivedAt}:${Math.floor(Date.now() / 60000)}`;
    if (!fresh && key === lastDetailKey) return;
    const requestRevision = revision;
    if (fresh) attempts.set(code, Date.now());
    setStatus(ui['lesson-message'], 'Đang cập nhật tiến độ bài giảng…', 'loading');
    const detail = await loadCourseLessons(connection, code, fresh);
    if (closed || requestRevision !== revision || code !== ui['course-select'].value) return;
    clearLessons();
    appendLessons(ui.lessons, detail.openIncomplete);
    appendLessons(ui['uncertain-lessons'], detail.uncertain, false);
    ui['uncertain-panel'].hidden = !detail.uncertain.length;
    ui['uncertain-summary'].textContent = `${detail.uncertain.length} bài giảng cần kiểm tra điều kiện`;
    ui['lesson-count'].textContent = `${detail.openIncomplete.length} bài`;
    const closedCount = detail.counts.closedIncomplete;
    ui['lesson-message'].textContent = detail.openIncomplete.length ? `${detail.openIncomplete.length} bài giảng có thể học`
      : detail.uncertain.length || closedCount ? 'Chưa có bài giảng đủ điều kiện mở.' : 'Đã hoàn thành toàn bộ bài giảng của môn này.';
    if (closedCount) ui['lesson-message'].textContent += ` ${closedCount} bài chưa hoàn thành đang bị khóa hoặc ngoài lịch mở.`;
    ui['lesson-message'].dataset.state = !detail.openIncomplete.length && !detail.uncertain.length && !closedCount ? 'complete' : '';
    ui['lesson-source'].textContent = `Cập nhật lúc ${new Date(detail.receivedAt).toLocaleTimeString('vi-VN')}`;
    lastDetailKey = `${code}:${detail.receivedAt}:${Math.floor(Date.now() / 60000)}`;
  } catch (error) {
    clearLessons();
    lastDetailKey = '';
    setStatus(ui.message, errors[error.code] || 'Không thể cập nhật dữ liệu E-learning.', 'error');
    setStatus(ui['lesson-message'], '');
    if (['AUTH_REQUIRED', 'FORBIDDEN', 'TENANT_REQUIRED', 'WRONG_ORIGIN', 'NO_TAB', 'TAB_CHANGED'].includes(error.code)) {
      setStatus(ui.connection, 'Chưa kết nối');
      ui['course-select'].replaceChildren();
      ui['course-select'].disabled = true;
      optionsKey = '';
    }
  } finally {
    refreshing = false;
    ui.load.disabled = false;
  }
}
ui['course-select'].addEventListener('change', () => {
  revision++;
  clearLessons();
  lastDetailKey = '';
  attempts.delete(ui['course-select'].value);
  refreshAutomatic();
});
ui['other-course'].addEventListener('click', () => { ui['course-select'].focus(); });
ui.load.addEventListener('click', () => refreshAutomatic(true));
async function poll() {
  await refreshAutomatic();
  if (!closed) timer = setTimeout(poll, 1000);
}
window.addEventListener('pagehide', () => { closed = true; clearTimeout(timer); });
poll();
