// bnsh.io homepage. Step 1: a still spike raster (the canvas goes live in step 3).

const canvas = document.getElementById('raster');
const ctx = canvas.getContext('2d');
const NEURONS = 48;
const BURSTS = [0.12, 0.275, 0.29, 0.51, 0.68, 0.7, 0.87]; // burst times as a fraction of the window

function draw() {
  const dpr = window.devicePixelRatio || 1;
  const w = canvas.clientWidth, h = canvas.clientHeight;
  canvas.width = Math.round(w * dpr);
  canvas.height = Math.round(h * dpr);
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

  const css = getComputedStyle(document.documentElement);
  const ink = css.getPropertyValue('--ink').trim();
  const accent = css.getPropertyValue('--accent').trim();
  let seed = 7;
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;

  ctx.clearRect(0, 0, w, h);
  const rowH = h / NEURONS;
  for (let n = 0; n < NEURONS; n++) {
    const rate = 0.004 + rnd() * 0.006;
    for (let x = 0; x < w; x += 3) {
      const t = x / w;
      let p = rate, inBurst = false;
      for (const b of BURSTS) {
        const d = Math.abs(t - b) * 1200; // distance in reference-width pixels
        if (d < 14) p += 0.25 * (1 - d / 14);
        if (d < 6) inBurst = true;
      }
      if (rnd() < p) {
        ctx.fillStyle = inBurst ? accent : ink;
        ctx.fillRect(x, Math.round(n * rowH + rowH / 2 - 1.5), 2, 3);
      }
    }
  }
}

draw();
new ResizeObserver(draw).observe(canvas);

// Light/Dark toggle. The <head> script already set the class; this keeps the button in step and saves a choice.
const root = document.documentElement;
const theme = document.getElementById('theme');
const sync = () => theme.setAttribute('aria-pressed', String(root.classList.contains('dark')));
sync();
theme.addEventListener('click', () => {
  const next = root.classList.contains('dark') ? 'light' : 'dark';
  root.className = next;
  try { localStorage.setItem('theme', next); } catch (e) {}
  sync();
  draw();
});
