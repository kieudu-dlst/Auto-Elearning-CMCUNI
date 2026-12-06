// Kh?a checksum d?ng trong frontend/tool tham kh?o; kh?ng ch?a token ho?c tenant.
(() => {
  const key = "9iNSgiCQXibcDrCR";
  globalThis.ElearningProgressSigner = fields => globalThis.ElearningProgressModel.buildProgressPayload(fields, key);
})();
