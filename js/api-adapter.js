export class ApiError extends Error {
  constructor(code) { super(code); this.code = code; }
}

export async function readAutomaticState(connection) {
  if (!connection?.tabId || connection.origin !== 'https://elearning.cmcu.edu.vn') throw new ApiError('INVALID_CONNECTION');
  let results;
  try {
    results = await chrome.scripting.executeScript({ target: { tabId: connection.tabId }, world: 'MAIN',
      func: () => {
        if (location.origin !== 'https://elearning.cmcu.edu.vn') return null;
        return window.__ELEARNING_API_TESTER_V1__?.readBatch?.() ?? null;
      } });
  } catch { throw new ApiError('TAB_UNAVAILABLE'); }
  const result = results?.[0]?.result;
  if (!result || !Array.isArray(result.courses) || typeof result.state !== 'string' ||
      result.limit !== 3 || !Number.isInteger(result.active) || result.active < 0 || result.active > 3 ||
      !result.courses.every(course => typeof course.code === 'string' && typeof course.state === 'string')) {
    throw new ApiError('OBSERVER_NOT_READY');
  }
  return result;
}

// Đọc snapshot từ MAIN world: enrolled của trang và chi tiết được tải tự động.
// Không đưa header xác thực về extension/popup.
export async function loadEnrolledCourses(connection) {
  if (!connection?.tabId || connection.origin !== 'https://elearning.cmcu.edu.vn') {
    throw new ApiError('INVALID_CONNECTION');
  }
  let results;
  try {
    results = await chrome.scripting.executeScript({
      target: { tabId: connection.tabId }, world: 'MAIN',
      func: () => {
        if (location.origin !== 'https://elearning.cmcu.edu.vn') return { error: 'TAB_CHANGED' };
        const observer = window.__ELEARNING_API_TESTER_V1__;
        if (!observer || typeof observer.read !== 'function') return { error: 'OBSERVER_NOT_READY' };
        return observer.read();
      }
    });
  } catch { throw new ApiError('TAB_UNAVAILABLE'); }
  const payload = results?.[0]?.result;
  if (payload?.error) {
    const known = ['TAB_CHANGED', 'OBSERVER_NOT_READY', 'WAIT_FOR_PAGE_REQUEST',
      'PAGE_REQUEST_LOADING', 'PAGE_REQUEST_TIMEOUT', 'STALE_RESPONSE', 'AUTH_REQUIRED', 'FORBIDDEN',
      'TENANT_REQUIRED', 'HTTP_ERROR', 'NETWORK_ERROR', 'INVALID_RESPONSE'];
    throw new ApiError(known.includes(payload.error) ? payload.error : 'INVALID_RESPONSE');
  }
  const result = validateCourseResult(payload?.result);
  if (!Number.isSafeInteger(payload.receivedAt) || payload.receivedAt <= 0) {
    throw new ApiError('INVALID_RESPONSE');
  }
  return { ...result, receivedAt: payload.receivedAt,
    source: payload.source === 'current-course' ? 'current-course' : 'enrolled' };
}

export async function loadCourseLessons(connection, courseCode, refresh = false) {
  if (!connection?.tabId || connection.origin !== 'https://elearning.cmcu.edu.vn' ||
      typeof courseCode !== 'string' || !courseCode) throw new ApiError('INVALID_CONNECTION');
  let results;
  try {
    results = await chrome.scripting.executeScript({
      target: { tabId: connection.tabId }, world: 'MAIN', args: [courseCode, refresh],
      func: (code, fresh) => {
        if (location.origin !== 'https://elearning.cmcu.edu.vn') return { error: 'TAB_CHANGED' };
        const observer = window.__ELEARNING_API_TESTER_V1__;
        if (typeof observer?.readDetail !== 'function') return { error: 'OBSERVER_NOT_READY' };
        return observer.readDetail(code, fresh);
      }
    });
  } catch { throw new ApiError('TAB_UNAVAILABLE'); }
  const payload = results?.[0]?.result;
  if (payload?.error) {
    const known = ['AUTH_CONTEXT_MISSING', 'TAB_CHANGED', 'OBSERVER_NOT_READY', 'WAIT_FOR_DETAIL_REQUEST', 'WAIT_FOR_PAGE_REQUEST',
      'PAGE_REQUEST_LOADING', 'PAGE_REQUEST_TIMEOUT', 'STALE_RESPONSE', 'AUTH_REQUIRED', 'FORBIDDEN',
      'TENANT_REQUIRED', 'HTTP_ERROR', 'NETWORK_ERROR', 'INVALID_RESPONSE'];
    throw new ApiError(known.includes(payload.error) ? payload.error : 'INVALID_RESPONSE');
  }
  const r = payload?.result;
  const validItem = item => item && (typeof item.id === 'string' ||
    (typeof item.id === 'number' && Number.isFinite(item.id))) && typeof item.title === 'string' &&
    typeof item.section === 'string' && typeof item.lesson === 'string' &&
    (item.type === null || typeof item.type === 'string' ||
      (typeof item.type === 'number' && Number.isFinite(item.type)));
  if (!r || r.courseCode !== courseCode || typeof r.courseTitle !== 'string' ||
      !Array.isArray(r.openIncomplete) || !r.openIncomplete.every(validItem) ||
      !Array.isArray(r.uncertain) || !r.uncertain.every(item => validItem(item) && typeof item.reason === 'string') ||
      !r.counts || !['completed', 'closedIncomplete', 'unknown', 'openIncomplete']
        .every(key => Number.isSafeInteger(r.counts[key]) && r.counts[key] >= 0) ||
      r.counts.openIncomplete !== r.openIncomplete.length || r.counts.unknown !== r.uncertain.length ||
      !Number.isSafeInteger(payload.receivedAt) || payload.receivedAt <= 0) throw new ApiError('INVALID_RESPONSE');
  return { ...r, receivedAt: payload.receivedAt };
}

export function validateCourseResult(result) {
  const scalar = value => typeof value === 'string' ||
    (typeof value === 'number' && Number.isFinite(value));
  if (!result || !Array.isArray(result.courses) || typeof result.complete !== 'boolean' ||
      !(result.total === null || (Number.isSafeInteger(result.total) && result.total >= 0)) ||
      result.courses.some(course => !course || typeof course.name !== 'string' ||
        (course.id !== undefined && !scalar(course.id)) ||
        (course.code !== undefined && !scalar(course.code))) ||
      (result.total !== null && (result.total < result.courses.length ||
        (result.complete && result.total !== result.courses.length)))) {
    throw new ApiError('INVALID_RESPONSE');
  }
  return result;
}
