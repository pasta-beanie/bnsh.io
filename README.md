# bnsh.io

Source for [bnsh.io](https://bnsh.io): a small site of interactive experiments at the edges of science, art and computation. It's a static multi-page site built with [Vite](https://vite.dev). There's no framework, and each experiment is plain HTML, CSS and JavaScript.

## Projects

| Path | Project |
| --- | --- |
| `/` | Homepage, with a drifting Lorenz attractor in the background |
| `/about/` | About: bio, current work and links |
| `/clock/` | Celestial Clock: sun, moon, seasons and planetary cycles on one live dial |
| `/generational-divide/` | The Generational Divide: a data atlas of global youth opportunity |
| `/lorenz/` | The Lorenz Attractor: adjust the initial conditions and watch the trajectories diverge |
| `/chaotic-characters/` | Chaotic Characters: asemic glyphs drawn by logistic maps |
| `/sacred-geometry/` | Flower, Star & Cube: sacred geometry drifting on Perlin noise |
| `/sonic-bin/` | sonic-bin radio: fours of evolving sound organisms rendered on a Raspberry Pi; listeners vote, kick and write notes, counted by the Pi's breeder (the Pi side is in the sonic-bin repo, `docs/radio.md`) |

`404.html` is the not-found page. `src/` holds the homepage script and styles, plus `pager.css` for the links between experiments. `public/` holds the favicon, the touch icon and the social preview images (`public/og/`).

## Develop

```bash
npm install
npm run dev        # http://localhost:5173
npm run build      # outputs to dist/
npm run preview    # serve the built site
```

## Tests

The Clock and the Generational Divide have Node checks:

```bash
for t in clock/tests/*.mjs; do node "$t"; done
node --test generational-divide/model.test.js
```

## Adding an experiment

1. Create a folder with an `index.html` and add it to `build.rollupOptions.input` in `vite.config.js`.
2. Copy the `<head>` tags from an existing page: favicon, `og:*` tags and the `/src/pager.css` link. Point `og:image` at a 1200×630 PNG in `public/og/`.
3. Add it to the homepage list, to `404.html` and to the previous/next links on its neighbours.
