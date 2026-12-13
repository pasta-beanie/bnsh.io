// bnsh.io homepage: live spike raster, menu bar clock, Light/Dark toggle.

// ---- Spike raster ----
// 48 neurons fire sparsely. A shared excitability builds up slowly (faster when the pointer stirs
// the network); when it tips over, most neurons fire together in a burst, sometimes a doublet,
// then the network goes quiet and builds up again. Bursts are drawn in the accent colour.

const canvas = document.getElementById('raster');
const ctx = canvas.getContext('2d');
const NEURONS = 48;
const COL = 3;            // px per time column
const WINDOW_MS = 4000;   // the visible window is 4.0 s, as the axis says
const HALF = 5;           // burst half-width, in columns
const still = matchMedia('(prefers-reduced-motion: reduce)').matches;

const rate = Array.from({ length: NEURONS }, () => 0.004 + Math.random() * 0.006);
const boost = new Float32Array(NEURONS);
let excite = Math.random() * 0.6;
let burstAt = -1;   // columns since the current burst started, -1 when none
let doublet = 0;    // columns until a second burst, 0 when none
let w = 0, h = 0, cols = 0, colMs = 10, ink = '#000', accent = '#d9622b';

// One time column: returns the y rows that fire, and whether this column is inside a burst core.
function step() {
  excite += 0.005 + Math.random() * 0.004; // about one burst every 1.5 s
  if (doublet > 0 && --doublet === 0) burstAt = 0;
  if (burstAt < 0 && excite > 1 && Math.random() < 0.05) {
    burstAt = 0;
    excite = 0;
    if (Math.random() < 0.3) doublet = 4 * HALF;
  }
  let p0 = 0, core = false;
  if (burstAt >= 0) {
    const d = Math.abs(burstAt - HALF);
    p0 = 0.5 * (1 - d / HALF);
    core = d < 2;
    if (++burstAt > 2 * HALF) burstAt = -1;
  }
  const fired = [];
  for (let n = 0; n < NEURONS; n++) {
    if (Math.random() < rate[n] + boost[n] + p0) fired.push(n);
    boost[n] *= 0.97;
  }
  return { fired, core };
}

function drawColumn(x, { fired, core }) {
  ctx.fillStyle = core ? accent : ink;
  const rowH = h / NEURONS;
  for (const n of fired) ctx.fillRect(x, Math.round(n * rowH + rowH / 2 - 1.5), 2, 3);
}

// Size the canvas and fill the whole window with history, so it never starts empty.
function reset() {
  const dpr = window.devicePixelRatio || 1;
  w = canvas.clientWidth;
  h = canvas.clientHeight;
  canvas.width = Math.round(w * dpr);
  canvas.height = Math.round(h * dpr);
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  const css = getComputedStyle(document.documentElement);
  ink = css.getPropertyValue('--ink').trim();
  accent = css.getPropertyValue('--accent').trim();
  cols = Math.max(1, Math.floor(w / COL));
  colMs = WINDOW_MS / cols;
  ctx.clearRect(0, 0, w, h);
  for (let c = 0; c < cols; c++) drawColumn(c * COL, step());
}

// Scroll left by n columns and draw n new ones at the right edge.
function advance(n) {
  const dpr = window.devicePixelRatio || 1;
  ctx.save();
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.globalCompositeOperation = 'copy';
  ctx.drawImage(canvas, -Math.round(n * COL * dpr), 0);
  ctx.restore();
  for (let i = n; i > 0; i--) drawColumn((cols - i) * COL, step());
}

let last = 0, debt = 0, running = false, onScreen = true;
function frame(t) {
  if (!running) return;
  debt += Math.min(t - (last || t), 250); // after a stall, catch up at most 250 ms
  last = t;
  const n = Math.floor(debt / colMs);
  if (n > 0) { debt -= n * colMs; advance(Math.min(n, cols)); }
  requestAnimationFrame(frame);
}
function play() {
  const go = !still && onScreen && !document.hidden;
  if (go && !running) { running = true; last = 0; requestAnimationFrame(frame); }
  if (!go) running = false;
}

// Pointer: raise the firing rate of the rows near the cursor, and stir the network towards a burst.
function nudge(e) {
  const r = canvas.getBoundingClientRect();
  const row = ((e.clientY - r.top) / r.height) * NEURONS;
  for (let n = 0; n < NEURONS; n++) {
    const d = Math.abs(n - row);
    if (d < 4) boost[n] = Math.min(0.25, boost[n] + 0.05 * (1 - d / 4));
  }
  excite += 0.01;
}
canvas.addEventListener('pointermove', nudge);
canvas.addEventListener('pointerdown', nudge);

reset();
new ResizeObserver(() => { if (canvas.clientWidth !== w) reset(); }).observe(canvas);
new IntersectionObserver(([e]) => { onScreen = e.isIntersecting; play(); }).observe(canvas);
document.addEventListener('visibilitychange', play);

// ---- Clock ----
const clock = document.getElementById('clock');
const tick = () => { clock.textContent = new Date().toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }); };
tick();
setInterval(tick, 5000);

// ---- sonic-bin radio ----
// The same Pi the radio page uses (sonic-bin/main.js): radio.json lists the fours on air, newest
// first, and each four's MP3 sits at /fours/<id>.mp3. This plays them one after another, no crossfade.
const API = 'https://radio.bnsh.io';
const now = document.getElementById('now');
const playBtn = document.getElementById('play');
const audio = document.getElementById('radio-audio');
let fours = [], four = null;
const heard = new Set();

const ago = (made) => {
  const m = Math.floor((Date.now() / 1000 - made) / 60);
  if (m < 1) return 'under a minute';
  if (m < 60) return `${m} minute${m === 1 ? '' : 's'}`;
  const h = Math.floor(m / 60);
  return `${h} hour${h === 1 ? '' : 's'}`;
};
const show = () => {
  if (four) now.textContent = `Now playing: four ${four.id}, bred ${ago(four.made)} ago.`;
  else now.textContent = 'The radio is off air right now. The Pi may be resting: try again later.';
  playBtn.disabled = !four;
};

async function loadFours() {
  try {
    const r = await fetch(API + '/radio.json', { cache: 'no-store' });
    fours = r.ok ? await r.json() : [];
  } catch { fours = []; }
  if (!Array.isArray(fours)) fours = [];
}

// Newest four not heard yet this visit; once all are heard, start again from the newest.
function pick() {
  const fresh = fours.filter((f) => !heard.has(f.id));
  if (!fresh.length) heard.clear();
  return (fresh.length ? fresh : fours)[0] || null;
}

async function playNext() {
  await loadFours();
  four = pick();
  show();
  if (!four) { playBtn.textContent = 'Play'; return; }
  heard.add(four.id);
  audio.src = `${API}/fours/${four.id}.mp3`;
  audio.play().catch(() => { playBtn.textContent = 'Play'; });
}

playBtn.addEventListener('click', () => {
  if (!audio.src) return playNext();
  if (audio.paused) audio.play(); else audio.pause();
});
audio.addEventListener('play', () => { playBtn.textContent = 'Pause'; });
audio.addEventListener('pause', () => { if (!audio.ended) playBtn.textContent = 'Play'; });
audio.addEventListener('ended', playNext);
audio.addEventListener('error', () => { if (audio.src) { four = null; show(); playBtn.textContent = 'Play'; } });

loadFours().then(() => { four = fours[0] || null; show(); });
setInterval(() => { if (!document.hidden && four) show(); }, 30000); // keep "bred N minutes ago" true

// ---- Get in touch ----
// A mailto with the picked service in the subject. The address is put together here, not written in
// the HTML, so Cloudflare's email obfuscation doesn't rewrite the link.
const EMAIL = ''; // waiting on Ben's address: until it's set the button stays an in-page link
const mail = document.getElementById('mail');
const form = document.getElementById('contact-form');
const setMail = () => {
  if (!EMAIL) return;
  const kind = form.querySelector('input[name="kind"]:checked').value;
  mail.href = `mailto:${EMAIL}?subject=${encodeURIComponent(kind)}`;
};
form.addEventListener('change', setMail);
form.addEventListener('submit', (e) => e.preventDefault());
setMail();

// ---- Light/Dark toggle ----
// The <head> script already set the class; this keeps the button in step and saves a choice.
const root = document.documentElement;
const theme = document.getElementById('theme');
const sync = () => theme.setAttribute('aria-pressed', String(root.classList.contains('dark')));
sync();
theme.addEventListener('click', () => {
  const next = root.classList.contains('dark') ? 'light' : 'dark';
  root.className = next;
  try { localStorage.setItem('theme', next); } catch (e) {}
  sync();
  reset();
});
