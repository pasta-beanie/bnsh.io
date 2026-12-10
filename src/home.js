import './style.css'

// Homepage: the Lorenz experiment in the hero, the sonic-bin excerpt and the experiments filter.

const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches

/* ---------------------------------------------------------------------------------------------
   The experiment: two copies of the Lorenz system. Until the visitor nudges one, they share a
   single starting point and draw one line. A nudge moves the second (amber) copy a thousandth
   along x; chaos does the rest.
   --------------------------------------------------------------------------------------------- */

const SIGMA = 10
const RHO = 28
const BETA = 8 / 3
const DT = 0.005
const SPEED = 1.5              // Lorenz time units per real second, whatever the frame rate
const MAX_STEPS = 160          // per frame, so a stalled tab doesn't jump ahead
const TRAIL = 1600
const BUCKETS = 18
const TILT = 0.38
const SPIN = 0.00004           // radians per ms
const NUDGE = 0.001
const PARTED = 1               // a gap this big reads as "parted" on screen
const WHITE = '236, 236, 236'
const AMBER = '255, 176, 84'

const lab = document.querySelector('#lab')
if (lab) runLab(lab)

function runLab(lab) {
  const canvas = lab.querySelector('canvas')
  const ctx = canvas.getContext('2d')
  const invite = lab.querySelector('#lab-invite')
  const readout = lab.querySelector('#lab-readout')
  const nudgeBtn = lab.querySelector('#lab-nudge')
  const resetBtn = lab.querySelector('#lab-reset')

  const step = (s) => {
    const dx = SIGMA * (s.y - s.x)
    const dy = s.x * (RHO - s.z) - s.y
    const dz = s.x * s.y - BETA * s.z
    s.x += dx * DT
    s.y += dy * DT
    s.z += dz * DT
  }
  const gapOf = (a, b) => Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z)

  const makeTrail = (size) => ({ pts: new Float32Array(size * 3), size, head: 0, count: 0 })
  const push = (tr, s) => {
    const i = tr.head * 3
    tr.pts[i] = s.x; tr.pts[i + 1] = s.y; tr.pts[i + 2] = s.z
    tr.head = (tr.head + 1) % tr.size
    tr.count = Math.min(tr.count + 1, tr.size)
  }

  // A point already on the attractor, so the first thing anyone sees is the butterfly
  const home = { x: 0.1, y: 0, z: 0 }
  for (let i = 0; i < 1500; i++) step(home)

  let a, b, ta, tb, nudged, t, partedAt, partPos, origin, announced
  function begin(withNudge) {
    a = { ...(a || home) }
    b = { ...a }
    if (withNudge) b.x += NUDGE
    nudged = withNudge
    t = 0
    partedAt = null
    partPos = null
    announced = false
    origin = { ...a }
    ta = makeTrail(reduceMotion ? 6000 : TRAIL)
    tb = makeTrail(reduceMotion ? 6000 : TRAIL)
    push(ta, a); push(tb, b)
  }

  function advance(n) {
    for (let i = 0; i < n; i++) {
      step(a); step(b); t += DT
      push(ta, a); push(tb, b)
      if (nudged && partedAt === null && gapOf(a, b) > PARTED) { partedAt = t; partPos = { ...a } }
    }
  }

  // Sizing and projection
  let w, h, scale, cx, cy
  function resize() {
    const dpr = Math.min(window.devicePixelRatio || 1, 2)
    const r = canvas.getBoundingClientRect()
    w = r.width; h = r.height
    canvas.width = Math.round(w * dpr)
    canvas.height = Math.round(h * dpr)
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
    scale = Math.min(h / 54, w / 54)
    cx = w / 2
    cy = h / 2
  }

  function draw(angle) {
    ctx.clearRect(0, 0, w, h)
    const cosA = Math.cos(angle), sinA = Math.sin(angle)
    const cosT = Math.cos(TILT), sinT = Math.sin(TILT)
    const project = (x, y, z) => {
      const rx = x * cosA - y * sinA
      const ry = x * sinA + y * cosA
      return [cx + rx * scale, cy - ((z - 25) * cosT - ry * sinT) * scale]
    }
    ctx.lineCap = 'round'
    ctx.lineJoin = 'round'

    const line = (tr, color, width) => {
      const start = (tr.head - tr.count + tr.size) % tr.size
      const per = Math.ceil(tr.count / BUCKETS)
      ctx.lineWidth = width
      for (let k0 = 0; k0 < tr.count - 1; k0 += per) {
        const k1 = Math.min(tr.count - 1, k0 + per)
        ctx.beginPath()
        for (let k = k0; k <= k1; k++) {
          const i = ((start + k) % tr.size) * 3
          const [px, py] = project(tr.pts[i], tr.pts[i + 1], tr.pts[i + 2])
          if (k === k0) ctx.moveTo(px, py); else ctx.lineTo(px, py)
        }
        const f = reduceMotion ? 0.35 + 0.65 * (k1 / tr.count) : (k1 / tr.count) ** 2
        ctx.strokeStyle = `rgba(${color}, ${(0.85 * f).toFixed(3)})`
        ctx.stroke()
      }
      const i = ((tr.head - 1 + tr.size) % tr.size) * 3
      const [hx, hy] = project(tr.pts[i], tr.pts[i + 1], tr.pts[i + 2])
      ctx.fillStyle = `rgb(${color})`
      ctx.beginPath(); ctx.arc(hx, hy, 3.2, 0, Math.PI * 2); ctx.fill()
      const glow = ctx.createRadialGradient(hx, hy, 0, hx, hy, 14)
      glow.addColorStop(0, `rgba(${color}, 0.45)`)
      glow.addColorStop(1, `rgba(${color}, 0)`)
      ctx.fillStyle = glow
      ctx.beginPath(); ctx.arc(hx, hy, 14, 0, Math.PI * 2); ctx.fill()
    }

    line(ta, WHITE, 1.1)
    if (nudged) {
      line(tb, AMBER, 1.1)
      // Where they started: one ring, because they started in the same place
      const [ox, oy] = project(origin.x, origin.y, origin.z)
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.55)'
      ctx.lineWidth = 1
      ctx.beginPath(); ctx.arc(ox, oy, 7, 0, Math.PI * 2); ctx.stroke()
      // In the still, name where they part
      if (reduceMotion && partPos) {
        const [px, py] = project(partPos.x, partPos.y, partPos.z)
        ctx.strokeStyle = `rgb(${AMBER})`
        ctx.lineWidth = 1.5
        ctx.beginPath(); ctx.arc(px, py, 9, 0, Math.PI * 2); ctx.stroke()
        ctx.fillStyle = '#f0f0f0'
        ctx.font = '12px Inter, Helvetica, Arial, sans-serif'
        ctx.fillText('they part here', px + 14, py + 4)
        ctx.fillStyle = '#9a9a9a'
        ctx.fillText('start', ox + 11, oy + 4)
      }
    }
  }

  const fmt = (g) => (g < 0.01 ? g.toFixed(4) : g < 1 ? g.toFixed(2) : g.toFixed(1))

  function updateReadout() {
    if (!nudged) {
      readout.textContent = 'One line, because both copies sit on the same point.'
      return
    }
    const g = gapOf(a, b)
    if (partedAt === null) {
      readout.textContent = `Gap ${fmt(g)} · time ${t.toFixed(1)}`
    } else {
      readout.textContent = `Gap ${fmt(g)} · they parted at time ${partedAt.toFixed(1)}. A thousandth grew into the whole width of the attractor.`
    }
  }

  // Screen readers get one sentence when they part, not a stream of numbers
  const live = lab.querySelector('#lab-live')
  function announce() {
    if (nudged && partedAt !== null && !announced) {
      announced = true
      live.textContent = `The two copies parted at time ${partedAt.toFixed(1)}.`
    }
  }

  function nudge() {
    begin(true)
    resetBtn.disabled = false
    live.textContent = 'Nudged. The amber copy now starts a thousandth to the side.'
    updateReadout()
    if (reduceMotion) renderStill()
    else wake()
  }

  function reset() {
    begin(false)
    resetBtn.disabled = true
    live.textContent = 'Reset. Both copies share one starting point again.'
    updateReadout()
    if (reduceMotion) renderStill()
    else wake()
  }

  // Reduced motion: the whole run, drawn at once, with the parting point named
  function renderStill() {
    if (nudged) advance(Math.round(16 / DT))
    else advance(1800)
    draw(0.6)
    updateReadout()
    if (nudged && partedAt !== null) {
      readout.textContent = `Drawn all at once, with motion off: the copies run together until time ${partedAt.toFixed(1)}, then part. A thousandth grew into the whole width of the attractor.`
    }
    announce()
  }

  // Motion: run while the hero is on screen and the tab is visible
  let running = false, visible = true, lastFrame = 0, prev = 0, carry = 0
  function frame(now) {
    if (!visible || document.hidden) { running = false; prev = 0; return }
    const elapsed = prev ? Math.min(now - prev, 250) : 16
    prev = now
    carry += (elapsed / 1000) * SPEED / DT
    const n = Math.min(MAX_STEPS, Math.floor(carry))
    carry = Math.min(carry - n, MAX_STEPS)
    advance(n)
    draw(now * SPIN)
    if (now - lastFrame > 120) { updateReadout(); announce(); lastFrame = now }
    requestAnimationFrame(frame)
  }
  function wake() {
    if (running || reduceMotion || !visible || document.hidden) return
    running = true
    requestAnimationFrame(frame)
  }

  nudgeBtn.addEventListener('click', nudge)
  resetBtn.addEventListener('click', reset)
  // Tapping or clicking the drawing is a nudge too (the buttons stay the accessible route)
  canvas.addEventListener('click', nudge)

  if (reduceMotion) {
    invite.textContent = 'Two copies of the Lorenz system, started on the same point. Motion is off, so each nudge draws the whole run at once and marks where the copies part.'
  }

  new ResizeObserver(() => {
    resize()
    if (reduceMotion) { draw(0.6) } else if (!running) draw(performance.now() * SPIN)
  }).observe(canvas)
  new IntersectionObserver(([e]) => { visible = e.isIntersecting; wake() }).observe(canvas)
  document.addEventListener('visibilitychange', wake)

  begin(false)
  resize()
  resetBtn.disabled = true
  if (reduceMotion) renderStill()
  else { advance(400); draw(performance.now() * SPIN); updateReadout(); wake() }
}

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
  let audio = null, timer = null, started = 0

  const idle = (msg) => {
    if (audio) { audio.pause(); audio.src = ''; audio = null }
    clearInterval(timer)
    listen.setAttribute('aria-pressed', 'false')
    label.textContent = 'Hear 20 seconds'
    bar.style.transform = 'scaleX(0)'
    if (msg) status.textContent = msg
  }

  listen.addEventListener('click', async () => {
    if (audio) { idle('Stopped.'); return }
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
      idle('The radio is resting right now, so there is nothing to play. The radio page will say when it is back.')
      return
    }
    if (listen.getAttribute('aria-pressed') !== 'true') return
    audio = new Audio(`${RADIO}/fours/${four.id}.mp3`)
    audio.preload = 'auto'
    audio.volume = 0.85
    try {
      await audio.play()
    } catch {
      idle('Your browser would not start the sound. Try the radio page instead.')
      return
    }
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

/* ---------------------------------------------------------------------------------------------
   Experiments filter: show the pieces that lean toward one pole
   --------------------------------------------------------------------------------------------- */

const filter = document.querySelector('.filter')
if (filter) {
  const tiles = [...document.querySelectorAll('.tile')]
  filter.addEventListener('click', (e) => {
    const button = e.target.closest('button[data-filter]')
    if (!button) return
    const pole = button.dataset.filter
    for (const btn of filter.querySelectorAll('button')) btn.setAttribute('aria-pressed', String(btn === button))
    for (const tile of tiles) tile.hidden = pole !== 'all' && !tile.dataset.poles.split(' ').includes(pole)
    tiles[0].parentElement.classList.toggle('filtered', pole !== 'all')
  })
}
