# bnsh.io

Source for [bnsh.io](https://bnsh.io): a small site of interactive experiments at the edges of science, art and computation. It's a static multi-page site built with [Vite](https://vite.dev). There's no framework, and each experiment is plain HTML, CSS and JavaScript.

## Projects

| Path | Project |
| --- | --- |
| `/` | Homepage: a hero experiment (two copies of the Lorenz system; nudge one and watch them part), lead work (Neural Physarum and sonic-bin, with a 20-second radio excerpt on request), the experiments index with a pole filter, more selected work, "The map" (every piece on one science, art and technology triangle), "Code on GitHub" (public repos, newest first, job-alert-pipeline left off on purpose; update it by hand when a repo goes public) and a Work together section |
| `/neural-physarum/` | Neural Physarum: a browser sketch of the swarm (synthetic signal only), then what drives it, the feedback loop, what was built, and methods, data credit and code |
| `/about/` | About: bio, current work and links |
| `/clock/` | Celestial Clock: sun, moon, seasons and planetary cycles on one live dial |
| `/lorenz/` | The Lorenz Attractor: adjust the initial conditions and watch the trajectories diverge |
| `/chaotic-characters/` | Chaotic Characters: asemic glyphs drawn by logistic maps |
| `/sacred-geometry/` | Flower, Star & Cube: sacred geometry drifting on Perlin noise |
| `/sonic-bin/` | sonic-bin radio: fours of evolving sound organisms rendered on a Raspberry Pi; listeners vote, kick and write notes, counted by the Pi's breeder (the Pi side is in the sonic-bin repo, `docs/radio.md`) |

`404.html` is the not-found page. `src/` holds the homepage script (`home.js`: hero experiment, sonic-bin excerpt, filter), the background attractor used by About and 404 (`main.js`), the styles, plus `pager.css` for the links between experiments and `casestudy.css` for each experiment's "About this project" panel. `public/` holds the favicon, the touch icon, the social preview images (`public/og/`) and 720px JPEG thumbnails of them for the homepage index (`public/thumbs/`).

## The triangle

Every piece is placed on a triangle with science at the top, art at the bottom left and technology at the bottom right, by three weights that sum to one. The weights show up as dot positions in four places, all written by hand into the HTML: the small triangle on each homepage tile, on each Selected work row, in each experiment's "Where it sits" row, and in the large "The map" figure. In the 100 × 88 small-triangle box the corners are (50, 7), (7, 81) and (93, 81); in the 600 × 530 map they are six times that. A dot is the weighted sum of the corners. A tile's `data-poles` lists the poles with a weight of 0.3 or more, which is what the filter uses.

A running log of the December 2026 design pass, with how to undo each change, is in `docs/changelog-2026-12-10.md`.

## Develop

```bash
npm install
npm run dev        # http://localhost:5173
npm run build      # outputs to dist/
npm run preview    # serve the built site
```

## Tests

The Clock has Node checks:

```bash
for t in clock/tests/*.mjs; do node "$t"; done
```

## Adding an experiment

1. Create a folder with an `index.html` and add it to `build.rollupOptions.input` in `vite.config.js`.
2. Copy the `<head>` tags from an existing page: favicon, `og:*` tags and the `/src/pager.css` link. Point `og:image` at a 1200×630 PNG in `public/og/`.
3. Make a thumbnail: `sips -s format jpeg -s formatOptions 70 --resampleWidth 720 public/og/<name>.png --out public/thumbs/<name>.jpg`.
4. Add a tile to the homepage index, a dot to "The map" and a "Where it sits" row to its About panel (see The triangle above), then add it to `404.html` and to the previous/next links on its neighbours.
