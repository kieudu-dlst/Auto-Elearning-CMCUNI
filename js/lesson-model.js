// Dùng được như classic script ở MAIN world và trong popup; không cần build.
(() => {
  'use strict';
  const scalar = value => typeof value === 'string' || (typeof value === 'number' && Number.isFinite(value));
  const bool = value => typeof value === 'boolean' ? value : null;
  const time = value => value === null ? null :
    value && typeof value === 'object' ? {
      openDate: typeof value.openDate === 'string' ? value.openDate : '',
      closeDate: typeof value.closeDate === 'string' ? value.closeDate : ''
    } : { openDate: '', closeDate: '' };
  const gate = (node, section = false) => ({
    published: bool(node.isPublished),
    time: time(section ? (node.openCondition === null ? null : node.openCondition?.activeTime) : node.activeTime),
    // Chỉ giữ việc có giới hạn người dùng, không giữ danh sách email.
    reopens: Array.isArray(node.reOpenConditions) ? node.reOpenConditions.map(rule => ({
      time: time(rule?.reActiveTime),
      restricted: !Array.isArray(rule?.userEmails) || rule.userEmails.length !== 0
    })) : null,
    otherConditions: section && (node.sequentialLearning !== false ||
      (node.openCondition !== null && (!node.openCondition ||
        !Array.isArray(node.openCondition.prerequisite) || node.openCondition.prerequisite.length > 0 ||
        !Array.isArray(node.openCondition.oldPrerequisite) || node.openCondition.oldPrerequisite.length > 0)))
  });

  function normalize(data, expectedCode) {
    if (!data || data.code !== expectedCode || typeof data.title !== 'string' || !Array.isArray(data.sections)) {
      throw new Error('INVALID_RESPONSE');
    }
    const items = [];
    for (const section of data.sections) {
      if (!section || !Array.isArray(section.lessons)) throw new Error('INVALID_RESPONSE');
      const sectionGate = gate(section, true);
      for (const lesson of section.lessons) {
        if (!lesson || !Array.isArray(lesson.items)) throw new Error('INVALID_RESPONSE');
        for (const item of lesson.items) {
          // Không giữ slides/quiz trong snapshot bài giảng ngay từ bước đọc API.
          if (item && item.type !== 6) continue;
          if (!item || !scalar(item.itemId) || typeof item.title !== 'string') throw new Error('INVALID_RESPONSE');
          const completed = item.isCompleted === true || item.progress?.isCompleted === true;
          const pending = item.isCompleted === false || item.progress?.isCompleted === false;
          items.push({
            id: item.itemId, title: item.title, type: scalar(item.type) ? item.type : null,
            section: typeof section.title === 'string' ? section.title : '',
            lesson: typeof lesson.title === 'string' ? lesson.title : '',
            completion: completed ? 'complete' : pending ? 'pending' : 'unknown',
            sectionGate, lessonPublished: bool(lesson.isPublished), itemGate: gate(item)
          });
        }
      }
    }
    return { courseCode: data.code, courseTitle: data.title, id: scalar(data.id) ? data.id : null,
      enrolled: bool(data.isEnrolled), locked: bool(data.isLocked), items };
  }
  function boundary(value, start) {
    if (typeof value !== 'string') return NaN;
    if (start && /^0001-01-01T00:00:00(?:\.0+)?$/.test(value)) return -Infinity;
    if (!start && /^9999-12-31T23:59:59(?:\.9+)?$/.test(value)) return Infinity;
    // Ngày không có múi giờ không được tự diễn giải theo máy người dùng.
    if (!/(?:Z|[+-]\d{2}:\d{2})$/.test(value)) return NaN;
    return Date.parse(value);
  }
  function within(value, now) {
    if (value === null) return 'open'; // null: không có lịch trong schema mẫu.
    if (!value) return 'unknown';
    const start = boundary(value.openDate, true), end = boundary(value.closeDate, false);
    if (Number.isNaN(start) || Number.isNaN(end) || start > end) return 'unknown';
    return now >= start && now <= end ? 'open' : 'closed';
  }
  function access(g, now) {
    if (g.published === false) return 'closed';
    const normal = within(g.time, now);
    let reopened = 'closed';
    if (g.reopens === null) reopened = 'unknown';
    else for (const rule of g.reopens) {
      const state = within(rule.time, now);
      if (state === 'open' && !rule.restricted) { reopened = 'open'; break; }
      if (state === 'unknown' || (state === 'open' && rule.restricted)) reopened = 'unknown';
    }
    const schedule = normal === 'open' || reopened === 'open' ? 'open' :
      normal === 'unknown' || reopened === 'unknown' ? 'unknown' : 'closed';
    if (schedule === 'closed') return 'closed';
    if (g.published !== true || g.otherConditions) return 'unknown';
    return schedule;
  }
  function evaluate(detail, now = Date.now()) {
    const openIncomplete = [], uncertain = [];
    const counts = { completed: 0, closedIncomplete: 0, unknown: 0, openIncomplete: 0 };
    for (const item of detail.items) {
      // Bài giảng e-learning trong response đã đối chiếu; không gồm slides/quiz.
      if (item.type !== 6) continue;
      if (item.completion === 'complete') { counts.completed++; continue; }
      const states = [access(item.sectionGate, now), access(item.itemGate, now),
        item.lessonPublished === true ? 'open' : item.lessonPublished === false ? 'closed' : 'unknown',
        detail.locked === true || detail.enrolled === false ? 'closed' :
          detail.locked === false && detail.enrolled === true ? 'open' : 'unknown'];
      if (states.includes('closed')) { counts.closedIncomplete++; continue; }
      const projected = { id: item.id, title: item.title, type: item.type,
        section: item.section, lesson: item.lesson };
      if (states.includes('unknown') || item.completion === 'unknown') {
        uncertain.push({ ...projected, reason: 'Chưa xác định quyền truy cập hoặc trạng thái hoàn thành; có thể có điều kiện tiên quyết, học tuần tự hoặc mở lại riêng.' });
        counts.unknown++;
      } else { openIncomplete.push(projected); counts.openIncomplete++; }
    }
    return { courseCode: detail.courseCode, courseTitle: detail.courseTitle,
      openIncomplete, uncertain, counts };
  }
  globalThis.ElearningLessonModel = Object.freeze({ filterVersion: 'lectures-6-v1', normalize, evaluate });
})();
