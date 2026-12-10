# Design session, 10 December 2026

A 90-minute autonomous pass on bnsh.io, aimed at a competitive portfolio built around the tension between art, science and technology. (The brief first included spirituality; Ben dropped it a few minutes in, and change 2 removes it again.) Each change is its own commit, so any one can be undone on its own.

## How to undo a change

Find the commit by its subject, then revert it:

```bash
git log --oneline --grep "design pass"
git revert <hash>
git push
```

Reverting a later change before an earlier one avoids conflicts when two changes touch the same file.

## Changes

1. **Hero reframed around the four poles.** The homepage headline "Orchestrating science, art and computation" became four lines: "Science measures. Art feels. Technology makes. Spirit asks why." A new paragraph says the work lives in the tension between them. The four lines fade up in turn (skipped for reduced motion). Page description and share text updated to match. Files: `index.html`, `src/style.css`.
2. **Hero cut to three poles.** "Spirit asks why" removed; the headline is now "Science measures. Art feels. Technology makes." The paragraph says each piece has to answer to all three at once. Page description and share text updated. Files: `index.html`, `src/style.css`.
3. **Experiments list became a visual index.** The six experiments are now thumbnail tiles in a three-column grid (two on tablets, one on phones). Each tile has a number, its title, one line, and a small triangle whose corners are science (top), art (left) and technology (right), with a dot placed where the piece sits between them, plus the names of the poles it leans toward. Filter buttons above the grid (All, Science, Art, Technology) show the pieces that lean toward one pole. Thumbnails are 720px JPEG copies of the share images, about 25 to 65 KB each, lazy-loaded. Weights per piece are set in the generator and written into the HTML. Files: `index.html`, `src/style.css`, `src/main.js`, new `public/thumbs/`.
4. **Background attractor steps back as you scroll.** The drifting Lorenz attractor behind the homepage, About and 404 pages now fades to about a fifth of its strength once you scroll past the hero, so it no longer competes with the tiles and cards. It also stops drawing while the tab is hidden and resumes when you come back. The last em dashes on the homepage and 404 page became colons. Files: `src/main.js`, `index.html`, `404.html`.
5. **Selected work became numbered editorial rows.** The five boxed cards (which left @bnsh_av alone on its last row) are now full-width rows split by hairlines: number, title, tag and the same science, art and technology triangle on the left; description, stack and links on the right. On phones the two halves stack. Neural Physarum is tagged with all three poles. The old card styles were removed. Files: `index.html`, `src/style.css`.
6. **About page states the practice.** The opening line now says the work sits "where science, art and technology pull against each other" (was "where art, science and sound meet"). A new Practice section, before Current work, explains the three demands a piece has to meet and points to the triangle on the homepage. No new biographical facts were added. Page description and share text updated. File: `about/index.html`.
7. **Celestial Clock opens on the clock.** Before, a first visit asked for device location and, if that failed or was refused, opened a form that hid the dial. Now the clock starts at once on a default place: a city in the visitor's time zone when it knows one (18 common zones), otherwise London. It still asks for device location quietly and switches to it if allowed. The place line reads, for example, "Europe/London · London, until you set yours". The default is never saved, and "Change location" works as before. Clock checks still pass. Files: `clock/js/location.js`, `clock/js/main.js`.
8. **Keyboard, screen-reader and search basics.** Homepage, About and 404 get a "Skip to content" link (it appears on the first Tab press) and a visible white focus ring on every link. The Lorenz, Sacred Geometry and sonic-bin pages now mark their text panel as the page's `main` region (was `aside`), so screen readers can jump to it; the look is unchanged. The homepage and About page carry schema.org "Person" data (name, role, London, City University, LinkedIn, GitHub, Instagram, YouTube; no email) so search engines tie the profiles together. Files: `index.html`, `about/index.html`, `404.html`, `src/style.css`, `lorenz/index.html`, `sacred-geometry/index.html`, `sonic-bin/index.html`.
9. **New share image for the homepage and About page.** `public/og/home.png`, the 1200×630 picture shown when bnsh.io is posted on LinkedIn, Slack or iMessage, still showed the old headline and list. It now shows the byline, the three-line "Science measures. Art feels. Technology makes." headline and the attractor. Rendered with headless Chrome from a temporary hero-only page that was then deleted. Social sites cache previews, so old posts may keep the old image for a while. File: `public/og/home.png`.
10. **Homepage closes with a contact section.** A "Work together" section before the footer says what roles Ben is open to (the wording from the About page), shows the email address as a large link, and links LinkedIn, GitHub, Instagram and YouTube. The Contact link in the homepage's top bar now scrolls to this section instead of opening a mail app straight away. Files: `index.html`, `src/style.css`.
