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
