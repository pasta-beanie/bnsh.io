// sonic-bin radio: plays the fours the Raspberry Pi renders, one after another with a crossfade,
// and sends listeners' votes, kicks and notes back to the Pi's breeder (sonic-bin docs/radio.md).

const LOCAL = ['localhost', '127.0.0.1'].includes(location.hostname);
const asked = new URLSearchParams(location.search).get('api');
const API = (LOCAL && asked) || 'https://radio.bnsh.io';

const XFADE = 8;              // seconds two fours overlap
const ROLES = ['drone', 'pad', 'texture', 'accents'];
const NAMES = { drone: 'Drone', pad: 'Pad', texture: 'Texture', accents: 'Accents' };
const STORE = 'sonic-bin-radio';

const $ = (id) => document.getElementById(id);
const playBtn = $('play');
const onAir = $('on-air');
const progress = $('progress');
const partsEl = $('parts');
const statusEl = $('status');
const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;

// --- what this listener has done (kept in the browser; the Pi enforces the rules) -------------
const saved = (() => {
  try { return JSON.parse(localStorage.getItem(STORE)) || {}; } catch { return {}; }
})();
saved.judged ??= {};          // organism id -> 'up' | 'down' | 'kick'
saved.pending ??= [];         // verdict ids not yet counted by the breeder
const keep = () => { try { localStorage.setItem(STORE, JSON.stringify(saved)); } catch { /* private mode */ } };

// --- talking to the Pi -------------------------------------------------------------------------
async function get(path) {
  const r = await fetch(API + path, { cache: 'no-store' });
  if (!r.ok) throw new Error(`${r.status}`);
  return r.json();
}

async function post(body) {
  const r = await fetch(API + '/verdict', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  const d = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(d.error || 'The Pi could not take that just now.');
  return d;
}

let fours = [];
const played = new Map();     // four id -> when it last started playing (ms)

async function loadList() {
  try {
    fours = await get('/radio.json');
  } catch {
    fours = [];
  }
  if (!fours.length && !current) {
    onAir.textContent = 'The radio is off air right now. The Pi may be resting: try again later.';
    playBtn.disabled = true;
  } else if (!current) {
    onAir.textContent = `${fours.length} ${fours.length === 1 ? 'four' : 'fours'} on air. Press Tune in.`;
    playBtn.disabled = false;
  }
  if (current) {
    const fresh = fours.find((f) => f.id === current.four.id);
    if (fresh) { current.four = fresh; renderParts(fresh); }
  }
}

function nextFour() {
  if (!fours.length) return null;
  const notYet = fours.filter((f) => !played.has(f.id));
  if (notYet.length) return notYet[0];                         // newest first
  return [...fours].sort((a, b) => played.get(a.id) - played.get(b.id))[0];
}

// --- audio ---------------------------------------------------------------------------------------
let ctx, master, analyser, bins;
let current = null;           // { four, source, gain, start, end }
let upcoming = null;          // { four, buffer: Promise<AudioBuffer> }
let scheduled = null;         // the next four, once its start is scheduled
const buffers = new Map();

function setupAudio() {
  ctx = new (window.AudioContext || window.webkitAudioContext)();
  master = ctx.createGain();
  master.gain.value = Number($('volume').value);
  analyser = ctx.createAnalyser();
  analyser.fftSize = 4096;
  analyser.smoothingTimeConstant = 0.85;
  bins = new Float32Array(analyser.frequencyBinCount);
  master.connect(analyser);
  analyser.connect(ctx.destination);
}

function fetchBuffer(four) {
  if (!buffers.has(four.id)) {
    const p = fetch(`${API}/fours/${four.id}.mp3`)
      .then((r) => { if (!r.ok) throw new Error(r.status); return r.arrayBuffer(); })
      .then((a) => new Promise((ok, no) => ctx.decodeAudioData(a, ok, no)));
    p.catch(() => buffers.delete(four.id));
    buffers.set(four.id, p);
    if (buffers.size > 4) buffers.delete(buffers.keys().next().value);
  }
  return buffers.get(four.id);
}

function startFour(four, buffer, at) {
  const gain = ctx.createGain();
  gain.gain.setValueAtTime(0, at);
  gain.gain.linearRampToValueAtTime(1, at + XFADE);
  const source = ctx.createBufferSource();
  source.buffer = buffer;
  source.connect(gain).connect(master);
  source.start(at);
  const end = at + buffer.duration;
  gain.gain.setValueAtTime(1, end - XFADE);
  gain.gain.linearRampToValueAtTime(0, end);
  source.onended = () => gain.disconnect();
  played.set(four.id, Date.now());
  return { four, source, gain, start: at, end };
}

async function tuneIn() {
  playBtn.disabled = true;
  onAir.textContent = 'Tuning in…';
  for (let tries = 0; tries < 3; tries++) {
    const four = nextFour();
    if (!four) break;
    try {
      const buffer = await fetchBuffer(four);
      current = startFour(four, buffer, ctx.currentTime + 0.1);
      show(current.four);
      prepareNext();
      playBtn.disabled = false;
      playBtn.textContent = 'Pause';
      return;
    } catch {
      played.set(four.id, Date.now());                          // skip it this time round
    }
  }
  onAir.textContent = 'The radio is off air right now. The Pi may be resting: try again later.';
  playBtn.disabled = false;
}

async function prepareNext() {
  await loadList();
  const four = nextFour();
  if (four && four.id !== current?.four.id) {
    upcoming = { four, buffer: fetchBuffer(four) };
  }
}

// Every half second: schedule the next four's crossfade, and switch what the page shows halfway in.
function tick() {
  if (!ctx || !current) return;
  const now = ctx.currentTime;
  const len = current.end - current.start;
  progress.style.width = `${Math.min(100, (100 * (now - current.start)) / len)}%`;
  if (!scheduled && upcoming && now > current.end - XFADE - 10) {
    const { four, buffer } = upcoming;
    upcoming = null;
    buffer.then((b) => {
      const at = Math.max(ctx.currentTime + 0.1, current.end - XFADE);
      scheduled = startFour(four, b, at);
    }).catch(() => prepareNext());
  }
  if (scheduled && now >= scheduled.start + XFADE / 2) {
    current = scheduled;
    scheduled = null;
    show(current.four);
    prepareNext();
  } else if (!scheduled && now >= current.end) {
    current = null;                                             // nothing was ready: start afresh
    tuneIn();
  }
}
setInterval(tick, 500);

playBtn.addEventListener('click', async () => {
  if (!ctx) setupAudio();
  if (!current) {
    await ctx.resume();
    return tuneIn();
  }
  if (ctx.state === 'running') {
    await ctx.suspend();
    playBtn.textContent = 'Play';
  } else {
    await ctx.resume();
    playBtn.textContent = 'Pause';
  }
});

$('volume').addEventListener('input', (e) => {
  if (master) master.gain.setTargetAtTime(Number(e.target.value), ctx.currentTime, 0.05);
});

// --- the four on show ------------------------------------------------------------------------------
function show(four) {
  onAir.textContent = `Now playing: four organisms in ${four.key || 'their key'}`;
  renderParts(four);
}

function tallyText(t = {}) {
  const bits = [`+${t.up || 0}`, `−${t.down || 0}`];
  if (t.kicks) bits.push(`${t.kicks} kick${t.kicks === 1 ? '' : 's'}`);
  return bits.join('  ');
}

function renderParts(four) {
  partsEl.hidden = false;
  partsEl.replaceChildren(...ROLES.map((role) => partRow(four, role)));
}

function partRow(four, role) {
  const p = four.parts[role];
  const row = $('part-row').content.firstElementChild.cloneNode(true);
  row.querySelector('.role').textContent = NAMES[role];
  row.querySelector('.who').textContent = `${p.id} · gen ${p.gen}`;
  row.querySelector('.tally').textContent = tallyText(p.visitors);
  const up = row.querySelector('.up');
  const down = row.querySelector('.down');
  const kick = row.querySelector('.kick');
  const done = saved.judged[p.id];
  if (p.silent) {
    const s = row.querySelector('.silent');
    s.hidden = false;
    s.textContent = `Makes no sound of its own here: you hear ${p.silent}. Notes only.`;
    [up, down, kick].forEach((b) => { b.disabled = true; });
  } else if (done) {
    [up, down, kick].forEach((b) => { b.disabled = true; });
    ({ up, down, kick })[done]?.classList.add('chosen');
  }
  const judge = (kind, v, which) => async () => {
    [up, down, kick].forEach((b) => { b.disabled = true; });
    try {
      const d = await post({ four: four.id, role, id: p.id, kind, v });
      saved.judged[p.id] = which;
      saved.pending.push(d.mid);
      keep();
      ({ up, down, kick })[which].classList.add('chosen');
      say(`${which === 'kick' ? 'Kick' : 'Vote'} on the ${role} sent to the nursery…`);
      bump(p, which);
      row.querySelector('.tally').textContent = tallyText(p.visitors);
      watch();
    } catch (e) {
      say(e.message);
      if (!saved.judged[p.id]) [up, down, kick].forEach((b) => { b.disabled = false; });
    }
  };
  up.addEventListener('click', judge('vote', 1, 'up'));
  down.addEventListener('click', judge('vote', -1, 'down'));
  kick.addEventListener('click', judge('kick', 0, 'kick'));

  const toggle = row.querySelector('.note-toggle');
  const form = row.querySelector('.note');
  toggle.addEventListener('click', () => {
    form.hidden = !form.hidden;
    toggle.setAttribute('aria-expanded', String(!form.hidden));
    if (!form.hidden) form.querySelector('textarea').focus();
  });
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const box = form.querySelector('textarea');
    const text = box.value.trim();
    if (!text) return;
    form.querySelector('button').disabled = true;
    try {
      await post({ four: four.id, role, id: p.id, kind: 'note', text });
      box.value = '';
      form.hidden = true;
      toggle.setAttribute('aria-expanded', 'false');
      say(`Note on the ${role} kept on the Pi. Thank you: Ben reads them all.`);
    } catch (err) {
      say(err.message);
    }
    form.querySelector('button').disabled = false;
  });
  return row;
}

function bump(p, which) {
  p.visitors ??= { up: 0, down: 0, kicks: 0, notes: 0 };
  if (which === 'up') p.visitors.up++;
  else if (which === 'down') p.visitors.down++;
  else p.visitors.kicks++;
}

function say(text) { statusEl.textContent = text; }

// Ask the Pi how far this listener's verdicts got, until the breeder has counted them all.
let watching = null;
function watch() {
  if (watching || !saved.pending.length) return;
  watching = setInterval(async () => {
    try {
      const states = await get(`/verdicts.json?mids=${saved.pending.join(',')}`);
      const counted = saved.pending.filter((m) => states[m] === 'counted');
      saved.pending = saved.pending.filter((m) => m in states && states[m] !== 'counted');
      keep();
      if (counted.length) {
        say(counted.length === 1 ? 'Counted by the nursery. It now shapes who breeds next.'
          : `${counted.length} verdicts counted by the nursery.`);
        stats();
      }
    } catch { /* try again next time */ }
    if (!saved.pending.length) { clearInterval(watching); watching = null; }
  }, 3000);
}

async function stats() {
  try {
    const s = await get('/stats.json');
    $('n-state').textContent = s.nursery === 'running' ? 'Yes' : s.nursery === 'stopped' ? 'Resting' : '—';
    $('n-living').textContent = s.living;
    $('n-births').textContent = s.births.toLocaleString('en-GB');
    $('n-votes').textContent = s.verdicts.votes.toLocaleString('en-GB');
    $('n-kicks').textContent = s.verdicts.kicks.toLocaleString('en-GB');
    $('n-notes').textContent = s.verdicts.notes.toLocaleString('en-GB');
  } catch { /* the off-air line already says so */ }
}

// --- the picture: four lights where the habitat page puts the parts, breathing with the sound --------
const canvas = $('scene');
const g2 = canvas.getContext('2d');
const level = { drone: 0, pad: 0, texture: 0, accents: 0 };
const peak = { drone: 1e-3, pad: 1e-3, texture: 1e-3, accents: 1e-3 };
const BANDS = { drone: [30, 150], pad: [150, 500], texture: [500, 1500], accents: [1500, 6000] };
const grains = Array.from({ length: 70 }, () => ({ a: Math.random() * Math.PI * 2, r: Math.random(), s: Math.random() }));

function size() {
  const dpr = Math.min(devicePixelRatio || 1, 2);
  canvas.width = innerWidth * dpr;
  canvas.height = innerHeight * dpr;
  g2.setTransform(dpr, 0, 0, dpr, 0, 0);
}
addEventListener('resize', size);
size();

function listen() {
  if (!analyser || ctx.state !== 'running') {
    for (const r of ROLES) level[r] *= 0.97;
    return;
  }
  analyser.getFloatFrequencyData(bins);
  const hz = ctx.sampleRate / analyser.fftSize;
  for (const r of ROLES) {
    const [lo, hi] = BANDS[r];
    let e = 0;
    for (let i = Math.floor(lo / hz); i <= Math.ceil(hi / hz); i++) e += 10 ** (bins[i] / 10);
    peak[r] = Math.max(e, peak[r] * 0.999);                     // a slow ceiling: each light uses its own range
    const v = Math.sqrt(e / peak[r]);
    level[r] += (v - level[r]) * (r === 'accents' ? 0.25 : 0.05);
  }
}

function glow(x, y, radius, alpha) {
  const g = g2.createRadialGradient(x, y, 0, x, y, radius);
  g.addColorStop(0, `rgba(243,243,243,${alpha})`);
  g.addColorStop(1, 'rgba(243,243,243,0)');
  g2.fillStyle = g;
  g2.beginPath();
  g2.arc(x, y, radius, 0, Math.PI * 2);
  g2.fill();
}

function draw(t) {
  listen();
  const w = innerWidth, h = innerHeight;
  const left = w > 720 ? 416 : 0;
  const cx = left + (w - left) / 2;
  const cy = w > 720 ? h / 2 : h * 0.2;
  const u = Math.min(w - left, w > 720 ? h : h * 0.38) * 0.28;
  g2.fillStyle = reduced ? '#000' : 'rgba(0,0,0,0.18)';
  g2.fillRect(0, 0, w, h);
  const s = t / 1000;

  glow(cx, cy, u * 0.35, 0.10 + 0.1 * level.pad);               // the harmonic core
  // drone: wide and slow, below
  g2.save();
  g2.translate(cx, cy + u * 1.05);
  g2.scale(2.6, 0.45);
  glow(0, 0, u * (0.35 + 0.25 * level.drone), 0.18 + 0.4 * level.drone);
  g2.restore();
  // pad: a soft shifting shape, left
  g2.strokeStyle = `rgba(243,243,243,${0.15 + 0.5 * level.pad})`;
  g2.lineWidth = 1;
  g2.beginPath();
  for (let i = 0; i <= 64; i++) {
    const a = (i / 64) * Math.PI * 2;
    const r = u * (0.32 + 0.12 * level.pad + 0.04 * Math.sin(3 * a + s * 0.3) + 0.03 * Math.sin(5 * a - s * 0.2));
    const x = cx - u * 1.25 + r * Math.cos(a), y = cy + r * Math.sin(a);
    i ? g2.lineTo(x, y) : g2.moveTo(x, y);
  }
  g2.stroke();
  // texture: a cloud of grains, right
  for (const gr of grains) {
    const a = gr.a + s * 0.05 * (gr.s - 0.5);
    const r = u * 0.45 * Math.sqrt(gr.r) * (0.8 + 0.4 * level.texture);
    g2.fillStyle = `rgba(243,243,243,${(0.1 + 0.6 * level.texture) * (0.4 + 0.6 * gr.s)})`;
    g2.fillRect(cx + u * 1.25 + r * Math.cos(a), cy + r * Math.sin(a), 1.5, 1.5);
  }
  // accents: a small clear point, above, that rings when it plays
  glow(cx, cy - u * 1.1, u * (0.06 + 0.3 * level.accents), 0.3 + 0.6 * level.accents);

  if (!reduced) requestAnimationFrame(draw);       // reduced motion: one still picture
}
requestAnimationFrame(draw);

// --- start ----------------------------------------------------------------------------------------
loadList();
stats();
setInterval(stats, 30000);
watch();
