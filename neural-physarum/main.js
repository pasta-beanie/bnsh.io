import '../src/style.css'
import './style.css'

// A browser sketch of Neural Physarum's rules. The real piece runs 500,000 agents in Taichi on the
// GPU; this runs a few tens of thousands on the CPU, with the synthetic driver only. The rate
// mappings and the closed loop follow MAPPINGS.md and closed_loop.py in the neural_physarum repo.

const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)').matches
const small = matchMedia('(max-width: 700px)').matches

const G = small ? 256 : 384            // trail grid, G × G cells
const N = small ? 26000 : 36000         // agents (the real piece: 500,000)
const SENSOR_ANGLE = Math.PI / 4
const DECAY = 0.8        // evaporation, diffusion (below) and jitter tuned for this small grid
const DIFFUSE = 0.3
const JITTER = 0.3
const STEP_DT = 1 / 60

const canvas = document.querySelector('#swarm')
const ctx = canvas.getContext('2d')
const off = document.createElement('canvas')
off.width = off.height = G
const octx = off.getContext('2d')
const img = octx.createImageData(G, G)

const playBtn = document.querySelector('#sw-play')
const loopBtn = document.querySelector('#sw-loop')
const burstBtn = document.querySelector('#sw-burst')
const rateEl = document.querySelector('#sw-rate')
const loopEl = document.querySelector('#sw-gain')
const meter = document.querySelector('#sw-meter')

// Agents start scattered with random headings
const ax = new Float32Array(N), ay = new Float32Array(N), ah = new Float32Array(N)
let trail = new Float32Array(G * G), next = new Float32Array(G * G)
const glow = new Float32Array(G * G)

function seed() {
  let s = 7
  const rand = () => ((s = (s * 16807) % 2147483647) / 2147483647)
  for (let i = 0; i < N; i++) {
    ax[i] = rand() * G
    ay[i] = rand() * G
    ah[i] = rand() * Math.PI * 2
  }
  trail.fill(0); glow.fill(0)
}

// Synthetic driver: a slow oscillating baseline plus occasional bursts (rate r runs 0..2)
const driver = { t: 0, burst: 0, burstProbScale: 1, baselineOffset: 0 }
function driverRate() {
  driver.t += STEP_DT
  const base = 0.55 + 0.15 * Math.sin(driver.t * 2 * Math.PI / 9) + 0.06 * Math.sin(driver.t * 2 * Math.PI / 3.7)
  if (Math.random() < 0.16 * STEP_DT * driver.burstProbScale) driver.burst = 1
  driver.burst *= 0.97
  return Math.max(0, Math.min(2, base + driver.baselineOffset + 1.3 * driver.burst))
}

// Closed loop: compare a fast average of trail density with a 20-second average of itself
const loop = { on: true, fast: 0, slow: 0, ready: false, scale: 1 }
function feedback(density) {
  if (!loop.ready) { loop.fast = loop.slow = density; loop.ready = true }
  loop.fast += (density - loop.fast) * (1 - Math.exp(-STEP_DT / 1))
  loop.slow += (density - loop.slow) * (1 - Math.exp(-STEP_DT / 20))
  if (!loop.on) { loop.scale = 1; driver.burstProbScale = 1; driver.baselineOffset = 0; return }
  const error = (loop.fast - loop.slow) / Math.max(1e-6, loop.slow)
  const drive = -1.5 * error
  loop.scale = Math.min(4, Math.max(0.2, Math.exp(drive)))
  driver.burstProbScale = loop.scale
  driver.baselineOffset = 0.25 * Math.tanh(drive)
}

const at = (x, y) => ((y + G) % G) * G + ((x + G) % G)
const sense = (x, y) => trail[at(x | 0, y | 0)]

let rate = 0
function step() {
  rate = driverRate()
  // MAPPINGS.md section 2: deposit and turn unchanged, sensor distance × 1.5 for the smaller grid
  const deposit = 0.3 + rate * 2.2 * 0.7
  const dist = (2 + (1 - 0.4 * rate) * 10 * 0.5) * 1.5
  const turn = 0.05 * Math.PI + rate * 0.3 * 0.35 * Math.PI
  const bursting = driver.burst > 0.15

  for (let i = 0; i < N; i++) {
    const x = ax[i], y = ay[i], h = ah[i]
    const f = sense(x + Math.cos(h) * dist, y + Math.sin(h) * dist)
    const l = sense(x + Math.cos(h - SENSOR_ANGLE) * dist, y + Math.sin(h - SENSOR_ANGLE) * dist)
    const r = sense(x + Math.cos(h + SENSOR_ANGLE) * dist, y + Math.sin(h + SENSOR_ANGLE) * dist)
    let nh = h + (Math.random() - 0.5) * JITTER
    if (f >= l && f >= r) { /* keep going */ }
    else if (f < l && f < r) nh += (Math.random() < 0.5 ? -1 : 1) * turn
    else if (l > r) nh -= turn
    else nh += turn
    let nx = x + Math.cos(nh), ny = y + Math.sin(nh)
    nx = (nx + G) % G; ny = (ny + G) % G
    ax[i] = nx; ay[i] = ny; ah[i] = nh
    const c = at(nx | 0, ny | 0)
    trail[c] += deposit
    if (bursting) glow[c] += driver.burst * 0.6
  }

  // Diffuse (3 × 3 mean) and evaporate; fade the glow fast
  let sum = 0
  for (let y = 0; y < G; y++) {
    const ym = ((y - 1 + G) % G) * G, y0 = y * G, yp = ((y + 1) % G) * G
    for (let x = 0; x < G; x++) {
      const xm = (x - 1 + G) % G, xp = (x + 1) % G
      const blur = (trail[ym + xm] + trail[ym + x] + trail[ym + xp] + trail[y0 + xm] + trail[y0 + x] + trail[y0 + xp] + trail[yp + xm] + trail[yp + x] + trail[yp + xp]) / 9
      const v = (trail[y0 + x] * (1 - DIFFUSE) + blur * DIFFUSE) * DECAY
      next[y0 + x] = v
      sum += v
      glow[y0 + x] *= 0.8
    }
  }
  ;[trail, next] = [next, trail]
  feedback(sum / (G * G))
}

// "Piece" look: log tone map, cool trail, warm glow where activity is
function render() {
  const d = img.data
  const k = 1 / Math.log1p(150)  // 150 = full brightness, as in the piece
  for (let i = 0, p = 0; i < G * G; i++, p += 4) {
    const t = Math.min(1, Math.log1p(trail[i]) * k)
    // Glow lights the strands themselves (times t), so a burst warms the network without a halo
    const g = Math.min(1, glow[i] * 0.35) * t
    d[p] = Math.min(255, 120 * t * (1 - g) + 255 * g)
    d[p + 1] = Math.min(255, 150 * t * (1 - g) + 170 * g)
    d[p + 2] = Math.min(255, 185 * t * (1 - g) + 90 * g)
    d[p + 3] = 255
  }
  octx.putImageData(img, 0, 0)
  ctx.imageSmoothingEnabled = true
  const v = view()
  ctx.drawImage(off, v.x, v.y, v.side, v.side)
}

// The grid is square; the stage may not be. Cover it, cropping the overflow, never stretching.
function view() {
  const side = Math.max(canvas.width, canvas.height)
  return { side, x: (canvas.width - side) / 2, y: (canvas.height - side) / 2 }
}

function readout() {
  rateEl.textContent = rate.toFixed(2)
  meter.style.transform = `scaleX(${(rate / 2).toFixed(3)})`
  loopEl.textContent = loop.on ? `on, signal × ${loop.scale.toFixed(2)}` : 'off'
}

function resize() {
  const r = canvas.getBoundingClientRect()
  const dpr = Math.min(devicePixelRatio || 1, 2)
  canvas.width = Math.round(r.width * dpr)
  canvas.height = Math.round(r.height * dpr)
  render()
}

// Food: a tap drops a blob of trail that the agents find and connect to
canvas.addEventListener('pointerdown', (e) => {
  const r = canvas.getBoundingClientRect()
  const v = view(), k = canvas.width / r.width
  const cx = (((e.clientX - r.left) * k - v.x) / v.side) * G, cy = (((e.clientY - r.top) * k - v.y) / v.side) * G
  for (let y = -6; y <= 6; y++) for (let x = -6; x <= 6; x++) {
    if (x * x + y * y <= 36) trail[at((cx + x) | 0, (cy + y) | 0)] += 40
  }
  if (!playing) { render() }
})

let playing = false, visible = true, frameCount = 0
function frame() {
  if (!playing || !visible || document.hidden) { raf = 0; return }
  step()
  render()
  if (++frameCount % 6 === 0) readout()
  raf = requestAnimationFrame(frame)
}
let raf = 0
function wake() { if (playing && visible && !document.hidden && !raf) raf = requestAnimationFrame(frame) }

function setPlaying(p) {
  playing = p
  playBtn.setAttribute('aria-pressed', String(!p))
  playBtn.textContent = p ? 'Pause' : 'Play'
  wake()
}

playBtn.addEventListener('click', () => setPlaying(!playing))
loopBtn.addEventListener('click', () => {
  loop.on = !loop.on
  loopBtn.setAttribute('aria-pressed', String(loop.on))
  loopBtn.textContent = loop.on ? 'Feedback on' : 'Feedback off'
  readout()
})
burstBtn.addEventListener('click', () => { driver.burst = 1; if (!playing) { step(); render(); readout() } })

new ResizeObserver(resize).observe(canvas)
new IntersectionObserver(([e]) => { visible = e.isIntersecting; wake() }).observe(canvas)
document.addEventListener('visibilitychange', wake)

seed()
// Grow a network before the first paint so the page opens on the swarm, not on noise
for (let i = 0; i < 300; i++) step()
loop.ready = false  // start the feedback averages from the grown network, not the empty field
resize()
readout()
setPlaying(!reduceMotion)
if (reduceMotion) document.querySelector('#sw-still').hidden = false
