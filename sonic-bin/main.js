// sonic-bin radio: plays the fours the Raspberry Pi renders, one after another with a crossfade,
// and sends listeners' votes and notes back to the Pi's breeder (sonic-bin docs/radio.md).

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
saved.judged ??= {};          // organism id -> 'up' | 'down' (or 'kick', from before kicks were taken off)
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
  // the four's liner note: one plain line the Pi writes from the organisms' genes (absent on older fours)
  const liner = document.getElementById('liner');
  if (liner) {
    liner.textContent = typeof four.liner === 'string' ? four.liner.slice(0, 200) : '';
    liner.hidden = !liner.textContent;
  }
  // what the whole mix sounds like, from Ears listening on the Pi (absent on older fours, or when it was too warm)
  const ears = typeof four.ears === 'string' ? four.ears.slice(0, 200) : '';
  $('ears-text').textContent = ears;
  $('ears').hidden = !ears;
  renderParts(four);
  morphTo(four);
  if (reduced) still();
}

function tallyText(t = {}) {
  return `+${t.up || 0}  −${t.down || 0}`;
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
  familyTree(row.querySelector('.family'), p);
  const up = row.querySelector('.up');
  const down = row.querySelector('.down');
  const done = saved.judged[p.id];
  if (p.silent) {
    const s = row.querySelector('.silent');
    s.hidden = false;
    s.textContent = `Makes no sound of its own here: you hear ${p.silent}. Notes only.`;
    [up, down].forEach((b) => { b.disabled = true; });
  } else if (done) {
    [up, down].forEach((b) => { b.disabled = true; });
    ({ up, down })[done]?.classList.add('chosen');
  }
  const judge = (kind, v, which) => async () => {
    [up, down].forEach((b) => { b.disabled = true; });
    try {
      const d = await post({ four: four.id, role, id: p.id, kind, v });
      saved.judged[p.id] = which;
      saved.pending.push(d.mid);
      keep();
      ({ up, down })[which].classList.add('chosen');
      say(`Vote on the ${role} sent to the nursery…`);
      bump(p, which);
      row.querySelector('.tally').textContent = tallyText(p.visitors);
      watch();
    } catch (e) {
      say(e.message);
      if (!saved.judged[p.id]) [up, down].forEach((b) => { b.disabled = false; });
    }
  };
  up.addEventListener('click', judge('vote', 1, 'up'));
  down.addEventListener('click', judge('vote', -1, 'down'));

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

// The family tree strip: grandparents on the left, parents in the middle, the organism playing on
// the right. Hover or tap a dot (screen readers get the whole tree as the drawing's label) to read its id and generation. Older fours carry no family
// (the Pi started sending it on 8 Dec 2026), so the strip stays hidden for them.
const SVG = 'http://www.w3.org/2000/svg';
const label = (n) => `${n.id} · gen ${n.gen ?? '?'}`;

function familyTree(box, p) {
  if (!Array.isArray(p.family)) return;
  const fam = p.family.slice(0, 2).filter((n) => n && typeof n.id === 'string');
  const svg = box.querySelector('svg');
  const text = box.querySelector('.family-label');
  const grand = fam.reduce((k, n) => k + (Array.isArray(n.parents) ? Math.min(2, n.parents.length) : 0), 0);
  const summary = fam.length
    ? `${fam.length} ${fam.length === 1 ? 'parent' : 'parents'} · ${grand} ${grand === 1 ? 'grandparent' : 'grandparents'}`
    : 'A founder: no parents';
  text.textContent = summary;
  const say = [`Family of ${label(p)}.`];
  const el = (name, attrs, parent) => {
    const e = document.createElementNS(SVG, name);
    for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, v);
    parent.append(e);
    return e;
  };
  const lines = el('g', {}, svg);
  const dots = el('g', {}, svg);
  const H = 28, X = { grand: 8, parent: 60, self: 112 };
  const dot = (x, y, n, cls) => {
    const g = el('g', {}, dots);
    const hit = el('circle', { cx: x, cy: y, r: 7, class: 'hit' }, g);
    el('circle', { cx: x, cy: y, r: 2.5, class: `node ${cls}` }, g);
    const on = () => {
      svg.querySelectorAll('.on').forEach((o) => o.classList.remove('on'));
      g.classList.add('on');
      text.textContent = `${cls === 'self' ? 'this one' : cls} ${label(n)}`;
    };
    const off = () => { g.classList.remove('on'); text.textContent = summary; };
    hit.addEventListener('pointerenter', on);
    hit.addEventListener('pointerleave', off);
    hit.addEventListener('click', on);                       // a tap on a phone
  };
  const selfY = H / 2;
  fam.forEach((n, i) => {
    const band = H / fam.length;
    const y = band * (i + 0.5);
    el('line', { x1: X.parent, y1: y, x2: X.self, y2: selfY }, lines);
    const gps = (Array.isArray(n.parents) ? n.parents : []).slice(0, 2).filter((q) => q && typeof q.id === 'string');
    gps.forEach((q, j) => {
      const gy = band * i + (band / gps.length) * (j + 0.5);
      el('line', { x1: X.grand, y1: gy, x2: X.parent, y2: y }, lines);
      dot(X.grand, gy, q, 'grandparent');
    });
    dot(X.parent, y, n, 'parent');
    say.push(`Parent ${label(n)}${gps.length ? `, whose parents are ${gps.map(label).join(' and ')}` : ''}.`);
  });
  dot(X.self, selfY, p, 'self');
  if (!fam.length) say.push('A founder, with no parents.');
  svg.setAttribute('aria-label', say.join(' '));
  box.hidden = false;
}

function bump(p, which) {
  p.visitors ??= { up: 0, down: 0, kicks: 0, notes: 0 };
  if (which === 'up') p.visitors.up++;
  else p.visitors.down++;
}

function say(text) { statusEl.textContent = text; }

// Ask the Pi how far this listener's verdicts got, until the breeder has counted them all: every
// 5 s for at most 2 minutes (light on the Pi); anything still waiting is asked again on the next visit.
let watching = null;
function watch() {
  if (watching || !saved.pending.length) return;
  const until = Date.now() + 120000;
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
    if (!saved.pending.length || Date.now() > until) { clearInterval(watching); watching = null; }
  }, 5000);
}

async function stats() {
  try {
    const s = await get('/stats.json');
    $('n-state').textContent = s.nursery === 'running' ? 'Yes' : s.nursery === 'stopped' ? 'Resting' : '—';
    $('n-living').textContent = s.living;
    $('n-births').textContent = s.births.toLocaleString('en-GB');
    $('n-votes').textContent = s.verdicts.votes.toLocaleString('en-GB');
    $('n-onair').textContent = s.on_air;
    $('n-notes').textContent = s.verdicts.notes.toLocaleString('en-GB');
    crowdLine(s.crowd);
    diaryLines(s.diary);
  } catch { /* the off-air line already says so */ }
}

// Crowd vs curator: two totals from the Pi (absent before 8 Dec 2026, or when nobody has overlapped yet)
const WORDS = ['no', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten'];
function crowdLine(c) {
  const el = $('crowd');
  const of = Number.isInteger(c?.of) ? c.of : 0;
  const agreed = Number.isInteger(c?.agreed) ? Math.min(c.agreed, of) : 0;
  el.hidden = of < 1;
  if (el.hidden) return;
  const n = (k) => WORDS[k] ?? String(k);
  el.textContent = of === 1
    ? `Ben and the listeners have both voted on one organism so far, and ${agreed ? 'agreed' : 'disagreed'} on it.`
    : of >= 10
      ? `Ben and the listeners agreed on ${n(agreed)} of the last ${n(of)} organisms they both voted on.`
      : `Ben and the listeners agreed on ${n(agreed)} of the ${n(of)} organisms they have both voted on.`;
}

// What changed tonight: the steward's own sentences from the live set on Ben's Mac, sent to the Pi
// (absent before 8 Dec 2026, empty when the steward hasn't acted in the last 12 hours)
function diaryLines(lines) {
  const ok = Array.isArray(lines) ? lines.filter((l) => l && typeof l.text === 'string' && typeof l.time === 'string').slice(-2) : [];
  $('diary').hidden = !ok.length;
  $('diary-lines').replaceChildren(...ok.map((l) => {
    const li = document.createElement('li');
    const t = document.createElement('time');
    t.textContent = l.time.slice(0, 5);
    const text = l.text.slice(0, 200);
    li.append(t, text.charAt(0).toUpperCase() + text.slice(1));
    return li;
  }));
}

// --- the picture: a flow field seeded by the four organisms playing, moved by their sound ---------
// Each four grows its own field from its organisms' ids: how large its eddies are, how much they curl,
// which way the current runs. When the radio crossfades, the field morphs into the next four's. The
// sound moves it: the drone sets the current's speed, the pad how tightly it curls, the texture how
// grainy the particles are, and each accent sets off a bloom of new particles.
const canvas = $('scene');
const g2 = canvas.getContext('2d');
const level = { drone: 0, pad: 0, texture: 0, accents: 0 };
const peak = { drone: 1e-3, pad: 1e-3, texture: 1e-3, accents: 1e-3 };
const BANDS = { drone: [30, 150], pad: [150, 500], texture: [500, 1500], accents: [1500, 6000] };
const TAU = Math.PI * 2;
const MORPH_S = 6;            // a field becomes the next four's over this long

function rng(seed) {          // mulberry32
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function hash(text) {
  let h = 2166136261;
  for (const c of text) h = Math.imul(h ^ c.charCodeAt(0), 16777619);
  return h >>> 0;
}

// 3D gradient noise with its own shuffled table, so each field is its own
function noise3(r) {
  const p = new Uint8Array(512);
  const base = [...Array(256).keys()];
  for (let i = 255; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [base[i], base[j]] = [base[j], base[i]]; }
  for (let i = 0; i < 512; i++) p[i] = base[i & 255];
  const fade = (t) => t * t * t * (t * (t * 6 - 15) + 10);
  const lerp = (a, b, t) => a + t * (b - a);
  const grad = (h, x, y, z) => {
    const u = (h & 15) < 8 ? x : y;
    const v = (h & 15) < 4 ? y : (h & 15) === 12 || (h & 15) === 14 ? x : z;
    return ((h & 1) ? -u : u) + ((h & 2) ? -v : v);
  };
  return (x, y, z) => {
    const X = Math.floor(x) & 255, Y = Math.floor(y) & 255, Z = Math.floor(z) & 255;
    x -= Math.floor(x); y -= Math.floor(y); z -= Math.floor(z);
    const u = fade(x), v = fade(y), w = fade(z);
    const A = p[X] + Y, AA = p[A] + Z, AB = p[A + 1] + Z, B = p[X + 1] + Y, BA = p[B] + Z, BB = p[B + 1] + Z;
    return lerp(lerp(lerp(grad(p[AA], x, y, z), grad(p[BA], x - 1, y, z), u),
      lerp(grad(p[AB], x, y - 1, z), grad(p[BB], x - 1, y - 1, z), u), v),
    lerp(lerp(grad(p[AA + 1], x, y, z - 1), grad(p[BA + 1], x - 1, y, z - 1), u),
      lerp(grad(p[AB + 1], x, y - 1, z - 1), grad(p[BB + 1], x - 1, y - 1, z - 1), u), v), w);
  };
}

// One four's field: everything about its shape comes from the organisms' ids
function makeField(four) {
  const ids = four ? ROLES.map((r) => four.parts[r].id).join('·') : 'sonic-bin';
  const r = rng(hash(ids));
  return {
    noise: noise3(r),
    scale: 0.0011 + 0.0024 * r(),           // eddy size (smaller = larger eddies)
    detail: 0.15 + 0.45 * r(),               // a finer second layer
    curl: 1.4 + 2.4 * r(),                   // how far the flow turns
    heading: r() * TAU,                      // the current's overall direction
    drift: 0.015 + 0.04 * r(),               // how fast the field itself changes
    blooms: Array.from({ length: 3 }, () => [0.25 + 0.6 * r(), 0.2 + 0.6 * r()]),
  };
}

function angle(f, x, y, z) {
  const n = f.noise(x * f.scale, y * f.scale, z)
    + f.detail * f.noise(x * f.scale * 3.1, y * f.scale * 3.1, z * 1.7 + 9);
  return f.heading + n * f.curl * (1 + 0.8 * level.pad) * Math.PI;
}

let field = makeField(null);
let nextField = null;
let morph = 0;                // 0..1 from field to nextField
let zt = 0;
let accentFloor = 0;
let bloomAt = 0;
let parts = [];
let W = 0, H = 0;

function spawn(p, x, y) {
  p.x = x ?? Math.random() * W;
  p.y = y ?? Math.random() * H;
  p.age = 0;
  p.life = 120 + Math.random() * 360;
  p.bloom = x !== undefined;
}

function size() {
  const dpr = Math.min(devicePixelRatio || 1, 1.5);       // soft trails don't need full retina: kinder to phones
  W = innerWidth; H = innerHeight;
  canvas.width = W * dpr;
  canvas.height = H * dpr;
  g2.setTransform(dpr, 0, 0, dpr, 0, 0);
  g2.fillStyle = '#000';
  g2.fillRect(0, 0, W, H);
  const n = Math.round(Math.min(3500, Math.max(900, (W * H) / 420)));
  parts = Array.from({ length: n }, () => { const p = {}; spawn(p); p.age = Math.random() * p.life; return p; });
}
addEventListener('resize', size);
size();

function morphTo(four) {
  if (nextField) field = nextField;          // a morph still going: jump to its end
  nextField = makeField(four);
  morph = 0;
}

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
    peak[r] = Math.max(e, peak[r] * 0.999);                     // a slow ceiling: each part uses its own range
    const v = Math.sqrt(e / peak[r]);
    level[r] += (v - level[r]) * (r === 'accents' ? 0.25 : 0.05);
  }
}

function step(dt) {
  listen();
  zt += dt * (field.drift + 0.04 * level.drone);
  if (nextField) {
    morph = Math.min(1, morph + dt / MORPH_S);
    if (morph >= 1) { field = nextField; nextField = null; morph = 0; }
  }
  // an accent: a bloom of new particles at one of the field's bloom points
  accentFloor += (level.accents - accentFloor) * 0.02;
  if (level.accents - accentFloor > 0.22 && zt - bloomAt > 1.5) {
    bloomAt = zt;
    const f = nextField && morph > 0.5 ? nextField : field;
    const [bx, by] = f.blooms[Math.floor(Math.random() * f.blooms.length)];
    for (let i = 0; i < 160; i++) {
      const a = Math.random() * TAU, d = Math.random() * 18;
      spawn(parts[Math.floor(Math.random() * parts.length)], bx * W + d * Math.cos(a), by * H + d * Math.sin(a));
    }
  }
  const speed = (0.55 + 2.4 * level.drone) * dt * 60;
  const grain = 1.4 * level.texture;
  const calm = [], bloom = [];
  for (const p of parts) {
    let a = angle(field, p.x, p.y, zt);
    let vx = Math.cos(a), vy = Math.sin(a);
    if (nextField) {
      a = angle(nextField, p.x, p.y, zt);
      vx += (Math.cos(a) - vx) * morph;
      vy += (Math.sin(a) - vy) * morph;
    }
    const x0 = p.x, y0 = p.y;
    p.x += vx * speed + (Math.random() - 0.5) * grain;
    p.y += vy * speed + (Math.random() - 0.5) * grain;
    p.age += dt * 60;
    if (p.age > p.life || p.x < -10 || p.x > W + 10 || p.y < -10 || p.y > H + 10) { spawn(p); continue; }
    (p.bloom && p.age < 90 ? bloom : calm).push(x0, y0, p.x, p.y);
  }
  return { calm, bloom };
}

function paint({ calm, bloom }, fade) {
  g2.fillStyle = `rgba(0,0,0,${fade})`;
  g2.fillRect(0, 0, W, H);
  const energy = (level.drone + level.pad + level.texture) / 3;
  g2.lineWidth = 1;
  for (const [segs, alpha] of [[calm, 0.16 + 0.2 * energy], [bloom, 0.35 + 0.4 * level.accents]]) {
    if (!segs.length) continue;
    g2.strokeStyle = `rgba(243,243,243,${alpha})`;
    g2.beginPath();
    for (let i = 0; i < segs.length; i += 4) { g2.moveTo(segs[i], segs[i + 1]); g2.lineTo(segs[i + 2], segs[i + 3]); }
    g2.stroke();
  }
}

let last = performance.now();
function draw(t) {
  const dt = Math.min(0.05, (t - last) / 1000);
  last = t;
  paint(step(dt), 0.06);
  requestAnimationFrame(draw);
}

// Reduced motion: one still picture of the field, grown offscreen, redrawn when the four changes
function still() {
  g2.fillStyle = '#000';
  g2.fillRect(0, 0, W, H);
  if (nextField) { field = nextField; nextField = null; }
  for (let i = 0; i < 240; i++) paint(step(1 / 60), 0.012);
}

if (reduced) still();
else requestAnimationFrame(draw);

// --- start ----------------------------------------------------------------------------------------
loadList();
stats();
setInterval(() => { if (!document.hidden) stats(); }, 120000);   // every 2 minutes, only while looked at
document.addEventListener('visibilitychange', () => { if (!document.hidden) stats(); });
watch();
