const ALLOWED_ORIGIN = 'https://elearning.cmcu.edu.vn';

export class ConnectionError extends Error {
  constructor(code) { super(code); this.code = code; }
}

// Chỉ kiểm tra tài liệu trong MAIN world. Không đọc cookie, token, storage
// hoặc các đối tượng nội bộ của ứng dụng; không suy ra trạng thái đăng nhập.
export async function connectToActiveTab() {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  if (!tab?.id || !tab.url) throw new ConnectionError('NO_TAB');
  let url;
  try { url = new URL(tab.url); } catch { throw new ConnectionError('WRONG_ORIGIN'); }
  if (url.origin !== ALLOWED_ORIGIN) throw new ConnectionError('WRONG_ORIGIN');
  let results;
  try {
    results = await chrome.scripting.executeScript({
      target: { tabId: tab.id },
      world: 'MAIN',
      func: () => ({ origin: location.origin, ready: document.readyState !== 'loading' })
    });
  } catch { throw new ConnectionError('TAB_UNAVAILABLE'); }
  const state = results?.[0]?.result;
  if (state?.origin !== ALLOWED_ORIGIN) throw new ConnectionError('TAB_CHANGED');
  if (!state.ready) throw new ConnectionError('TAB_LOADING');
  return Object.freeze({ tabId: tab.id, origin: state.origin });
}
