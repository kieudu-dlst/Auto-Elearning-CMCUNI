import { connectToActiveTab } from './tab-connection.js';
import { loadEnrolledCourses, loadCourseLessons, readAutomaticState, startLessonRun, stopLessonRun } from './api-adapter.js';
import { createCoursePicker } from './course-picker.js';
const errors = {
  RUN_IN_PROGRESS: 'Đợt chạy đang diễn ra. Hãy đợi hoặc bấm DỪNG.',
  SIGNER_NOT_READY: 'Chưa tải được cấu hình checksum. Hãy tải lại extension và tab.',
  COMPLETION_NOT_CONFIRMED: 'Server chưa xác nhận hoàn thành bài này.',
  RATE_LIMITED: 'Server giới hạn tốc độ (429). Hãy thử lại sau.',
  LESSON_NO_LONGER_OPEN: 'Bài không còn nằm trong danh sách chưa hoàn thành.',
  PREPARATION_NOT_READY: 'Chưa đọc được cấu hình slide của bài.',
  OBSERVER_OUTDATED: 'Tab đang chạy bộ lọc cũ. Hãy tải lại tab E-learning (Ctrl + R), rồi mở lại Kieu để chỉ lọc bài giảng.',
  AUTH_CONTEXT_MISSING: 'Chưa có ngữ cảnh phiên để tải tiến độ mới. Hãy tải lại tab E-learning.',
  WAIT_FOR_DETAIL_REQUEST: 'Chi tiết môn chưa sẵn sàng. Tool sẽ tự tải sau khi nhận danh sách enrolled từ trang chính.',
  NO_TAB: 'Không tìm thấy tab có thể truy cập.',
  WRONG_ORIGIN: 'Hãy truy cập E-learning rồi mở lại extension.',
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
  'lesson-source', 'batch-status', 'run-status', 'run-all', 'run-all-label', 'run-all-badge', 'open-elearning'].map(id => [id, document.getElementById(id)]));
const attempts = new Map();
const coursePicker = createCoursePicker(ui['course-select']);
let lastDetailKey = '';
let optionsKey = '';
let refreshing = false;
let closed = false;
let timer;
let revision = 0;
let execution = { status: 'idle', jobs: [], revision: 0 };
let startingRun = false;

function renderExecution(courseCount) {
  const running = execution.status === 'running';
  ui['run-all'].disabled = startingRun || !courseCount;
  ui['run-all-label'].textContent = running ? 'DỪNG' : 'CHẠY TẤT CẢ';
  ui['run-all-badge'].textContent = running ? `${execution.completed}/${execution.total} bài` : 'Tối đa 3 bài';
  ui['run-all'].title = running ? 'Dừng gửi các request tiếp theo' : 'Chạy các bài giảng chưa hoàn thành trong tất cả môn';
  ui['run-status'].hidden = execution.status === 'idle';
  if (execution.status === 'idle') return;
  const text = running ? `Đang xử lý: ${execution.completed}/${execution.total} bài đã được server xác nhận · ${execution.failed} lỗi`
    : execution.status === 'cancelled' ? `Đã dừng. ${execution.completed} bài được xác nhận trước khi dừng.`
    : `Đã xử lý: ${execution.completed}/${execution.total} bài hoàn thành · ${execution.failed} lỗi · ${execution.skipped} mục bỏ qua/chưa đủ dữ liệu.`;
  setStatus(ui['run-status'], text, execution.status === 'complete' ? 'complete' : execution.status === 'partial' ? 'error' : '');
}

async function beginRun(lessonItemId = null) {
  if (startingRun) return;
  startingRun = true;
  ui['run-all'].disabled = true;
  try {
    const connection = await connectToActiveTab();
    await startLessonRun(connection, lessonItemId ? { courseCode: ui['course-select'].value, lessonItemId } : {});
    lastDetailKey = '';
  } catch (error) { setStatus(ui.message, errors[error.code] || 'Không thể bắt đầu đợt chạy.', 'error'); }
  finally { startingRun = false; }
  await refreshAutomatic();
}

function setStatus(element, text, state = '') {
  element.textContent = text;
  element.dataset.state = state;
  if (element === ui.message) ui['open-elearning'].hidden = true;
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
    if (item.preparation) {
      const info = document.createElement('span');
      info.className = 'metadata';
      const p = item.preparation;
      info.textContent = p.state === 'ready' ? `${p.totalSlides} slide`
        : p.state === 'error' ? 'Chưa đọc được số slide. Kiểm tra quyền tải nội dung hoặc cấu trúc bài.'
        : 'Đang đọc số slide và chuẩn bị các mốc tiến độ…';
      copy.append(info);
    }
    if (item.reason) {
      const reason = document.createElement('span');
      reason.className = 'metadata';
      reason.textContent = item.reason;
      copy.append(reason);
    }
    row.append(icon, copy);
    if (runnable) {
      const job = execution.jobs.find(job => job.courseCode === ui['course-select'].value && job.lessonItemId === item.id);
      const run = document.createElement('button');
      run.className = 'button button--primary run';
      run.type = 'button';
      run.textContent = job?.state === 'complete' ? '✓ Xong' : job?.state === 'running' ? `${job.progress}%`
        : job?.state === 'verifying' ? 'Kiểm tra' : job?.state === 'queued' ? 'Đang chờ' : job?.state === 'error' ? 'Thử lại' : '▶ Run';
      run.disabled = startingRun || execution.status === 'running' || job?.state === 'complete' || item.preparation?.state !== 'ready';
      run.dataset.state = job?.state || '';
      run.title = job?.error ? errors[job.error] || 'Không thể xử lý bài này. Hãy thử lại.' : 'Chạy và xác minh hoàn thành bài giảng';
      run.addEventListener('click', () => beginRun(item.id));
      row.append(run);
    }
    list.append(row);
  }
}
function pending(counts) {
  return counts && counts.openIncomplete + counts.closedIncomplete + counts.unknown > 0;
}
function courseLabel(course) {
  const status = course.status;
  if (status?.state === 'error') return `${course.name} — lỗi tải dữ liệu`;
  if (!status?.counts) return `${course.name} — đang kiểm tra`;
  if (pending(status.counts)) return course.name;
  return `${course.name} — ${status.counts.completed ? 'đã học xong bài giảng' : 'không có bài giảng'}`;
}
function updateCourses(result, batch) {
  const candidates = result.courses.filter(course => typeof course.code === 'string' && course.code);
  const courses = candidates.map(course => ({ ...course, status: batch.courses.find(s => s.code === course.code) }));
  const remaining = courses.filter(course => pending(course.status?.counts));
  const unresolved = courses.filter(course => !course.status?.counts);
  const key = JSON.stringify(courses.map(course => [course.code, courseLabel(course)]));
  if (key !== optionsKey) {
    const selected = ui['course-select'].value;
    ui['course-select'].replaceChildren();
    const placeholder = document.createElement('option');
    placeholder.value = '';
    placeholder.textContent = courses.length ? 'Chọn môn để xem bài giảng' : 'Chưa có môn học';
    ui['course-select'].append(placeholder);
    for (const course of courses) {
      const option = document.createElement('option');
      option.value = course.code;
      option.textContent = courseLabel(course);
      ui['course-select'].append(option);
    }
    ui['course-select'].value = courses.some(course => course.code === selected) ? selected : '';
    ui['course-select'].disabled = !courses.length;
    coursePicker.sync();
    if (selected !== ui['course-select'].value) { revision++; lastDetailKey = ''; clearLessons(); }
    optionsKey = key;
  }
  ui.message.dataset.state = '';
  ui['open-elearning'].hidden = true;
  ui.message.textContent = unresolved.length
    ? `Đã nhận ${courses.length} môn · ${unresolved.length} môn đang kiểm tra tiến độ`
    : candidates.length ? `Đã nhận ${courses.length} môn · ${remaining.length} môn còn bài giảng chưa hoàn thành` : 'Chưa có môn học trong danh sách';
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
    execution = batch.execution || { status: 'idle', jobs: [], revision: 0 };
    renderExecution(result.courses.length);
    setStatus(ui.connection, 'Đã đăng nhập', 'connected');
    const status = updateCourses(result, batch);
    const code = ui['course-select'].value;
    if (!code) {
      clearLessons();
      setStatus(ui['lesson-message'], result.courses.length ? 'Chọn một môn học để xem bài giảng và tiến độ.' : 'Danh sách môn học đang trống.');
      return;
    }
    if (status && status.state !== 'ready' && !(force && status.state === 'error')) {
      clearLessons();
      setStatus(ui['lesson-message'], errors[status.error] || errors[batch.state] || 'Đang tự tải và kiểm tra bài giảng…', status.state === 'error' ? 'error' : 'loading');
      return;
    }
    const fresh = execution.status !== 'running' && (force || !attempts.has(code) || Date.now() - attempts.get(code) >= 15000);
    const key = `${code}:${status?.receivedAt}:${batch.preparationRevision}:${execution.revision}:${Math.floor(Date.now() / 60000)}`;
    if (!fresh && key === lastDetailKey) return;
    const requestRevision = revision;
    if (fresh) attempts.set(code, Date.now());
    setStatus(ui['lesson-message'], 'Đang cập nhật tiến độ bài giảng…', 'loading');
    const detail = await loadCourseLessons(connection, code, fresh);
    if (closed || requestRevision !== revision || code !== ui['course-select'].value) return;
    clearLessons();
    const rows = [...detail.openIncomplete];
    for (const job of execution.jobs) {
      if (job.courseCode === code && job.state === 'complete' && !rows.some(item => item.id === job.lessonItemId)) {
        rows.push({ ...job, id: job.lessonItemId });
      }
    }
    appendLessons(ui.lessons, rows);
    appendLessons(ui['uncertain-lessons'], detail.uncertain, false);
    ui['uncertain-panel'].hidden = !detail.uncertain.length;
    ui['uncertain-summary'].textContent = `${detail.uncertain.length} bài giảng cần kiểm tra điều kiện`;
    ui['lesson-count'].textContent = `${detail.openIncomplete.length} bài`;
    const closedCount = detail.counts.closedIncomplete;
    ui['lesson-message'].textContent = detail.openIncomplete.length ? `${detail.openIncomplete.length} bài giảng chưa hoàn thành`
      : detail.uncertain.length || closedCount ? 'Chưa có bài giảng đủ điều kiện mở.' : 'Đã hoàn thành toàn bộ bài giảng của môn này.';
    if (closedCount) ui['lesson-message'].textContent += ` ${closedCount} bài chưa hoàn thành đang bị khóa hoặc ngoài lịch mở.`;
    ui['lesson-message'].dataset.state = !detail.openIncomplete.length && !detail.uncertain.length && !closedCount ? 'complete' : '';
    ui['lesson-source'].textContent = `Cập nhật lúc ${new Date(detail.receivedAt).toLocaleTimeString('vi-VN')}`;
    lastDetailKey = `${code}:${detail.receivedAt}:${batch.preparationRevision}:${execution.revision}:${Math.floor(Date.now() / 60000)}`;
  } catch (error) {
    clearLessons();
    ui['run-all'].disabled = execution.status !== 'running';
    lastDetailKey = '';
    setStatus(ui.message, errors[error.code] || 'Không thể cập nhật dữ liệu E-learning.', 'error');
    ui['open-elearning'].hidden = !['WRONG_ORIGIN', 'NO_TAB', 'TAB_CHANGED', 'AUTH_REQUIRED', 'SESSION_EXPIRED'].includes(error.code);
    setStatus(ui['lesson-message'], '');
    if (['OBSERVER_OUTDATED', 'AUTH_REQUIRED', 'FORBIDDEN', 'TENANT_REQUIRED', 'WRONG_ORIGIN', 'NO_TAB', 'TAB_CHANGED'].includes(error.code)) {
      setStatus(ui.connection, 'Chưa kết nối');
      ui['run-all'].disabled = true;
      ui['course-select'].replaceChildren();
      ui['course-select'].disabled = true;
      coursePicker.sync();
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
ui.load.addEventListener('click', () => refreshAutomatic(true));
ui['run-all'].addEventListener('click', async () => {
  if (execution.status !== 'running') return beginRun();
  try { await stopLessonRun(await connectToActiveTab()); lastDetailKey = ''; await refreshAutomatic(); }
  catch (error) { setStatus(ui.message, errors[error.code] || 'Không thể dừng đợt chạy.', 'error'); }
});
async function poll() {
  await refreshAutomatic();
  if (!closed) timer = setTimeout(poll, 1000);
}
window.addEventListener('pagehide', () => { closed = true; clearTimeout(timer); });
poll();
