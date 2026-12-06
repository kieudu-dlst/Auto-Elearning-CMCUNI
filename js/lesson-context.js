// Chỉ trích xuất dữ liệu hiện có, không tạo checksum hoặc gửi tiến độ.
const id = value => (typeof value === 'string' && value.trim() !== '') ||
  (Number.isSafeInteger(value) && value > 0);
const percent = value => typeof value === 'number' && Number.isFinite(value) && value >= 0 && value <= 100;
const own = (object, key) => Object.prototype.hasOwnProperty.call(object, key);

export function extractLessonProgress({ courseDetail, itemContent, observedPayload = null }) {
  if (!courseDetail || !id(courseDetail.id) || typeof courseDetail.code !== 'string' ||
      !Array.isArray(courseDetail.sections) || !itemContent || !id(itemContent.itemId)) {
    throw new Error('INVALID_LESSON_CONTEXT');
  }
  const matches = [];
  for (const section of courseDetail.sections) {
    if (!Array.isArray(section?.lessons)) throw new Error('INVALID_LESSON_CONTEXT');
    for (const lesson of section.lessons) {
      if (!Array.isArray(lesson?.items)) throw new Error('INVALID_LESSON_CONTEXT');
      for (const item of lesson.items) if (item?.itemId === itemContent.itemId) matches.push(item);
    }
  }
  if (matches.length !== 1) throw new Error('LESSON_ID_MISMATCH');
  const item = matches[0];
  if (item.type !== 6 || itemContent.type !== 6) throw new Error('UNSUPPORTED_LESSON_TYPE');
  if (item.progress?.lessonItemId != null && item.progress.lessonItemId !== item.itemId) {
    throw new Error('LESSON_ID_MISMATCH');
  }
  if (observedPayload && (observedPayload.courseId !== courseDetail.id ||
      observedPayload.lessonItemId !== item.itemId)) throw new Error('LESSON_ID_MISMATCH');

  const fields = { lessonItemId: item.itemId, courseId: courseDetail.id,
    isCompleted: null, progress: null, metaData: null, videoId: null };
  const sources = { lessonItemId: 'course-detail', courseId: 'course-detail' };
  if (typeof item.isCompleted === 'boolean' || typeof item.progress?.isCompleted === 'boolean') {
    fields.isCompleted = item.isCompleted === true || item.progress?.isCompleted === true;
    sources.isCompleted = 'course-detail';
  }
  if (percent(item.progress?.progress)) {
    fields.progress = item.progress.progress;
    sources.progress = 'course-detail';
  }
  if (own(itemContent, 'metaData') && (itemContent.metaData === null || typeof itemContent.metaData === 'string')) {
    fields.metaData = itemContent.metaData;
    sources.metaData = 'item-content';
  }
  if (own(itemContent, 'videoId') && (itemContent.videoId === null || id(itemContent.videoId))) {
    fields.videoId = itemContent.videoId;
    sources.videoId = 'item-content';
  }
  // Request thực tế là một snapshot riêng; không trộn các trường còn thiếu
  // với snapshot GET khác thời điểm. Giữ nguyên isCompleted:null của website.
  if (observedPayload) {
    const validators = {
      isCompleted: value => value === null || typeof value === 'boolean',
      progress: percent,
      metaData: value => value === null || typeof value === 'string',
      videoId: value => value === null || id(value)
    };
    for (const [key, valid] of Object.entries(validators)) {
      delete sources[key];
      fields[key] = null;
      if (own(observedPayload, key)) {
        if (!valid(observedPayload[key])) throw new Error('INVALID_PROGRESS_PAYLOAD');
        fields[key] = observedPayload[key];
        sources[key] = 'observed-payload';
      }
    }
  }
  return {
    courseCode: courseDetail.code,
    title: typeof itemContent.title === 'string' ? itemContent.title : item.title,
    contentPath: typeof itemContent.content === 'string' ? itemContent.content : null,
    fields, sources,
    missing: Object.keys(fields).filter(key => !own(sources, key))
  };
}
