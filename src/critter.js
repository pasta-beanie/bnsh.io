// A tiny 1-bit critter that lives on the homepage desktop: one of sonic-bin's sound organisms let out
// to roam. It walks along the bottom of the screen, stops to look around, blinks, dozes off, hops when the pointer
// comes close, and dances while the radio plays. 8 frames a second on purpose: pixel-art timing.

// 12 x 11 pixel frames. A round sound organism with a sprout on top; it faces right, flipped to walk left.
const SPRITES = {
  walkA: ['.......#....', '......#.....', '....####....', '..########..', '.##########.', '.##.##.####.', '.##########.', '..########..', '...######...', '...#....#...', '..##....##..'],
  walkB: ['.......#....', '......#.....', '....####....', '..########..', '.##########.', '.##.##.####.', '.##########.', '..########..', '...######...', '....#..#....', '...##..##...'],
  blink: ['.......#....', '......#.....', '....####....', '..########..', '.##########.', '.##########.', '.##########.', '..########..', '...######...', '...#....#...', '..##....##..'],
  sleep: ['............', '....##......', '....####....', '..########..', '.##########.', '.##########.', '.##########.', '..########..', '...######...', '...#....#...', '..##....##..'],
  hop:   ['.......#....', '......#.....', '....####....', '..########..', '.##########.', '.##.##.####.', '.##########.', '..########..', '...######...', '..#......#..', '............'],
};
const PX = 3, W = 12 * PX, H = 11 * PX;

function svgFor(rows) {
  let rects = '';
  rows.forEach((row, y) => [...row].forEach((c, x) => {
    if (c === '#') rects += `<rect x="${x * PX}" y="${y * PX}" width="${PX}" height="${PX}"/>`;
  }));
  return `<svg width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" shape-rendering="crispEdges" fill="currentColor">${rects}</svg>`;
}

const el = document.createElement('div');
el.className = 'critter';
el.setAttribute('aria-hidden', 'true');
el.innerHTML = Object.entries(SPRITES).map(([k, rows]) => `<span data-f="${k}">${svgFor(rows)}</span>`).join('')
  + '<b class="zz">z</b>';
document.body.append(el);

const frames = Object.fromEntries([...el.querySelectorAll('[data-f]')].map((s) => [s.dataset.f, s]));
const show = (name) => { for (const k in frames) frames[k].hidden = k !== name; };
const audio = document.getElementById('radio-audio');

let x = Math.random() * (innerWidth - W), dir = 1, state = 'walk', left = 30, tick = 0, idles = 0;
let px = -999, py = -999, hopped = -99;

function next(s, steps) { state = s; left = steps; }
function choose() {
  if (state === 'walk') { idles++; return next('idle', 8 + Math.random() * 16); }
  if (state === 'idle' && idles >= 3 && Math.random() < 0.5) { idles = 0; return next('sleep', 48 + Math.random() * 48); }
  if (Math.random() < 0.3) dir = -dir;
  next('walk', 16 + Math.random() * 40);
}

function step() {
  tick++;
  const dancing = audio && !audio.paused;
  const near = Math.abs(px - (x + W / 2)) < 70 && innerHeight - py < 90;
  if (dancing && state !== 'dance') next('dance', 1);
  if (!dancing && state === 'dance') next('idle', 8);
  if (near && state !== 'hop' && state !== 'dance' && tick - hopped > 24) { hopped = tick; dir = px < x + W / 2 ? -1 : 1; next('hop', 3); }

  let f = 'walkA', lift = 0;
  if (state === 'walk') {
    x += dir * 3;
    if (x < 0 || x > innerWidth - W) { dir = -dir; x = Math.max(0, Math.min(innerWidth - W, x)); }
    f = tick % 2 ? 'walkA' : 'walkB';
  } else if (state === 'idle') {
    f = tick % 14 === 0 ? 'blink' : 'walkA';
    if (tick % 10 === 0 && Math.random() < 0.4) dir = -dir; // looks around
  } else if (state === 'sleep') {
    f = 'sleep';
  } else if (state === 'hop') {
    f = 'hop'; lift = left === 2 ? 9 : 3;
  } else if (state === 'dance') {
    f = tick % 4 < 2 ? 'hop' : 'walkA'; lift = tick % 4 < 2 ? 6 : 0;
    if (tick % 8 === 0) dir = -dir;
  }
  if (state !== 'dance' && --left <= 0) choose();
  show(f);
  el.classList.toggle('asleep', state === 'sleep');
  el.style.transform = `translate(${Math.round(x)}px, ${-lift}px) scaleX(${dir})`;
}

addEventListener('pointermove', (e) => { px = e.clientX; py = e.clientY; }, { passive: true });
addEventListener('resize', () => { x = Math.min(x, innerWidth - W); });

if (matchMedia('(prefers-reduced-motion: reduce)').matches) {
  show('sleep');
  el.classList.add('asleep', 'still');
  el.style.transform = `translate(${Math.round(x)}px, 0)`;
} else {
  let timer = null;
  const run = () => {
    clearInterval(timer);
    timer = document.hidden ? null : setInterval(step, 125);
  };
  document.addEventListener('visibilitychange', run);
  step();
  run();
}
