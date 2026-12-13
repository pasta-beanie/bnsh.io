// bnsh.io site chrome, on every page: the menu bar clock and the Light/Dark toggle.
// The theme class itself is set by a small inline script in each page's <head>, before paint.

const clock = document.getElementById('clock');
if (clock) {
  const tick = () => { clock.textContent = new Date().toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }); };
  tick();
  setInterval(tick, 5000);
}

// One saved choice for the whole site. A page that draws in theme colours listens for 'themechange'.
const root = document.documentElement;
const theme = document.getElementById('theme');
if (theme) {
  const sync = () => theme.setAttribute('aria-pressed', String(root.classList.contains('dark')));
  sync();
  theme.addEventListener('click', () => {
    const next = root.classList.contains('dark') ? 'light' : 'dark';
    root.className = next;
    try { localStorage.setItem('theme', next); } catch (e) {}
    sync();
    document.dispatchEvent(new Event('themechange'));
  });
}
