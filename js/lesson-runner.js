(() => {
  'use strict';
  // Điều phối công việc trong hàng đợi chung; không sở hữu token hoặc khóa băm.
  function create({ enqueue, refreshCourse, prepareLesson, signPayload, postProgress, eligible, changed }) {
    let nextId = 0;
    let state = { id: 0, status: 'idle', revision: 0, courses: [], jobs: [], skipped: 0 };
    const touch = () => { state.revision++; changed(); };
    const running = () => state.status === 'running';
    const current = task => task.runId === state.id && running();
    function finish() {
      if (!running() || state.courses.some(course => !course.done)) return;
      state.status = state.skipped || state.jobs.some(job => job.state === 'error') ? 'partial' : 'complete';
      touch();
    }
    function verifyWhenReady(course) {
      if (course.verifyQueued || course.jobs.some(job => ['queued', 'running'].includes(job.state))) return;
      course.verifyQueued = true;
      if (course.jobs.some(job => job.state === 'verifying')) {
        enqueue({ kind: 'verify', runId: state.id, course });
      } else { course.done = true; finish(); }
    }
    function start(codes, lessonItemId = null) {
      if (running()) return { error: 'RUN_IN_PROGRESS' };
      state = { id: ++nextId, status: 'running', revision: 0, courses: [], jobs: [], skipped: 0 };
      for (const code of new Set(codes)) {
        const course = { code, done: false, jobs: [], verifyQueued: false };
        state.courses.push(course);
        enqueue({ kind: 'preflight', runId: state.id, course, lessonItemId });
      }
      touch();
      finish();
      return { started: true };
    }
    function cancel(reason = 'CANCELLED') {
      if (!running()) return;
      state.status = 'cancelled';
      state.error = reason;
      for (const job of state.jobs) if (['queued', 'running', 'verifying'].includes(job.state)) job.state = 'cancelled';
      touch();
    }
    async function execute(task) {
      if (!current(task)) return;
      const course = task.course;
      if (task.kind === 'preflight') {
        try {
          const detail = await refreshCourse(course.code);
          if (!current(task)) return;
          const items = detail.openIncomplete.filter(item => !task.lessonItemId || item.id === task.lessonItemId);
          if (!task.lessonItemId) state.skipped += detail.counts.closedIncomplete + detail.counts.unknown;
          else if (!items.length && !detail.completedIds.includes(task.lessonItemId)) state.skipped++;
          if (!Number.isSafeInteger(detail.courseId) || detail.courseId < 1) throw new Error('INVALID_COURSE_ID');
          for (const item of items) {
            const job = { courseCode: course.code, courseId: detail.courseId, lessonItemId: item.id,
              title: item.title, section: item.section, lesson: item.lesson, type: 6,
              state: 'queued', progress: 0, sent: 0 };
            state.jobs.push(job);
            course.jobs.push(job);
            enqueue({ kind: 'lesson', runId: state.id, course, job });
          }
          if (!items.length) course.done = true;
        } catch (error) {
          if (!current(task)) return;
          course.error = error.message;
          course.done = true;
          state.skipped++;
        }
        touch(); finish(); return;
      }
      if (task.kind === 'verify') {
        try {
          const detail = await refreshCourse(course.code);
          if (!current(task)) return;
          for (const job of course.jobs.filter(job => job.state === 'verifying')) {
            job.state = detail.completedIds.includes(job.lessonItemId) ? 'complete' : 'error';
            if (job.state === 'error') job.error = 'COMPLETION_NOT_CONFIRMED';
          }
        } catch (error) {
          if (!current(task)) return;
          for (const job of course.jobs.filter(job => job.state === 'verifying')) {
            job.state = 'error'; job.error = error.message;
          }
        }
        course.done = true; touch(); finish(); return;
      }
      const job = task.job;
      job.state = 'running'; touch();
      try {
        const preparation = await prepareLesson(job.courseCode, job.lessonItemId);
        if (!current(task)) return;
        if (!preparation || preparation.state !== 'ready') throw new Error(preparation?.error || 'PREPARATION_NOT_READY');
        if (preparation.courseId !== job.courseId) throw new Error('INVALID_COURSE_ID');
        // Như tool mẫu: gửi nối tiếp các mốc, không chèn thời gian ngủ.
        // Metadata/chỉ số và completion dùng quy tắc frontend đã đối chiếu.
        const steps = [...preparation.progressSteps.slice(1), preparation.completionStep];
        for (const step of steps) {
          if (!current(task)) return;
          if (!eligible(job.courseCode, job.lessonItemId)) throw new Error('LESSON_NO_LONGER_OPEN');
          const payload = signPayload({ courseId: job.courseId, lessonItemId: job.lessonItemId,
            ...step, videoId: null });
          await postProgress(payload);
          if (!current(task)) return;
          job.progress = step.progress; job.sent++; touch();
        }
        job.state = 'verifying';
      } catch (error) {
        if (!current(task)) return;
        job.state = 'error'; job.error = error.message;
      }
      touch(); verifyWhenReady(course);
    }
    function read() {
      return structuredClone({ id: state.id, status: state.status, revision: state.revision,
        error: state.error, jobs: state.jobs, skipped: state.skipped,
        completed: state.jobs.filter(job => job.state === 'complete').length,
        failed: state.jobs.filter(job => job.state === 'error').length,
        total: state.jobs.length, courseErrors: state.courses.filter(course => course.error).map(course => ({ code: course.code, error: course.error })) });
    }
    return Object.freeze({ start, execute, cancel, read, running });
  }
  globalThis.ElearningLessonRunner = Object.freeze({ create });
})();
