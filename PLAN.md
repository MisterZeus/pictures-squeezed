# Pictures, Squeezed: Project Plan

> Status: live, and listed on greeky.org. All 13 sections built, 2026-12-29.

## 1. Decisions

| Question | Decision |
|---|---|
| Name | Pictures, Squeezed |
| Credit | An homage to [Unraveling the JPEG](https://parametric.press/issue-01/unraveling-the-jpeg/) by Omar Shehata, named and linked near the top, in the footer and in section 10 |
| Encoder | Our own, in JavaScript, from the standard. Baseline, colour at half size, example tables, libjpeg's quality scale |
| Pictures | One photo, one with writing, one drawn in code. The photo is of Tatty the cat. Her sofa's weave is hard to squeeze, which sections 4 and 5 use |
| Accent colour | Raspberry. The plan said green, but Sound, Nibbled is already a green |
| Section 4 | The whole picture builds along with the chosen square, as one square alone meant little |
| Licence | Mozilla Public License 2.0 |

## 2. Page structure

### Part 1: how it squeezes

1. **Spot the damage.** Quality, a close-up and the real size.
2. **Colour is cheap.** Blur the colour, then the brightness.
3. **Little squares.** Look inside any 8 by 8 square.
4. **Sixty-four patterns.** Build a square, and the picture, one pattern at a time.
5. **The rounding.** Where most of the loss happens, and what was lost.
6. **Packing it up.** Zigzag, runs of zeros, short codes.
7. **Where the bytes went.** A map of what each square costs, and the size after each step.

### Part 2: why does this picture look terrible?

8. **Fuzzy writing.** Ripples, smeared colour, and a perfect file that's smaller.
9. **Save it again and again.** In the same place it settles after about ten. Moved each time, it never does.
10. **Damaged files.** With a second link to Unraveling the JPEG, where you can edit the numbers by hand, and one to its author's [JPEG Sandbox](https://omarshehata.github.io/jpeg-sandbox/).

### Part 3: beyond this page's photos

11. **JPEG against PNG and QOI.** Great for the photo, pointless for the drawings.
12. **Squares you can hear.** A tune cut into pieces, as JPEG does, buzzes at the joins. Overlapping them, as Opus does, fixes it.
13. **Try your own picture.**

## 3. Technical notes

- **Checked against libjpeg** (through Pillow), 2026-12-29: files are within 2% of its size for the photo, and its pixels are
  within 6 of ours, and 0.6 on average. FFmpeg opens them all without complaint.
- **Saving again** (section 9), at quality 75, average change out of 255: in the same place, 6.0 after one save and 6.1 after ten
  or a hundred. Moved by 1 to 15 pixels each time, 11 after five, 14 after ten and 54 after a hundred. libjpeg does the same, to within 2%.
- **Damage** (section 10) is one flipped bit, never in the headers. Codes that mean nothing count as zeros, as in libjpeg.
  With restart markers after each row of 16 pixels, damage stays under 6% of the picture, for about 0.1% more bytes.
- **The sound** (section 12) is worked out in code at 16 kHz, in pieces of 256 samples. In pieces it's a DCT, and overlapping it's
  an MDCT with a sine window, rounded to the same steps. At *Medium* the average step at a join falls from 7.4% to under 1%.
- **The reader's pictures** are limited to 3 million pixels, and squeezed on up to four other threads. Each does a strip,
  with restart markers after each row, so the strips join without being packed again. Nothing is kept or sent.
- **No WebAssembly.** It was considered for section 13, 2026-12-29, but would need a looser security policy and a second encoder to keep in
  step. Skipping zeros, reusing memory and sharing the work out are enough instead. On two cores, a move of the slider went from about 340 to 200 ms for 1,500 by 2,000 pixels; more cores do better.
- **`squeeze` can report each piece that it packs** (`onPiece`), which sections 6, 7 and 10 use.
- **Sections 3 to 7 share one chosen square**, and its picture.

- **Review, 2026-12-29.** In Chrome at a quarter of a desktop's speed, 390 px wide, with 1.6 Mb/s and 150 ms delay: first text at 0.6 s, and
  nothing runs when idle. The longest wait is about 0.6 s at that speed, once, while section 11 makes its PNG files. Names were
  gone through for readability, with the same bytes out for 48 files. Fixed: section 10's damage could begin a little before the marked square.
- **The link-preview image** is made by `tools/og-image.html`.

## 4. Pictures

| File | What | By |
|---|---|---|
| `tatty.qoi` | Tatty the cat (short for Tatiana). Cropped to 4 by 3 and shrunk from 1536 pixels wide to 480 (Lanczos), which hides the damage from the phone's own JPEG | Her owner |
| `list.qoi` | A made-up shopping list, in DejaVu Sans | This project |

## 5. Milestones

| # | Milestone | State |
|---|---|---|
| 1 | The encoder, and sections 1 to 5 | Published. Quality sliders are smooth in Firefox on a phone |
| 2 | Sections 6 to 10 | Published |
| 3 | Sections 11 to 13 | Published. The buzz in section 12 and the slider in section 13 tried in Firefox on a phone |
| 4 | Full review, link-preview image, `llms.txt`, and an entry on greeky.org | Done |
