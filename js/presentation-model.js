(() => {
'use strict';
// Đọc cấu hình iSpring như dữ liệu, không thực thi HTML/JavaScript bài giảng.
const MAX_HTML = 8 * 1024 * 1024;
const MAX_CONFIG = 16 * 1024 * 1024;
const CONTENT_PATH =
  /^h5p-content\/[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i;

function getLessonPresentationUrl(itemContent) {
  if (
    !itemContent ||
    itemContent.type !== 6 ||
    typeof itemContent.itemId !== "string" ||
    !itemContent.itemId ||
    !CONTENT_PATH.test(itemContent.content)
  )
    throw new Error("INVALID_ITEM_CONTENT");
  return `https://static.elearning.cmcu.edu.vn/static-lms/${itemContent.content}/index.html`;
}

async function decodeConfig(encoded) {
  let binary;
  try {
    binary = atob(encoded);
  } catch {
    throw new Error("INVALID_PRESENTATION_DATA");
  }
  const compressed = Uint8Array.from(binary, (char) => char.charCodeAt(0));
  const reader = new Blob([compressed])
    .stream()
    .pipeThrough(new DecompressionStream("deflate"))
    .getReader();
  const chunks = [];
  let size = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.length;
      if (size > MAX_CONFIG) {
        await reader.cancel();
        throw new Error("PRESENTATION_TOO_LARGE");
      }
      chunks.push(value);
    }
    const bytes = new Uint8Array(size);
    let offset = 0;
    for (const chunk of chunks) {
      bytes.set(chunk, offset);
      offset += chunk.length;
    }
    return JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(bytes));
  } catch (error) {
    if (error.message === "PRESENTATION_TOO_LARGE") throw error;
    throw new Error("INVALID_PRESENTATION_DATA");
  } finally {
    reader.releaseLock();
  }
}

async function readLessonSlideInfo({ itemContent, html }) {
  const presentationUrl = getLessonPresentationUrl(itemContent);
  if (typeof html !== "string" || html.length > MAX_HTML)
    throw new Error("INVALID_PRESENTATION_HTML");
  const matches = [
    ...html.matchAll(
      /\b(?:var|let|const)\s+presInfo\s*=\s*(["'])([A-Za-z0-9+/=]+)\1\s*;/g,
    ),
  ];
  if (matches.length !== 1) throw new Error("PRESENTATION_CONFIG_NOT_FOUND");
  const config = await decodeConfig(matches[0][2]);
  if (!config || !Array.isArray(config.s) || !config.s.length)
    throw new Error("INVALID_PRESENTATION_DATA");
  const slides = [],
    quizzes = [];
  for (let index = 0; index < config.s.length; index++) {
    const entry = config.s[index];
    if (!entry || typeof entry.s !== "string")
      throw new Error("UNSUPPORTED_PRESENTATION_ITEM");
    const slide = /^data\/slide([1-9]\d*)\.js$/.exec(entry.s);
    const quiz = /^data\/quiz([1-9]\d*)\.js$/.exec(entry.s);
    const info = {
      presentationIndex: index + 1,
      title: typeof entry.t === "string" ? entry.t : "",
      scriptPath: entry.s,
    };
    if (slide) {
      if (entry.c != null && entry.c !== `data/slide${slide[1]}.css`)
        throw new Error("UNSUPPORTED_PRESENTATION_ITEM");
      slides.push({
        ...info,
        assetNumber: Number(slide[1]),
        stylePath: entry.c ?? null,
      });
    } else if (quiz) quizzes.push(info);
    else throw new Error("UNSUPPORTED_PRESENTATION_ITEM");
  }
  return {
    lessonItemId: itemContent.itemId,
    title: typeof config.t === "string" ? config.t : itemContent.title,
    presentationUrl,
    source: "ispring-presInfo",
    isEstimate: false,
    totalSlides: slides.length,
    totalItems: config.s.length,
    quizCount: quizzes.length,
    slides,
    quizzes,
  };
}

// Chỉ một GET HTML, không dò CSS, không gửi cookie/token sang domain static.
// CORS vẫn áp dụng; không dùng fallback mặc định 1 slide khi tải/giải mã lỗi.
async function loadLessonSlideInfo(
  itemContent,
  { fetchImpl = globalThis.fetch } = {},
) {
  const url = getLessonPresentationUrl(itemContent);
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 15000);
  try {
    const response = await fetchImpl(url, {
      method: "GET",
      credentials: "omit",
      redirect: "error",
      signal: controller.signal,
    });
    if (!response.ok) throw new Error("PRESENTATION_HTTP_ERROR");
    const reader = response.body.getReader();
    const chunks = [];
    let size = 0;
    try {
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        size += value.length;
        if (size > MAX_HTML) {
          await reader.cancel();
          throw new Error("PRESENTATION_TOO_LARGE");
        }
        chunks.push(value);
      }
    } finally {
      reader.releaseLock();
    }
    const html = await new Blob(chunks).text();
    return await readLessonSlideInfo({ itemContent, html });
  } finally {
    clearTimeout(timer);
  }
}

globalThis.ElearningPresentationModel = Object.freeze({getLessonPresentationUrl, readLessonSlideInfo, loadLessonSlideInfo});
})();
