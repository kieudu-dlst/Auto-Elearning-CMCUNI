(() => {
  const allowed = ['pink', 'earth', 'purple', 'navy', 'bauhaus'];
  const toggle = document.getElementById('theme-toggle');
  const panel = document.getElementById('theme-panel');
  const options = Array.from(panel.querySelectorAll('[data-palette]'));
  function apply(value) {
    const theme = allowed.includes(value) ? value : 'pink';
    document.documentElement.dataset.theme = theme;
    options.forEach(option => option.setAttribute('aria-pressed', String(option.dataset.palette === theme)));
  }
  let saved;
  try { saved = localStorage.getItem('kieu-theme'); } catch {}
  apply(saved);
  function close(restoreFocus = false) {
    panel.hidden = true;
    toggle.setAttribute('aria-expanded', 'false');
    if (restoreFocus) toggle.focus();
  }
  toggle.addEventListener('click', () => {
    const open = panel.hidden;
    panel.hidden = !open;
    toggle.setAttribute('aria-expanded', String(open));
    if (open) options.find(option => option.dataset.palette === document.documentElement.dataset.theme)?.focus();
  });
  options.forEach(option => option.addEventListener('click', () => {
    apply(option.dataset.palette);
    try { localStorage.setItem('kieu-theme', option.dataset.palette); } catch {}
  }));
  document.addEventListener('click', event => {
    if (!event.target.closest('.theme-picker')) close();
  });
  document.addEventListener('keydown', event => {
    if (event.key === 'Escape' && !panel.hidden) close(true);
  });
  document.addEventListener('focusin', event => {
    if (!event.target.closest('.theme-picker')) close();
  });
})();
