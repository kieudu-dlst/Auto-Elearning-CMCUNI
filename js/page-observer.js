// Theo dõi phiên của trang và tự tải chi tiết môn bằng GET, tối đa 3 request.
(() => {
  'use strict';
  if (location.origin !== 'https://elearning.cmcu.edu.vn') return;
  const key = '__ELEARNING_API_TESTER_V1__';
  if (Object.hasOwn(window, key)) return;
  const enrolledURL = 'https://api.elearning.cmcu.edu.vn/api/Courses/enrolled?timeSort=true';
  const model = globalThis.ElearningLessonModel;
  const createSlot = () => ({ sequence: 0, snapshot: { error: 'WAIT_FOR_PAGE_REQUEST' }, receivedAt: 0, startedAt: 0 });
  const enrolled = createSlot();
  const details = new Map();
  let latestCode = null;
  const originalFetch = window.fetch;
  const limit = 3;
  const headerNames = ['authorization', 'x-tenant-id', 'client-device', 'client-device-type', 'client-host-name', 'accept'];
  let generation = 0;
  let queue = [];
  let active = 0;
  const controllers = new Set();
  let sessionHeaders = null; // Chỉ trong closure MAIN world, không xuất qua bridge.
  let batch = { state: 'waiting', courses: [] };
  function captureHeaders(input) {
    try {
      const source = new Headers(input);
      const captured = new Headers();
      for (const name of headerNames) if (source.has(name)) captured.set(name, source.get(name));
      return captured;
    } catch { return new Headers(); }
  }
  function stopBatch(reason) {
    generation++;
    queue = [];
    sessionHeaders = null;
    for (const controller of controllers) controller.abort();
    batch.state = reason;
    for (const course of batch.courses) if (['queued', 'loading'].includes(course.state)) course.state = 'cancelled';
  }
  function startBatch(courses, headers) {
    const codes = [...new Set(courses.map(course => course.code).filter(code => typeof code === 'string' && code))];
    const sameHeaders = sessionHeaders && headerNames.every(name => sessionHeaders.get(name) === headers?.get(name));
    if (sameHeaders && ['loading', 'complete'].includes(batch.state) &&
        JSON.stringify(codes) === JSON.stringify(batch.courses.map(course => course.code)) &&
        Date.now() - batch.startedAt < 300000) return;
    stopBatch('cancelled');
    details.clear();
    sessionHeaders = headers;
    batch = { state: 'loading', startedAt: Date.now(), courses: codes.map(code => ({ code, state: 'queued' })) };
    if (!codes.length) { batch.state = 'complete'; return; }
    // Không tự dựng tenant/token khi chưa quan sát được từ request thành công.
    if (!headers || (!headers.has('x-tenant-id') && !headers.has('authorization'))) {
      batch.state = 'AUTH_CONTEXT_MISSING';
      sessionHeaders = null;
      return;
    }
    queue = batch.courses.map(course => ({ course, generation }));
    pump();
  }
  function pump() {
    while (active < limit && queue.length) {
      const task = queue.shift();
      if (task.generation !== generation) continue;
      active++;
      task.course.state = 'loading';
      runTask(task).finally(() => { active--; pump(); });
    }
    if (batch.state === 'loading' && !queue.length && active === 0) {
      batch.state = 'complete';
    }
  }
  async function runTask(task) {
    const controller = new AbortController();
    controllers.add(controller);
    const timer = setTimeout(() => controller.abort(), 15000);
    const url = `https://api.elearning.cmcu.edu.vn/api/Courses/course-detail?CourseCode=${encodeURIComponent(task.course.code)}&IsGT=false`;
    const previousCode = latestCode;
    const tracked = target(url, 'GET');
    latestCode = previousCode;
    const id = begin(tracked);
    // Các request tự động không thay đổi môn hiện tại dùng làm fallback popup.
    try {
      const response = await Reflect.apply(originalFetch, window, [url, {
        method: 'GET', headers: new Headers(sessionHeaders), credentials: 'include',
        redirect: 'error', cache: 'no-store', signal: controller.signal
      }]);
      let body;
      try { body = await response.json(); } catch { /* Không log response thô. */ }
      if (task.generation !== generation) return;
      if (controller.signal.aborted) throw new Error('TIMEOUT');
      const value = normalize(response.status, body, task.course.code);
      finish(tracked, id, value);
      task.course.state = value.error ? 'error' : 'ready';
      if (value.error) task.course.error = value.error;
      if (['AUTH_REQUIRED', 'FORBIDDEN', 'TENANT_REQUIRED'].includes(value.error)) {
        const reason = value.error;
        stopBatch(reason);
        details.clear(); // Không hiển thị dữ liệu của phiên đã bị từ chối.
        enrolled.snapshot = { error: reason };
      }
    } catch {
      if (task.generation !== generation) return;
      const error = controller.signal.aborted ? 'PAGE_REQUEST_TIMEOUT' : 'NETWORK_ERROR';
      finish(tracked, id, { error });
      task.course.state = 'error';
      task.course.error = error;
    } finally { clearTimeout(timer); controllers.delete(controller); }
  }
  function address(url, method) {
    try {
      if (String(method).toUpperCase() !== 'GET') return null;
      const parsed = new URL(url, location.href);
      if (parsed.href === enrolledURL) return enrolledURL;
      if (parsed.origin !== 'https://api.elearning.cmcu.edu.vn' ||
          parsed.pathname !== '/api/Courses/course-detail' ||
          (parsed.searchParams.has('IsGT') && parsed.searchParams.get('IsGT') !== 'false')) return null;
      const code = parsed.searchParams.get('CourseCode');
      return code ? `https://api.elearning.cmcu.edu.vn/api/Courses/course-detail?CourseCode=${encodeURIComponent(code)}&IsGT=false` : null;
    } catch { return null; }
  }
  function target(url, method) {
    try {
      const safeAddress = address(url, method);
      if (!safeAddress) return null;
      const parsed = new URL(safeAddress);
      if (parsed.href === enrolledURL) return { slot: enrolled, code: null };
      if (parsed.origin !== 'https://api.elearning.cmcu.edu.vn' ||
          parsed.pathname !== '/api/Courses/course-detail' ||
          (parsed.searchParams.has('IsGT') && parsed.searchParams.get('IsGT') !== 'false')) return null;
      const code = parsed.searchParams.get('CourseCode');
      if (!code) return null;
      if (!details.has(code)) {
        details.set(code, createSlot());
      }
      latestCode = code;
      return { slot: details.get(code), code };
    } catch { return null; }
  }
  function begin(tracked) {
    const slot = tracked.slot;
    slot.snapshot = { error: 'PAGE_REQUEST_LOADING' };
    slot.receivedAt = 0;
    slot.startedAt = Date.now();
    return ++slot.sequence;
  }
  function finish(tracked, id, value, headers) {
    if (id !== tracked.slot.sequence) return;
    tracked.slot.snapshot = value;
    tracked.slot.receivedAt = Date.now();
    if (value.detail) tracked.slot.course = {
      name: value.detail.courseTitle, code: value.detail.courseCode,
      ...(value.detail.id == null ? {} : { id: value.detail.id })
    };
    if (tracked.code && value.detail && headers &&
        (headers.has('authorization') || headers.has('x-tenant-id'))) sessionHeaders = headers;
    // Không dùng chi tiết cũ sau khi enrolled báo lỗi phiên.
    if (['AUTH_REQUIRED', 'FORBIDDEN', 'TENANT_REQUIRED'].includes(value.error)) {
      stopBatch(value.error);
      details.clear();
      enrolled.snapshot = { error: value.error };
    }
    if (!tracked.code && value.result) startBatch(value.result.courses, headers);
  }
  function normalize(status, body, code) {
    if (status === 401 || body?.status === 401) return { error: 'AUTH_REQUIRED' };
    if (status === 403 || body?.status === 403) return { error: 'FORBIDDEN' };
    if (body?.error === 'Tenant ID is missing.') return { error: 'TENANT_REQUIRED' };
    if (status === 0) return { error: 'NETWORK_ERROR' };
    if (status !== 200) return { error: 'HTTP_ERROR' };
    if (!body || body.error != null || body.status !== 200) return { error: 'INVALID_RESPONSE' };
    if (code) {
      try { return { detail: model.normalize(body.data, code) }; }
      catch { return { error: 'INVALID_RESPONSE' }; }
    }
    if (!Array.isArray(body.data)) return { error: 'INVALID_RESPONSE' };
    const scalar = value => typeof value === 'string' || (typeof value === 'number' && Number.isFinite(value));
    const courses = [];
    for (const course of body.data) {
      if (!course || typeof course.title !== 'string' ||
          (course.id != null && !scalar(course.id)) || (course.code != null && !scalar(course.code))) {
        return { error: 'INVALID_RESPONSE' };
      }
      const item = { name: course.title };
      if (course.id != null) item.id = course.id;
      if (course.code != null) item.code = course.code;
      courses.push(item);
    }
    return { result: { courses, total: null, complete: false } };
  }
  function readSlot(slot, detail = false) {
    if (!slot) return { error: 'WAIT_FOR_DETAIL_REQUEST' };
    if (slot.snapshot.error === 'PAGE_REQUEST_LOADING' && Date.now() - slot.startedAt > 15000) {
      return { error: 'PAGE_REQUEST_TIMEOUT' };
    }
    if (detail && slot.receivedAt && Date.now() - slot.receivedAt > 300000) return { error: 'STALE_RESPONSE' };
    if (detail && slot.snapshot.detail) {
      return structuredClone({ result: model.evaluate(slot.snapshot.detail), receivedAt: slot.receivedAt });
    }
    return structuredClone({ ...slot.snapshot, receivedAt: slot.receivedAt });
  }
  Object.defineProperty(window, key, {
    value: Object.freeze({
      read() {
        // Trang chi tiết có thể không gọi enrolled: vẫn cho chọn môn hiện tại.
        if (enrolled.snapshot.error === 'WAIT_FOR_PAGE_REQUEST' && latestCode) {
          const slot = details.get(latestCode);
          if (slot?.course) {
            return structuredClone({ result: { courses: [slot.course], total: null, complete: false },
              receivedAt: slot.receivedAt || slot.startedAt, source: 'current-course' });
          }
        }
        return readSlot(enrolled);
      },
      async readDetail(code, refresh = false) {
        if (refresh) {
          if (!details.has(code)) return { error: 'WAIT_FOR_DETAIL_REQUEST' };
          if (!sessionHeaders) return { error: 'AUTH_CONTEXT_MISSING' };
          // Cùng hàng đợi với đợt tự tải, vẫn giới hạn 3 GET.
          let course = batch.courses.find(course => course.code === code);
          if (!course) { course = { code, state: 'ready' }; batch.courses.push(course); }
          if (!['queued', 'loading'].includes(course.state)) {
            course.state = 'queued';
            delete course.error;
            batch.state = 'loading';
            queue.push({ course, generation });
            pump();
          }
          const requestedGeneration = generation;
          while (['queued', 'loading'].includes(course.state) && requestedGeneration === generation) {
            await new Promise(resolve => setTimeout(resolve, 50));
          }
          if (requestedGeneration !== generation) return { error:
            ['AUTH_REQUIRED', 'FORBIDDEN', 'TENANT_REQUIRED'].includes(batch.state) ? batch.state : 'STALE_RESPONSE' };
        }
        return readSlot(details.get(code), true);
      },
      readBatch() {
        const courses = batch.courses.map(course => {
          const slot = details.get(course.code);
          return { ...course, receivedAt: slot?.receivedAt || 0,
            counts: slot?.snapshot.detail ? model.evaluate(slot.snapshot.detail).counts : null };
        });
        // Trang mở thẳng môn học cũng có tóm tắt, không cần enrolled trước.
        if (!courses.length && latestCode && details.get(latestCode)?.course) {
          const slot = details.get(latestCode);
          courses.push({ code: latestCode, state: slot.snapshot.detail ? 'ready' : 'loading',
            receivedAt: slot.receivedAt,
            counts: slot.snapshot.detail ? model.evaluate(slot.snapshot.detail).counts : null });
        }
        return structuredClone({ ...batch, courses, limit, active, queued: queue.length });
      }
    }), configurable: false, writable: false, enumerable: false
  });
  window.fetch = function (...args) {
    const [input, init] = args;
    const isRequest = input instanceof Request;
    const tracked = target(isRequest ? input.url : input, init?.method ?? (isRequest ? input.method : 'GET'));
    const id = tracked ? begin(tracked) : 0;
    const headers = tracked ? captureHeaders(init?.headers ?? (isRequest ? input.headers : undefined)) : null;
    let promise;
    try { promise = Reflect.apply(originalFetch, this, args); }
    catch (error) {
      if (tracked) finish(tracked, id, { error: 'NETWORK_ERROR' });
      throw error;
    }
    if (tracked) promise.then(async response => {
      let body;
      try { body = await response.clone().json(); } catch { /* Không chuyển lỗi thô. */ }
      finish(tracked, id, normalize(response.status, body, tracked.code), headers);
    }, () => finish(tracked, id, { error: 'NETWORK_ERROR' })).catch(() => {
      finish(tracked, id, { error: 'INVALID_RESPONSE' });
    });
    return promise;
  };
  const originalOpen = XMLHttpRequest.prototype.open;
  const originalSend = XMLHttpRequest.prototype.send;
  const originalSetHeader = XMLHttpRequest.prototype.setRequestHeader;
  const requests = new WeakMap();
  XMLHttpRequest.prototype.open = function (method, url, ...rest) {
    const result = Reflect.apply(originalOpen, this, [method, url, ...rest]);
    // Chỉ xác định slot khi send, tránh open() không gửi làm đổi môn hiện tại.
    // Không giữ URL của các request khác hoặc query ngoài mã môn.
    const safeAddress = address(url, method);
    requests.set(this, safeAddress ? { url: safeAddress, headers: new Headers() } : null);
    return result;
  };
  XMLHttpRequest.prototype.setRequestHeader = function (name, value) {
    const result = Reflect.apply(originalSetHeader, this, [name, value]);
    const request = requests.get(this);
    const lower = String(name).toLowerCase();
    if (request && headerNames.includes(lower)) request.headers.append(lower, value);
    return result;
  };
  XMLHttpRequest.prototype.send = function (...args) {
    const request = requests.get(this);
    const tracked = request ? target(request.url, 'GET') : null;
    const id = tracked ? begin(tracked) : 0;
    const onEnd = () => {
      let body;
      try {
        if (this.responseType === 'json') body = this.response;
        else if (!this.responseType || this.responseType === 'text') body = JSON.parse(this.responseText);
      } catch { /* Không chuyển lỗi thô. */ }
      const headers = request.headers;
      request.headers = null;
      finish(tracked, id, normalize(this.status, body, tracked.code), headers);
    };
    if (tracked) this.addEventListener('loadend', onEnd, { once: true });
    try { return Reflect.apply(originalSend, this, args); }
    catch (error) {
      if (tracked) { this.removeEventListener('loadend', onEnd); finish(tracked, id, { error: 'NETWORK_ERROR' }); }
      throw error;
    }
  };
})();
