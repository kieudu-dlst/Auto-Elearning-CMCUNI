(() => {
'use strict';
// Các hàm thuần: không gọi API, không tự phát sinh sự kiện hoàn thành.
const shifts = [7, 12, 17, 22, 5, 9, 14, 20, 4, 11, 16, 23, 6, 10, 15, 21];
const constants = Array.from({ length: 64 }, (_, i) => Math.floor(Math.abs(Math.sin(i + 1)) * 2 ** 32) >>> 0);

// MD5 cho chuỗi UTF-8; xuất hex viết hoa, dùng được trong popup không cần Node.
function md5Upper(text) {
  if (typeof text !== 'string') throw new Error('INVALID_CHECKSUM_INPUT');
  const bytes = new TextEncoder().encode(text);
  const length = Math.ceil((bytes.length + 9) / 64) * 64;
  const buffer = new Uint8Array(length);
  buffer.set(bytes);
  buffer[bytes.length] = 0x80;
  const view = new DataView(buffer.buffer);
  view.setUint32(length - 8, (bytes.length * 8) >>> 0, true);
  view.setUint32(length - 4, Math.floor(bytes.length / 2 ** 29), true);
  const state = [0x67452301, 0xefcdab89, 0x98badcfe, 0x10325476];
  for (let offset = 0; offset < length; offset += 64) {
    let [a, b, c, d] = state;
    for (let i = 0; i < 64; i++) {
      const round = Math.floor(i / 16);
      const f = round === 0 ? (b & c) | (~b & d) : round === 1 ? (d & b) | (~d & c) : round === 2 ? b ^ c ^ d : c ^ (b | ~d);
      const word = round === 0 ? i : round === 1 ? (5 * i + 1) % 16 : round === 2 ? (3 * i + 5) % 16 : (7 * i) % 16;
      const sum = (a + f + constants[i] + view.getUint32(offset + word * 4, true)) | 0;
      const shift = shifts[round * 4 + i % 4];
      const rotated = (sum << shift) | (sum >>> (32 - shift));
      [a, b, c, d] = [d, (b + rotated) | 0, b, c];
    }
    state[0] = (state[0] + a) | 0;
    state[1] = (state[1] + b) | 0;
    state[2] = (state[2] + c) | 0;
    state[3] = (state[3] + d) | 0;
  }
  return state.map(word => Array.from({ length: 4 }, (_, i) => ((word >>> (i * 8)) & 255).toString(16).padStart(2, '0')).join('')).join('').toUpperCase();
}

// Content slides numbered 1..N; quizzes are excluded from progress.
function calculateLessonProgress({ slideNumber, totalSlides }) {
  if (!Number.isSafeInteger(totalSlides) || totalSlides < 1 || !Number.isSafeInteger(slideNumber) ||
      slideNumber < 1 || slideNumber > totalSlides) throw new Error('INVALID_SLIDE_PROGRESS');
  const completed = slideNumber === totalSlides;
  return { progress: completed ? 100 : Math.floor(slideNumber / totalSlides * 100),
    isCompleted: completed ? true : null, metaData: String(slideNumber) };
}
function createLessonProgressPlan(totalSlides) {
  if (!Number.isSafeInteger(totalSlides) || totalSlides < 1) throw new Error('NO_CONTENT_SLIDES');
  return {
    progressSteps: Array.from({ length: totalSlides - 1 }, (_, index) =>
      calculateLessonProgress({ slideNumber: index + 1, totalSlides })),
    completionStep: calculateLessonProgress({ slideNumber: totalSlides, totalSlides })
  };
}

function validateFields({ courseId, lessonItemId, progress, isCompleted }) {
  if (!Number.isSafeInteger(courseId) || courseId < 1 || typeof lessonItemId !== 'string' ||
      !lessonItemId.trim() || lessonItemId.includes('|') || !Number.isInteger(progress) ||
      progress < 0 || progress > 100 || !(isCompleted === null || typeof isCompleted === 'boolean')) {
    throw new Error('INVALID_PROGRESS_FIELDS');
  }
}

function createProgressChecksum(fields, key) {
  validateFields(fields);
  if (typeof key !== 'string' || !key) throw new Error('CHECKSUM_KEY_REQUIRED');
  const { courseId, lessonItemId, progress, isCompleted } = fields;
  // Website giữ null trong JSON nhưng đổi null thành false khi tính checksum.
  return md5Upper(`${courseId}|${lessonItemId}|${progress}|${isCompleted ?? false}|${key}`);
}

function buildProgressPayload(fields, key) {
  if (!fields || typeof fields.progress !== 'number' || !Number.isFinite(fields.progress) ||
      fields.progress < 0 || fields.progress > 100 || typeof fields.metaData !== 'string' ||
      !(fields.videoId === null || (typeof fields.videoId === 'string' && fields.videoId.length > 0))) {
    throw new Error('INVALID_PROGRESS_FIELDS');
  }
  const payload = {
    lessonItemId: fields.lessonItemId, courseId: fields.courseId,
    isCompleted: fields.isCompleted, progress: Math.trunc(fields.progress),
    metaData: fields.metaData, videoId: fields.videoId
  };
  return { ...payload, checkSum: createProgressChecksum(payload, key) };
}

globalThis.ElearningProgressModel = Object.freeze({md5Upper, calculateLessonProgress, createLessonProgressPlan, createProgressChecksum, buildProgressPayload});
})();
