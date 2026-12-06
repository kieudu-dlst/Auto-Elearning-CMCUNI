// Filter by lecture type and completion only.
(() => {
  'use strict';
  const scalar = value => typeof value === 'string' || (typeof value === 'number' && Number.isFinite(value));
  function normalize(data, expectedCode) {
    if (!data || data.code !== expectedCode || typeof data.title !== 'string' || !Array.isArray(data.sections)) throw new Error('INVALID_RESPONSE');
    const items = [];
    for (const section of data.sections) {
      if (!section || !Array.isArray(section.lessons)) throw new Error('INVALID_RESPONSE');
      for (const lesson of section.lessons) {
        if (!lesson || !Array.isArray(lesson.items)) throw new Error('INVALID_RESPONSE');
        for (const item of lesson.items) {
          if (item && item.type !== 6) continue;
          if (!item || !scalar(item.itemId) || typeof item.title !== 'string') throw new Error('INVALID_RESPONSE');
          items.push({ id: item.itemId, title: item.title, type: 6,
            section: typeof section.title === 'string' ? section.title : '',
            lesson: typeof lesson.title === 'string' ? lesson.title : '',
            completion: item.isCompleted === true || item.progress?.isCompleted === true ? 'complete' : 'pending' });
        }
      }
    }
    return { courseCode: data.code, courseTitle: data.title, id: scalar(data.id) ? data.id : null, items };
  }
  function evaluate(detail) {
    const openIncomplete = [];
    const counts = { completed: 0, closedIncomplete: 0, unknown: 0, openIncomplete: 0 };
    for (const item of detail.items) {
      if (item.type !== 6) continue;
      if (item.completion === 'complete') { counts.completed++; continue; }
      openIncomplete.push({ id: item.id, title: item.title, type: 6, section: item.section, lesson: item.lesson });
    }
    counts.openIncomplete = openIncomplete.length;
    // Preserve bridge field names; no access or schedule filtering.
    return { courseCode: detail.courseCode, courseTitle: detail.courseTitle, openIncomplete, uncertain: [], counts };
  }
  globalThis.ElearningLessonModel = Object.freeze({ filterVersion: 'lectures-pending-v2', normalize, evaluate });
})();
