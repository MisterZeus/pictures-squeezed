# Pictures, Squeezed

A scrollable, interactive web page that shows, in plain English, how a JPEG throws most of a photo away, and
why you rarely notice. Inspired by [Unraveling the JPEG](https://parametric.press/issue-01/unraveling-the-jpeg/)
by Omar Shehata, which takes a finished JPEG apart. This page starts with a picture, and squeezes it.
Sibling to [Quite OK Formats](https://github.com/MisterZeus/quite-ok-formats) and
[Sound, Squeezed](https://github.com/MisterZeus/sound-squeezed).

All 13 sections are built: how JPEG works, how it goes wrong, and comparisons, with the reader's own pictures. See [PLAN.md](PLAN.md).

No build step. ES modules need HTTP, so to run it locally:

```sh
python3 -m http.server
# then open http://localhost:8000
```

## Code layout

| File | Role |
|---|---|
| `js/main.js` | What each section starts with, and its layout |
| `js/jpeg.js` | JPEG: the encoder, a decoder for its files, and the way back to a picture. No DOM, no dependencies |
| `js/sections.js` | Sections 1 to 5 |
| `js/more-sections.js` | Sections 6 to 10: packing, costs, writing, saving again, and damage |
| `js/last-sections.js`, `js/own-worker.js` | Sections 11 to 13: against PNG and QOI, sound, and the reader's own picture |
| `js/sound.js` | A tune, squeezed in pieces and with overlap |
| `js/picture-demo.js` | Shared by all sections: loading, layout, taps |
| `js/pictures.js` | The pictures: drawn in code, or opened from `photos/` |
| `js/qoi.js`, `js/png.js` | QOI and PNG, from Quite OK Formats |
| `js/charts.js` | Drawing helpers |
| `js/hero.js` | The landscape in the header |
| `js/demo.js`, `js/controls.js`, `js/address.js`, `js/abbr-tips.js`, `js/csp-report.js` | Shared with the sibling projects |

## Checks

`tests/check.py` tests the encoder and every section in Chrome, at four widths. Pillow must open our files and get
nearly the same pixels as the page shows. If FFmpeg is installed, it must open them too.

```sh
pip install playwright pillow   # once; it uses the Chrome you already have
python3 tests/check.py          # all of them
python3 tests/check.py jump     # only checks with "jump" in their name
```

It only tries Chrome. Test on a real phone too.

## Licence

[Mozilla Public License 2.0](LICENSE). The cat is Tatty, and the photo of her is this project's own.
