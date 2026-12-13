import './style.css'
import './home.css'

// Homepage: the swarm in the first screen, and the sonic-bin excerpt.

/* ---------------------------------------------------------------------------------------------
   The field: a homepage variant of Neural Physarum (same agent rules, driver and closed loop as
   neural-physarum/main.js), with three permanent food sources at the three offers and one the
   visitor moves. Words on the page are walls the agents cannot enter, so the network grows round them.
   --------------------------------------------------------------------------------------------- */

const stage = document.querySelector('.stage')
const q = new URLSearchParams(location.search)   // ?still, ?grow=n and ?hold=x,y exist only for screenshots
const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)').matches || q.has('still')
const small = matchMedia('(max-width: 700px)').matches

const CELLS = small ? 70000 : 150000   // trail grid area; its shape follows the stage
const DENSITY = 0.24                   // agents per cell, as on the Neural Physarum page
const SENSOR_ANGLE = Math.PI / 4
const DECAY = 0.8
const DIFFUSE = 0.3
const JITTER = 0.3
const STEP_DT = 1 / 60
const FOOD = 5                         // trail added per cell per step inside a food source
// Homepage rule, not in the piece: an agent leaves a full trail only while fed. It refills at a food
// source and runs down as it walks, so veins far from food thin out and the field has empty ground.
const HUNGER = 0.9945                  // energy kept per step: half gone after about 125 cells
const STARVED = 0.06                   // trail a spent agent still leaves
const SCENT = 8                        // how hard a spent agent is pulled toward food, in trail units
const VISITOR = 3                      // the visitor's food smells this much stronger than an offer's
// Food runs out, as it does for the real organism: every agent that feeds at a source takes a bite. An
// emptied source goes quiet and regrows before it opens again, so the network abandons a node, settles
// on the other two, then reaches back when it returns. Three stocks, three independent clocks.
const BITE = 0.0000014                 // stock one feeding agent takes, per step (a busy source lasts about 25 s)
const REGROW = 1 / (60 * 9)            // a closed source refills in about 9 seconds

let W, H, N, ax, ay, ah, ae, scents, reach2, trail, next, glow, mask, off, octx, img, foodR, ctx, canvas
let nodes = []                                   // the three offers
const food = { x: 0.5, y: 0.5, life: 0 }         // the visitor's source, in stage fractions

function setup() {
  const r = stage.getBoundingClientRect()
  W = Math.round(Math.sqrt(CELLS * r.width / r.height))
  H = Math.round(CELLS / W)
  N = Math.round(W * H * DENSITY)
  foodR = Math.max(3, Math.round(W / 100))
  ax = new Float32Array(N); ay = new Float32Array(N); ah = new Float32Array(N); ae = new Float32Array(N)
  trail = new Float32Array(W * H); next = new Float32Array(W * H)
  glow = new Float32Array(W * H); mask = new Uint8Array(W * H)

  const kx = W / r.width, ky = H / r.height, PAD = 8
  for (const el of stage.parentElement.querySelectorAll('[data-void]')) {
    const b = el.getBoundingClientRect()
    if (!b.width) continue
    const x0 = Math.max(0, Math.floor((b.left - r.left - PAD) * kx)), x1 = Math.min(W, Math.ceil((b.right - r.left + PAD) * kx))
    const y0 = Math.max(0, Math.floor((b.top - r.top - PAD) * ky)), y1 = Math.min(H, Math.ceil((b.bottom - r.top + PAD) * ky))
    for (let y = Math.max(0, y0); y < y1; y++) mask.fill(1, y * W + x0, y * W + Math.max(x0, x1))
  }
  nodes = [...stage.querySelectorAll('.offer')].map((el) => {
    const b = el.querySelector('.dot').getBoundingClientRect()
    return { x: (b.left + b.width / 2 - r.left) * kx, y: (b.top + b.height / 2 - r.top) * ky, boost: 0, stock: 1, open: true, bites: 0 }
  })
  nodes.forEach((n, i) => { n.stock = [1, 0.75, 0.5][i] })   // staggered, so the first emptying comes early and alone

  // Food can be smelt from a distance; only hungry agents follow the smell
  reach2 = (W / 7) ** 2
  scents = []   // filled one source per slice by smellOf(), before the first step

  let s = 7
  const rand = () => ((s = (s * 16807) % 2147483647) / 2147483647)
  for (let i = 0; i < N; i++) {
    do { ax[i] = rand() * W; ay[i] = rand() * H } while (mask[(ay[i] | 0) * W + (ax[i] | 0)])
    ah[i] = rand() * Math.PI * 2
    ae[i] = rand() * 0.5
  }

  off = document.createElement('canvas'); off.width = W; off.height = H
  octx = off.getContext('2d'); img = octx.createImageData(W, H)
  const dpr = Math.min(devicePixelRatio || 1, 2)
  canvas.width = Math.round(r.width * dpr); canvas.height = Math.round(r.height * dpr)
  loop.ready = false
}

function smellOf(n) {
  const a = new Float32Array(W * H)
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) a[y * W + x] = 1 / (1 + ((x - n.x) ** 2 + (y - n.y) ** 2) / reach2)
  return a
}

// Synthetic driver and closed loop, unchanged from the Neural Physarum page
const driver = { t: 0, burst: 0, burstProbScale: 1, baselineOffset: 0 }
function driverRate() {
  driver.t += STEP_DT
  const base = 0.55 + 0.15 * Math.sin(driver.t * 2 * Math.PI / 9) + 0.06 * Math.sin(driver.t * 2 * Math.PI / 3.7)
  if (Math.random() < 0.16 * STEP_DT * driver.burstProbScale) driver.burst = 1
  driver.burst *= 0.97
  return Math.max(0, Math.min(2, base + driver.baselineOffset + 1.3 * driver.burst))
}
const loop = { fast: 0, slow: 0, ready: false, scale: 1 }
function feedback(density) {
  if (!loop.ready) { loop.fast = loop.slow = density; loop.ready = true }
  loop.fast += (density - loop.fast) * (1 - Math.exp(-STEP_DT / 1))
  loop.slow += (density - loop.slow) * (1 - Math.exp(-STEP_DT / 20))
  const drive = -1.5 * (loop.fast - loop.slow) / Math.max(1e-6, loop.slow)
  loop.scale = Math.min(4, Math.max(0.2, Math.exp(drive)))
  driver.burstProbScale = loop.scale
  driver.baselineOffset = 0.25 * Math.tanh(drive)
}

let fx = 0, fy = 0, fOn = 0, w0 = 1, w1 = 1, w2 = 1   // the visitor's food in cells, and each source's smell, set each step
// The frame is the dish wall, like the words: nothing smells or crosses past it
const sense = (x, y, hunger) => {
  if (x < 0 || y < 0 || x >= W || y >= H) return -1
  const c = (y | 0) * W + (x | 0)
  if (mask[c]) return -1
  if (hunger === 0) return trail[c]
  return trail[c] + hunger * (scents[0][c] * w0 + scents[1][c] * w1 + scents[2][c] * w2 + fOn / (1 + ((x - fx) ** 2 + (y - fy) ** 2) / reach2))
}

function feed(cx, cy, amount, warm) {
  for (let y = -foodR; y <= foodR; y++) for (let x = -foodR; x <= foodR; x++) {
    const px = (cx + x) | 0, py = (cy + y) | 0
    if (x * x + y * y > foodR * foodR || px < 0 || py < 0 || px >= W || py >= H) continue
    const c = py * W + px
    trail[c] += amount
    glow[c] += warm
  }
}

function step() {
  const rate = driverRate()
  const deposit = 0.3 + rate * 2.2 * 0.7
  const dist = (2 + (1 - 0.4 * rate) * 10 * 0.5) * 1.5
  const turn = 0.05 * Math.PI + rate * 0.3 * 0.35 * Math.PI
  const bursting = driver.burst > 0.15

  for (const n of nodes) {
    if (n.open) { n.stock -= n.bites * BITE; if (n.stock <= 0) { n.stock = 0; n.open = false } }
    else if ((n.stock += REGROW) >= 1) { n.stock = 1; n.open = true }
    n.bites = 0
    if (n.open) feed(n.x, n.y, FOOD * (0.3 + 0.7 * n.stock) * (1 + 2 * n.boost), n.boost)
    n.boost *= 0.97
  }
  const smell = (n) => (n.open ? 0.3 + 0.7 * n.stock : 0)
  w0 = smell(nodes[0]); w1 = smell(nodes[1]); w2 = smell(nodes[2])
  const live = food.life > 0
  fx = food.x * W; fy = food.y * H; fOn = live ? VISITOR * Math.min(1, food.life) : 0
  if (live) { feed(fx, fy, FOOD * 1.4 * Math.min(1, food.life), 0); food.life -= STEP_DT }

  const eat = (foodR + 1) ** 2
  const n0 = nodes[0], n1 = nodes[1], n2 = nodes[2]
  for (let i = 0; i < N; i++) {
    const x = ax[i], y = ay[i], h = ah[i]
    let e = ae[i] * HUNGER
    if (n0.open && (x - n0.x) ** 2 + (y - n0.y) ** 2 < eat) { e = 1; n0.bites++ }
    else if (n1.open && (x - n1.x) ** 2 + (y - n1.y) ** 2 < eat) { e = 1; n1.bites++ }
    else if (n2.open && (x - n2.x) ** 2 + (y - n2.y) ** 2 < eat) { e = 1; n2.bites++ }
    else if (live && (x - fx) ** 2 + (y - fy) ** 2 < eat) e = 1
    ae[i] = e
    const hg = (1 - e) * SCENT
    const f = sense(x + Math.cos(h) * dist, y + Math.sin(h) * dist, hg)
    const l = sense(x + Math.cos(h - SENSOR_ANGLE) * dist, y + Math.sin(h - SENSOR_ANGLE) * dist, hg)
    const r = sense(x + Math.cos(h + SENSOR_ANGLE) * dist, y + Math.sin(h + SENSOR_ANGLE) * dist, hg)
    let nh = h + (Math.random() - 0.5) * JITTER
    if (f >= l && f >= r) { /* keep going */ }
    else if (f < l && f < r) nh += (Math.random() < 0.5 ? -1 : 1) * turn
    else if (l > r) nh -= turn
    else nh += turn
    const nx = x + Math.cos(nh), ny = y + Math.sin(nh)
    const c = (ny | 0) * W + (nx | 0)
    if (nx < 0 || ny < 0 || nx >= W || ny >= H || mask[c]) { ah[i] = Math.random() * Math.PI * 2; continue }   // walls
    ax[i] = nx; ay[i] = ny; ah[i] = nh
    trail[c] += deposit * (STARVED + e)
    if (bursting) glow[c] += driver.burst * 0.6 * e
  }

  let sum = 0
  for (let y = 0; y < H; y++) {
    const ym = Math.max(0, y - 1) * W, y0 = y * W, yp = Math.min(H - 1, y + 1) * W
    for (let x = 0; x < W; x++) {
      const xm = Math.max(0, x - 1), xp = Math.min(W - 1, x + 1)
      const blur = (trail[ym + xm] + trail[ym + x] + trail[ym + xp] + trail[y0 + xm] + trail[y0 + x] + trail[y0 + xp] + trail[yp + xm] + trail[yp + x] + trail[yp + xp]) / 9
      const v = mask[y0 + x] ? 0 : (trail[y0 + x] * (1 - DIFFUSE) + blur * DIFFUSE) * DECAY
      next[y0 + x] = v
      sum += v
      glow[y0 + x] *= 0.8
    }
  }
  ;[trail, next] = [next, trail]
  feedback(sum / (W * H))
}

// Monochrome: log tone map, white trail on the page's black; a burst only makes it brighter
function render() {
  const d = img.data
  const k = 1 / Math.log1p(150)
  for (let i = 0, p = 0; i < W * H; i++, p += 4) {
    const t = Math.min(1, Math.log1p(trail[i]) * k)
    const g = Math.min(1, glow[i] * 0.35) * t
    d[p] = d[p + 1] = d[p + 2] = 9 + 246 * (0.8 * t + 0.2 * g)
    d[p + 3] = 255
  }
  octx.putImageData(img, 0, 0)
  ctx.drawImage(off, 0, 0, canvas.width, canvas.height)
  if (food.life > 0) {   // where the visitor's food is, for touch and keyboard
    ctx.strokeStyle = `rgba(243,243,243,${0.6 * Math.min(1, food.life)})`
    ctx.lineWidth = canvas.width / stage.clientWidth
    ctx.beginPath()
    ctx.arc(food.x * canvas.width, food.y * canvas.height, 9 * ctx.lineWidth, 0, Math.PI * 2)
    ctx.stroke()
  }
}

// If the field can't run, the page still works: the offers are plain links and the rest is unaffected
try { if (stage) runField() } catch (err) { console.warn('field off:', err.message) }

function runField() {
  canvas = stage.querySelector('canvas')
  ctx = canvas.getContext('2d')
  if (!ctx) return
  const playBtn = document.querySelector('#f-play')
  const burstBtn = document.querySelector('#f-burst')

  let playing = false, visible = true, raf = 0, slow = 0, last = 0, ready = false
  function frame(now) {
    raf = 0
    if (!ready || !playing || !visible || document.hidden) return
    // A device that can't hold the frame rate sheds agents rather than stuttering
    if (last && now - last > 26) { if (++slow > 45 && N > 6000) { N = Math.round(N * 0.7); slow = 0 } } else slow = Math.max(0, slow - 1)
    last = now
    step(); render()
    raf = requestAnimationFrame(frame)
  }
  function wake() { last = 0; if (ready && playing && visible && !document.hidden && !raf) raf = requestAnimationFrame(frame) }
  function setPlaying(p) {
    playing = p
    playBtn.textContent = p ? 'Pause' : 'Play'
    wake()
  }
  // While paused, a visitor's action still shows: one step, drawn
  const redraw = () => { if (ready && !playing) { step(); render() } }

  playBtn.addEventListener('click', () => setPlaying(!playing))
  burstBtn.addEventListener('click', () => { driver.burst = 1; redraw() })

  // The visitor's food: follows a mouse, stays 8 seconds where a finger or the keyboard left it
  const place = (e, life) => {
    const r = stage.getBoundingClientRect()
    const x = (e.clientX - r.left) / r.width, y = (e.clientY - r.top) / r.height
    if (x < 0 || x > 1 || y < 0 || y > 1) return false
    food.x = x; food.y = y; food.life = life
    return true
  }
  // Hovering only moves the food; while paused it takes a tap or a key to draw a step
  stage.parentElement.addEventListener('pointermove', (e) => { if (e.pointerType === 'mouse') place(e, 1.5) })
  // A finger places food when it lifts: a scroll that starts on the field ends in pointercancel, so it leaves nothing
  const tap = (e) => { if (!e.target.closest('a,button') && place(e, 8)) redraw() }
  stage.addEventListener('pointerdown', (e) => { if (e.pointerType !== 'touch') tap(e) })
  stage.addEventListener('pointerup', (e) => { if (e.pointerType === 'touch') tap(e) })
  stage.addEventListener('keydown', (e) => {
    const d = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key]
    if (!d || e.target !== stage) return
    e.preventDefault()
    if (food.life <= 0) { food.x = 0.5; food.y = 0.5 }
    food.x = Math.min(0.98, Math.max(0.02, food.x + d[0] * 0.04))
    food.y = Math.min(0.98, Math.max(0.02, food.y + d[1] * 0.04))
    food.life = 8
    redraw()
  })
  stage.querySelectorAll('.offer').forEach((el, i) => {
    for (const ev of ['pointerenter', 'focus']) el.addEventListener(ev, () => { if (nodes[i]) { nodes[i].boost = 1; redraw() } })
  })

  let resizeTimer = 0, lastW = 0, gen = 0
  new ResizeObserver(() => {
    const w = stage.clientWidth
    if (!w || !stage.clientHeight) return   // hidden stage: a zero-size grid can't be built
    if (w === lastW) return   // phone address bars change the height; don't reseed for that
    clearTimeout(resizeTimer)
    if (lastW) resizeTimer = setTimeout(start, 250)
    else requestAnimationFrame(() => { resizeTimer = setTimeout(start) })   // first paint shows the words before any field work
    lastW = w
  }).observe(stage)
  new IntersectionObserver(([e]) => { visible = e.isIntersecting; wake() }).observe(stage)
  document.addEventListener('visibilitychange', wake)

  // Grow in slices so the page stays responsive while a still frame is prepared
  function grow(n, done) {
    const g = gen
    const slice = () => {
      if (g !== gen) return   // a newer start took over
      if (scents.length < nodes.length) { scents.push(smellOf(nodes[scents.length])); setTimeout(slice, 0); return }
      const t0 = performance.now()
      while (n > 0 && performance.now() - t0 < 8) { step(); n-- }   // short slices, even on a slow CPU
      if (n > 0) setTimeout(slice, 0); else done()
    }
    slice()
  }

  function start() {
    ready = false
    gen++
    setup()
    if (q.has('hold')) { const [x, y] = q.get('hold').split(',').map(Number); food.x = x; food.y = y; food.life = 1e6 }
    // Moving: open on the fog just starting to condense, so the first seconds are the network forming.
    // Still: grow the whole network first and show that one frame.
    grow(+q.get('grow') || (reduceMotion ? 420 : 30), () => {
      loop.ready = false   // start the feedback averages from here, not from the empty field
      render()
      ready = true
      stage.classList.add('on')
      stage.parentElement.classList.add('field-on')
      document.querySelector('#f-still').hidden = !reduceMotion
      playBtn.hidden = burstBtn.hidden = false
      setPlaying(!reduceMotion)
    })
  }
}

// Self-check (?check): the rules that keep the page usable, and the cost of one step here
if (stage && q.has('check')) addEventListener('load', () => setTimeout(() => {
  window.__nodes = nodes
  let inVoid = 0
  for (let i = 0; i < N; i++) if (mask[(ay[i] | 0) * W + (ax[i] | 0)]) inVoid++
  console.assert(inVoid === 0, 'agents inside a wall', inVoid)
  console.assert(nodes.length === 3 && nodes.every((n) => !mask[(n.y | 0) * W + (n.x | 0)]), 'a food source sits inside a wall')
  let t0 = performance.now(); for (let i = 0; i < 60; i++) step()
  const ms = (performance.now() - t0) / 60
  t0 = performance.now(); for (let i = 0; i < 60; i++) render()
  console.log(`check: ${ms.toFixed(1)} ms per step, ${((performance.now() - t0) / 60).toFixed(1)} ms per render; grid ${W}x${H}, ${N} agents, ${inVoid} in walls`)
}, 1500))

/* ---------------------------------------------------------------------------------------------
   sonic-bin excerpt: 20 seconds of the newest four from the Pi's radio, only when asked
   --------------------------------------------------------------------------------------------- */

const RADIO = 'https://radio.bnsh.io'
const EXCERPT = 20

const listen = document.querySelector('#sb-listen')
if (listen) {
  const status = document.querySelector('#sb-status')
  const bar = document.querySelector('#sb-bar')
  const label = listen.querySelector('.sb-label')
  let audio = null, timer = null, started = 0, run = 0   // run: each press gets a number, a stale one gives up

  const idle = (msg) => {
    run++
    if (audio) { audio.pause(); audio.src = ''; audio = null }
    clearInterval(timer)
    listen.setAttribute('aria-pressed', 'false')
    label.textContent = 'Hear 20 seconds'
    bar.style.transform = 'scaleX(0)'
    if (msg) status.textContent = msg
  }

  listen.addEventListener('click', async () => {
    if (listen.getAttribute('aria-pressed') === 'true') { idle('Stopped.'); return }   // also stops a press that is still loading
    const my = ++run
    listen.setAttribute('aria-pressed', 'true')
    label.textContent = 'Stop'
    status.textContent = 'Asking the Raspberry Pi for its newest four…'
    let four
    try {
      const r = await fetch(RADIO + '/radio.json', { cache: 'no-store' })
      const list = await r.json()
      four = list[0]
      if (!four) throw new Error('empty')
    } catch {
      if (my === run) idle('The radio is resting right now, so there is nothing to play. The radio page will say when it is back.')
      return
    }
    if (my !== run) return
    audio = new Audio(`${RADIO}/fours/${four.id}.mp3`)
    audio.preload = 'auto'
    audio.volume = 0.85
    audio.addEventListener('error', () => { if (my === run) idle('The sound stopped. Try the radio page instead.') })
    try {
      await audio.play()
    } catch {
      if (my === run) idle('Your browser would not start the sound. Try the radio page instead.')
      return
    }
    if (my !== run) return
    started = performance.now()
    status.textContent = `Playing the newest four, ${four.key}: drone, pad, texture and accents, all bred on the Pi.`
    timer = setInterval(() => {
      if (!audio) return
      const s = (performance.now() - started) / 1000
      bar.style.transform = `scaleX(${Math.min(1, s / EXCERPT)})`
      if (s > EXCERPT - 2) audio.volume = Math.max(0, 0.85 * (EXCERPT - s) / 2)
      if (s >= EXCERPT) idle('That was 20 seconds of a 90-second four. The radio plays them all, and your vote steers what survives.')
    }, 100)
    audio.addEventListener('ended', () => idle('Finished.'), { once: true })
  })
}
