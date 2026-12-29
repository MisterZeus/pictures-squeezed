# CLAUDE.md

Pictures, Squeezed is a scrollable, interactive page that explains JPEG. Read [PLAN.md](PLAN.md) for the sections,
decisions and milestones, and record new decisions there. [README.md](README.md) has the code map.

- No build step. Serve the folder (`python3 -m http.server`); ES modules don't load from `file://`.
- Style, controls and conventions follow MisterZeus/quite-ok-formats. Keep `abbr-tips.js`, `address.js`, `csp-report.js`, `controls.js` and `demo.js` in step with it.
- It's an homage to Unraveling the JPEG, not a rival. Keep the credit near the top, in the footer and in the README. Don't copy its words, code or pictures.
- Never read a picture back from a canvas: some browsers alter it. Photos are QOI files. Section 13 has to for the reader's own, so it checks, and says so.
- `qoi.js` and `png.js` are Quite OK Formats' own. Keep them in step.
- Every number comes from `js/jpeg.js`, which makes real files. If a demo simplifies something, the text must say so.
- Main text in plain English; real terms and links go in "The technical bit". British spelling, short sentences.
- Say "square", "pattern" and "amount" in the main text, not block, basis function and coefficient.
- Code is for people to read: names say what a thing is or does, long lists of arguments become named options, and lines stay under 160 characters. `code_is_readable` checks what a machine can.
- Don't split code up for no reason: fold functions used only once into where they're called.
- The page has a strict Content-Security-Policy: no inline styles or scripts in HTML.
- Anything that moves needs a way to stop it. The header stays still under `prefers-reduced-motion`.
- A new module needs a `modulepreload` line in `index.html`.
- Run `python3 tests/check.py` before pushing. Add a check with each new feature, and for each claim in the text that depends on numbers.
