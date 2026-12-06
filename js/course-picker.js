// Select giữ dữ liệu; component dùng chung điều khiển hiển thị và bàn phím.
export function createCoursePicker(select) {
  const root = document.createElement('div');
  root.className = 'course-picker';
  const trigger = document.createElement('button');
  trigger.type = 'button';
  trigger.className = 'course-picker-trigger';
  trigger.setAttribute('aria-haspopup', 'listbox');
  trigger.setAttribute('aria-expanded', 'false');
  trigger.setAttribute('aria-controls', 'course-picker-options');
  trigger.setAttribute('aria-labelledby', 'course-label course-picker-value');
  const value = document.createElement('span');
  value.id = 'course-picker-value';
  const arrow = document.createElement('span');
  arrow.className = 'course-picker-arrow';
  arrow.textContent = '⌄';
  arrow.setAttribute('aria-hidden', 'true');
  trigger.append(value, arrow);
  const list = document.createElement('div');
  list.id = 'course-picker-options';
  list.className = 'course-picker-options';
  list.setAttribute('role', 'listbox');
  list.setAttribute('aria-labelledby', 'course-label');
  list.hidden = true;
  const panel = document.createElement('div');
  panel.className = 'course-picker-panel';
  panel.hidden = true;
  panel.append(list);
  root.append(trigger, panel);
  select.after(root);
  select.hidden = true;
  let focused = 0;
  let options = [];
  function close(restore = false) {
    list.hidden = true;
    panel.hidden = true;
    trigger.setAttribute('aria-expanded', 'false');
    if (restore) trigger.focus();
  }
  function focusOption(index) {
    focused = Math.max(0, Math.min(index, options.length - 1));
    Array.from(list.children).forEach((row, i) => { row.tabIndex = i === focused ? 0 : -1; });
    list.children[focused]?.focus();
  }
  function open() {
    if (trigger.disabled) return;
    list.hidden = false;
    panel.hidden = false;
    trigger.setAttribute('aria-expanded', 'true');
    focusOption(Math.max(0, options.findIndex(option => option.value === select.value)));
  }
  function sync() {
    const active = list.contains(document.activeElement);
    const allOptions = Array.from(select.options);
    // Placeholder chỉ là lời nhắc trên thanh chọn, không phải một môn học.
    options = allOptions.filter(option => option.value !== '' && !option.disabled);
    value.textContent = allOptions.find(option => option.value === select.value)?.textContent || 'Chọn môn để xem bài giảng';
    trigger.disabled = select.disabled || !options.length;
    list.replaceChildren();
    for (const option of options) {
      const row = document.createElement('div');
      row.className = 'course-picker-option';
      row.setAttribute('role', 'option');
      row.setAttribute('aria-selected', String(option.value === select.value));
      row.tabIndex = -1;
      row.textContent = option.textContent;
      row.addEventListener('click', () => {
        select.value = option.value;
        close(true);
        sync();
        select.dispatchEvent(new Event('change', { bubbles: true }));
      });
      list.append(row);
    }
    if (trigger.disabled) close();
    else if (active && !list.hidden) focusOption(focused);
  }
  trigger.addEventListener('click', () => list.hidden ? open() : close());
  trigger.addEventListener('keydown', event => {
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') { event.preventDefault(); open(); }
  });
  list.addEventListener('keydown', event => {
    if (event.key === 'Escape') { event.preventDefault(); close(true); }
    else if (event.key === 'Tab') close(true);
    else if (['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(event.key)) {
      event.preventDefault();
      focusOption(event.key === 'Home' ? 0 : event.key === 'End' ? options.length - 1 : focused + (event.key === 'ArrowDown' ? 1 : -1));
    } else if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault();
      list.children[focused]?.click();
    }
  });
  document.addEventListener('pointerdown', event => { if (!root.contains(event.target)) close(); });
  select.addEventListener('change', sync);
  document.getElementById('course-label')?.addEventListener('click', () => trigger.focus());
  sync();
  return { sync };
}
