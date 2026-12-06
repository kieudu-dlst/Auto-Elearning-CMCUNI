// Theo dõi phiên của trang và tự tải chi tiết môn bằng GET, tối đa 3 request.
(() => {
  'use strict';
  if (location.origin !== 'https://elearning.cmcu.edu.vn') return;
  const key = '__ELEARNING_API_TESTER_V1__';
  if (Object.hasOwn(window, key)) return;
  const enrolledURL = 'https://api.elearning.cmcu.edu.vn/api/Courses/enrolled?timeSort=true';
  const model = globalThis.ElearningLessonModel;
  const presentationModel = globalThis.ElearningPresentationModel;
  const progressModel = globalThis.ElearningProgressModel;
  const createSlot = () => ({ sequence: 0, snapshot: { error: 'WAIT_FOR_PAGE_REQUEST' }, receivedAt: 0, startedAt: 0 });
  const enrolled = createSlot();
  const details = new Map();
  const preparations = new Map();
  let preparationRevision = 0;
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
  const runControllers = new Set();
  const runner = globalThis.ElearningLessonRunner?.create({
    enqueue: runWork => { queue.push({ runWork, generation }); pump(); },
    refreshCourse: refreshRunCourse,
    prepareLesson: prepareRunLesson,
    signPayload: fields => globalThis.ElearningProgressSigner(fields),
    postProgress: payload => requestRunJSON('https://api.elearning.cmcu.edu.vn/api/CourseLessonItems/item-progress', { method: 'POST', body: JSON.stringify(payload) }),
    eligible: (code, id) => {
      const detail = details.get(code)?.snapshot.detail;
      return detail && model.evaluate(detail).openIncomplete.some(item => item.id === id);
    },
    changed: () => { preparationRevision++; }
  });
  function captureHeaders(input) {
    try {
      const source = new Headers(input);
      const captured = new Headers();
      for (const name of headerNames) if (source.has(name)) captured.set(name, source.get(name));
      return captured;
    } catch { return new Headers(); }
  }
  function stopBatch(reason) {
    runner?.cancel(reason);
    generation++;
    queue = [];
    sessionHeaders = null;
    for (const controller of controllers) controller.abort();
    preparations.clear();
    preparationRevision++;
    batch.state = reason;
    for (const course of batch.courses) if (['queued', 'loading'].includes(course.state)) course.state = 'cancelled';
  }
  function startBatch(courses, headers) {
    const codes = [...new Set(courses.map(course => course.code).filter(code => typeof code === 'string' && code))];
    const sameHeaders = sessionHeaders && headerNames.every(name => sessionHeaders.get(name) === headers?.get(name));
    if (sameHeaders && ['loading', 'complete'].includes(batch.state) &&
        JSON.stringify(codes) === JSON.stringify(batch.courses.map(course => course.code)) &&
        (Date.now() - batch.startedAt < 300000 || runner?.running())) return;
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
      if (!task.runWork) (task.preparation || task.course).state = 'loading';
      runTask(task).finally(() => { active--; pump(); });
    }
    if (batch.state === 'loading' && !queue.length && active === 0) {
      batch.state = 'complete';
    }
  }
  async function runTask(task) {
    if (task.runWork) return runner.execute(task.runWork);
    if (task.preparation) return runPreparation(task);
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
  async function requestRunJSON(url, options = {}) {
    if (!sessionHeaders) throw new Error('AUTH_CONTEXT_MISSING');
    const requestedGeneration = generation;
    const controller = new AbortController();
    controllers.add(controller); runControllers.add(controller);
    const timer = setTimeout(() => controller.abort(), 15000);
    try {
      const headers = new Headers(sessionHeaders);
      if (!headers.has('Client-Host-Name')) headers.set('Client-Host-Name', 'elearning.cmcu.edu.vn');
      if (options.body) headers.set('Content-Type', 'application/json');
      const response = await Reflect.apply(originalFetch, window, [url, {
        method: 'GET', ...options, headers, credentials: 'include', redirect: 'error',
        cache: 'no-store', signal: controller.signal
      }]);
      const body = await response.json().catch(() => null);
      if (requestedGeneration !== generation) throw new Error('SESSION_CHANGED');
      const authError = response.status === 401 || body?.status === 401 ? 'AUTH_REQUIRED' :
        response.status === 403 || body?.status === 403 ? 'FORBIDDEN' :
        body?.error === 'Tenant ID is missing.' ? 'TENANT_REQUIRED' : null;
      if (authError) {
        stopBatch(authError); details.clear(); enrolled.snapshot = { error: authError };
        throw new Error(authError);
      }
      if (response.status === 429) throw new Error('RATE_LIMITED');
      if (!response.ok) throw new Error('HTTP_ERROR');
      if (!body || body.error != null || body.status !== 200) throw new Error('INVALID_RESPONSE');
      return body;
    } catch (error) {
      if (controller.signal.aborted) throw new Error('PAGE_REQUEST_TIMEOUT');
      const known = ['AUTH_CONTEXT_MISSING', 'SESSION_CHANGED', 'AUTH_REQUIRED', 'FORBIDDEN', 'TENANT_REQUIRED', 'RATE_LIMITED', 'HTTP_ERROR', 'INVALID_RESPONSE'];
      throw new Error(known.includes(error.message) ? error.message : 'NETWORK_ERROR');
    } finally {
      clearTimeout(timer); controllers.delete(controller); runControllers.delete(controller);
    }
  }
  async function refreshRunCourse(code) {
    const url = `https://api.elearning.cmcu.edu.vn/api/Courses/course-detail?CourseCode=${encodeURIComponent(code)}&IsGT=false`;
    const previousCode = latestCode;
    const tracked = target(url, 'GET');
    latestCode = previousCode;
    const sequence = begin(tracked);
    try {
      const body = await requestRunJSON(url);
      const value = normalize(200, body, code);
      if (value.error) throw new Error(value.error);
      finish(tracked, sequence, value);
      const course = batch.courses.find(course => course.code === code);
      if (course) { course.state = 'ready'; delete course.error; }
      return { ...model.evaluate(value.detail), courseId: value.detail.id,
        completedIds: value.detail.items.filter(item => item.completion === 'complete').map(item => item.id) };
    } catch (error) {
      finish(tracked, sequence, { error: error.message });
      throw error;
    }
  }
  async function prepareRunLesson(code, id) {
    const requestedGeneration = generation;
    const key = JSON.stringify([code, id]);
    let entry = preparations.get(key);
    while (entry?.state === 'loading') {
      await new Promise(resolve => setTimeout(resolve, 50));
      if (generation !== requestedGeneration) throw new Error('SESSION_CHANGED');
      entry = preparations.get(key);
    }
    if (entry?.state === 'ready') return entry;
    if (!entry) {
      entry = { courseCode: code, courseId: details.get(code)?.snapshot.detail?.id, lessonItemId: id, state: 'queued' };
      preparations.set(key, entry);
    }
    queue = queue.filter(task => task.preparation !== entry);
    entry.state = 'loading'; delete entry.error;
    await runPreparation({ preparation: entry, key, generation });
    if (generation !== requestedGeneration) throw new Error('SESSION_CHANGED');
    return entry;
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
    if (tracked.code && details.get(tracked.code) !== tracked.slot) return;
    if (id !== tracked.slot.sequence) return;
    tracked.slot.snapshot = value;
    tracked.slot.receivedAt = Date.now();
    if (value.detail) tracked.slot.course = {
      name: value.detail.courseTitle, code: value.detail.courseCode,
      ...(value.detail.id == null ? {} : { id: value.detail.id })
    };
    if (tracked.code && value.detail && headers &&
        (headers.has('authorization') || headers.has('x-tenant-id'))) sessionHeaders = headers;
    if (tracked.code && value.detail) schedulePreparations(value.detail);
    // Không dùng chi tiết cũ sau khi enrolled báo lỗi phiên.
    if (['AUTH_REQUIRED', 'FORBIDDEN', 'TENANT_REQUIRED'].includes(value.error)) {
      stopBatch(value.error);
      details.clear();
      enrolled.snapshot = { error: value.error };
    }
    if (!tracked.code && value.result) startBatch(value.result.courses, headers);
  }
  function schedulePreparations(detail) {
    if (!presentationModel || !progressModel || !sessionHeaders) return;
    const candidates = model.evaluate(detail).openIncomplete;
    const ids = new Set(candidates.map(item => item.id));
    for (const [key, entry] of preparations) {
      if (entry.courseCode === detail.courseCode && !ids.has(entry.lessonItemId)) {
        preparations.delete(key);
        preparationRevision++;
      }
    }
    for (const item of candidates) {
      const key = JSON.stringify([detail.courseCode, item.id]);
      if (preparations.has(key)) continue;
      const preparation = { courseCode: detail.courseCode, courseId: detail.id,
        lessonItemId: item.id, state: 'queued' };
      preparations.set(key, preparation);
      queue.push({ preparation, key, generation });
      preparationRevision++;
    }
    if (queue.length) { batch.state = 'loading'; pump(); }
  }
  async function runPreparation(task) {
    const entry = task.preparation;
    if (preparations.get(task.key) !== entry) return;
    const controller = new AbortController();
    controllers.add(controller);
    const timer = setTimeout(() => controller.abort(), 30000);
    try {
      const url = `https://api.elearning.cmcu.edu.vn/api/CourseLessons/item-content?CourseCode=${encodeURIComponent(entry.courseCode)}&LessonItemId=${encodeURIComponent(entry.lessonItemId)}`;
      const headers = new Headers(sessionHeaders);
      if (!headers.has('Client-Host-Name')) headers.set('Client-Host-Name', 'elearning.cmcu.edu.vn');
      const response = await Reflect.apply(originalFetch, window, [url, {
        method: 'GET', headers, credentials: 'include',
        redirect: 'error', cache: 'no-store', signal: controller.signal
      }]);
      const body = await response.json();
      if (task.generation !== generation || preparations.get(task.key) !== entry) return;
      const authError = response.status === 401 || body?.status === 401 ? 'AUTH_REQUIRED' :
        response.status === 403 || body?.status === 403 ? 'FORBIDDEN' :
        body?.error === 'Tenant ID is missing.' ? 'TENANT_REQUIRED' : null;
      if (authError) {
        stopBatch(authError);
        details.clear();
        enrolled.snapshot = { error: authError };
        return;
      }
      if (!response.ok || body?.status !== 200 || body.error != null ||
          body.data?.itemId !== entry.lessonItemId || body.data?.type !== 6) throw new Error('INVALID_ITEM_CONTENT');
      const info = await presentationModel.loadLessonSlideInfo(body.data, {
        fetchImpl: (url, options) => Reflect.apply(originalFetch, window, [url, { ...options, signal: controller.signal }])
      });
      if (task.generation !== generation || preparations.get(task.key) !== entry) return;
      entry.totalSlides = info.totalSlides;
      entry.totalItems = info.totalItems;
      entry.quizCount = info.quizCount;
      entry.source = info.source;
      // Các mốc dự tính để đối chiếu, không phải tiến độ đã học trên server.
      entry.progressSteps = Array.from({ length: info.totalItems }, (_, slideIndex) =>
        progressModel.calculateLessonProgress({ slideIndex, totalItems: info.totalItems }));
      entry.completionStep = progressModel.calculateLessonProgress({
        slideIndex: info.totalItems - 1, totalItems: info.totalItems, completed: true
      });
      entry.state = 'ready';
      entry.receivedAt = Date.now();
    } catch (error) {
      if (task.generation !== generation || preparations.get(task.key) !== entry) return;
      const known = ['INVALID_ITEM_CONTENT', 'INVALID_PRESENTATION_HTML', 'PRESENTATION_CONFIG_NOT_FOUND',
        'INVALID_PRESENTATION_DATA', 'UNSUPPORTED_PRESENTATION_ITEM', 'PRESENTATION_TOO_LARGE', 'PRESENTATION_HTTP_ERROR'];
      entry.state = 'error';
      entry.error = controller.signal.aborted ? 'PAGE_REQUEST_TIMEOUT' : known.includes(error.message) ? error.message : 'NETWORK_ERROR';
    } finally {
      clearTimeout(timer);
      controllers.delete(controller);
      preparationRevision++;
    }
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
      const result = model.evaluate(slot.snapshot.detail);
      for (const item of result.openIncomplete) {
        const preparation = preparations.get(JSON.stringify([result.courseCode, item.id]));
        if (preparation) item.preparation = preparation;
      }
      return structuredClone({ result, receivedAt: slot.receivedAt });
    }
    return structuredClone({ ...slot.snapshot, receivedAt: slot.receivedAt });
  }
  Object.defineProperty(window, key, {
    value: Object.freeze({
      filterVersion: model.filterVersion,
      preparationVersion: 1,
      executionVersion: 1,
      startRun(courseCode = null, lessonItemId = null) {
        if (!runner || typeof globalThis.ElearningProgressSigner !== 'function') return { error: 'SIGNER_NOT_READY' };
        if (!sessionHeaders) return { error: 'AUTH_CONTEXT_MISSING' };
        const knownCodes = enrolled.snapshot.result?.courses.map(course => course.code).filter(code => typeof code === 'string') ||
          [...details.keys()];
        if ((courseCode !== null && (!knownCodes.includes(courseCode) || typeof courseCode !== 'string')) ||
            (lessonItemId !== null && (typeof lessonItemId !== 'string' || courseCode === null))) return { error: 'INVALID_CONNECTION' };
        return runner.start(courseCode === null ? knownCodes : [courseCode], lessonItemId);
      },
      stopRun() {
        runner?.cancel();
        queue = queue.filter(task => !task.runWork);
        for (const controller of runControllers) controller.abort();
        return { stopped: true };
      },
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
      readDetail(code, refresh = false) {
        if (!refresh) return readSlot(details.get(code), true);
        return (async () => {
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
        })();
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
        return structuredClone({ ...batch, courses, limit, active, queued: queue.length, preparationRevision,
          execution: runner?.read() || { status: 'idle', revision: 0, jobs: [], completed: 0, failed: 0, total: 0, skipped: 0, courseErrors: [] } });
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
