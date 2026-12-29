// Sections 1 to 5: what quality does, colour, squares, patterns and rounding.

import { bitmap, drawNumbers, drawOutline, drawSideBySide, greyImage, numberText, prepare } from "./charts.js";
import { number } from "./demo.js";
import { addPatterns, amountsOf, fromPlanes, rebuild, shrink, squeeze, stretch, toPlanes, WAVE, ZIGZAG } from "./jpeg.js";
import { PictureDemo, fileSize } from "./picture-demo.js";
import { PICTURES } from "./pictures.js";

export const percentText = v => (v > 0.995 && v < 1 ? "over 99%" : `${Math.round(v * 100)}%`);

/** Save a JPEG as a file. */
export function downloadJpeg(file, name) {
  const link = document.createElement("a");
  link.href = URL.createObjectURL(new Blob([file], { type: "image/jpeg" }));
  link.download = name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 10000);
}

export const CLOSE_UP = 48;  // the marked part is this many pixels across

/** 1. Spot the damage. */
export class DamageSection extends PictureDemo {
  setUp() {
    this.onPoint("picture");
    this.button(this.$(".readout .actions"), "Download .jpg", () => {
      if (!this.file) return;
      downloadJpeg(this.file, `${PICTURES[this.state.picture].label.toLowerCase().replaceAll(" ", "-")}-quality-${this.state.quality}.jpg`);
    });
  }

  choosePlace(x, y) { Object.assign(this.state, { x, y }); this.schedule(); }

  /** Draw the picture as it is now, with a small part marked, and that part much larger, before and after. */
  drawCloseUp(original, now) {
    const { width: w, height: h } = original, [ctx, wide, high] = prepare(this.chart("picture"));
    const from = (share, all) => Math.round(Math.max(0, Math.min(all - CLOSE_UP, share * all - CLOSE_UP / 2)));
    const x = from(this.state.x, w), y = from(this.state.y, h);
    this.closeUp = { x, y };
    ctx.drawImage(now, 0, 0, wide, high);
    drawOutline(ctx, x / w * wide, y / h * high, CLOSE_UP / w * wide, CLOSE_UP / h * high);
    drawSideBySide(this.chart("close"), [original, now].map(image => [image, x, y, CLOSE_UP, CLOSE_UP]));
  }

  show(prepared) {
    const { picture: { w, h }, image, analysis } = prepared, { quality } = this.state, key = `${prepared.name} ${quality}`;
    if (this.key !== key) {
      const squeezed = squeeze(analysis, quality);
      this.after = rebuild(analysis, squeezed);
      this.jpeg = bitmap(this.after);
      this.file = squeezed.file;
      this.key = key;
    }
    this.drawCloseUp(image, this.jpeg);
    this.out("raw", fileSize(w * h * 3));
    this.out("jpeg", fileSize(this.file.length));
    this.out("ratio", `${(w * h * 3 / this.file.length).toFixed(1)} times`);
  }
}

/** 2. Colour is cheap. */
export class ColourSection extends PictureDemo {
  show({ name, picture }) {
    const { w, h } = picture, { by, what } = this.state, key = [name, by, what].join();
    if (this.key !== key) {
      const [light, blue, red] = toPlanes(picture).map((plane, k) => {
        const blurred = by > 1 && what === (k ? "colour" : "light");
        return blurred ? stretch(shrink(plane, w, h, by), Math.ceil(w / by), by, w, h) : plane;
      });
      const flat = new Float32Array(w * h).fill(128);
      this.images = [[light, blue, red], [light, flat, flat], [flat, blue, flat], [flat, flat, red]].map(planes => bitmap(fromPlanes(w, h, planes)));
      this.key = key;
    }
    const [ctx, cw, ch] = prepare(this.chart("picture"));
    ctx.drawImage(this.images[0], 0, 0, cw, ch);
    drawSideBySide(this.chart("planes"), this.images.slice(1).map(image => [image]));
    const numbersLeft = what === "colour" ? 1 + 2 / by ** 2 : 1 / by ** 2 + 2;
    this.out("light", by > 1 && what === "light" ? `1 per ${by * by} pixels` : "1 per pixel");
    this.out("colour", by > 1 && what === "colour" ? `2 per ${by * by} pixels` : "2 per pixel");
    this.out("kept", percentText(numbersLeft / 3));
  }
}

const squareDemos = [];
/** What sections 3 to 7 share: one chosen square, which stays the same from section to section. */
export class SquareDemo extends PictureDemo {
  setUp() { squareDemos.push(this); this.onPoint("picture"); }

  choosePlace(x, y) {
    const { w, h } = this.prepared?.picture ?? { w: 480, h: 360 };
    Object.assign(this.state, { col: Math.floor(x * w / 8), row: Math.floor(y * h / 8) });
    this.changed("col");
  }

  changed(key) {
    if (!key || ["picture", "col", "row"].includes(key)) {
      const { picture, col, row } = this.state;
      for (const other of squareDemos) {
        if (other === this) continue;
        other.stop?.();
        Object.assign(other.state, { picture, col, row });
        other.sync();
        other.schedule();
      }
    }
    super.changed(key);
  }

  /** Draw the picture with the square marked, and find its brightness and amounts. */
  drawSquare({ picture, image }, shown = image) {
    const { col, row } = this.state, { w, h } = picture, [ctx, wide, high] = prepare(this.chart("picture"));
    ctx.drawImage(shown, 0, 0, wide, high);
    drawOutline(ctx, col * 8 / w * wide, row * 8 / h * high, 8 / w * wide, 8 / h * high);
    const data = new Uint8ClampedArray(8 * 8 * 4);
    for (let y = 0; y < 8; y++) {
      const from = ((row * 8 + y) * w + col * 8) * 4;
      data.set(picture.data.subarray(from, from + 32), y * 32);
    }
    const light = toPlanes({ w: 8, h: 8, data })[0];
    return { light, amounts: amountsOf(light, 8, 0) };
  }
}

/** 3. Little squares. */
export class SquaresSection extends SquareDemo {
  show(prepared, theme) {
    const { light } = this.drawSquare(prepared), { w, h } = prepared.picture;
    drawNumbers(this.chart("square"), light.map(Math.round), theme.font, v => [`rgb(${v}, ${v}, ${v})`, v < 118 ? "#fff" : "#000"]);
    const low = Math.round(Math.min(...light)), high = Math.round(Math.max(...light));
    this.out("which", `${number(this.state.row * w / 8 + this.state.col + 1)} of ${number(w * h / 64)}`);
    this.out("range", `${low} to ${high}`);
    this.out("kind", high - low < 16 ? "Smooth" : high - low < 60 ? "A little detail" : "Busy");
  }
}

const ONES = new Uint8Array(64).fill(1);
/** 4. Sixty-four patterns. */
export class PatternsSection extends SquareDemo {
  setUp() {
    super.setUp();
    this.onPoint("patterns", (x, y) => {
      this.state.count = ZIGZAG.indexOf(Math.floor(y * 8) * 8 + Math.floor(x * 8)) + 1;
      this.changed("count");
    });
    const row = document.createElement("div");
    row.className = "canvas-actions";
    this.$(".controls").after(row);
    const step = by => () => { this.state.count += by; this.sync(); this.changed("count"); };
    this.less = this.button(row, "Less", step(-1));
    this.play = this.button(row, "Build it", () => {
      if (this.timer) return this.stop();
      this.state.count = 0;
      this.play.textContent = "Stop";
      this.timer = setInterval(() => {
        this.state.count++;
        this.sync();
        this.schedule();
        if (this.state.count === 64) this.stop();
      }, 220);
      this.sync();
      this.schedule();
    });
    this.play.className = "main";
    this.more = this.button(row, "More", step(1));
  }

  stop() {
    clearInterval(this.timer);
    this.timer = null;
    this.play.textContent = "Build it";
  }

  changed(key) { this.stop(); super.changed(key); }

  show(prepared, theme) {
    const { count, look } = this.state, newest = ZIGZAG[count - 1], key = `${prepared.name} ${count}`, { analysis } = prepared;
    if (this.key !== key) {
      const exact = { rounded: analysis.planes.map(p => p.amounts), divide: [ONES, ONES] };  // not divided or rounded yet
      this.built = bitmap(rebuild(analysis, exact, count));
      this.key = key;
    }
    const { light, amounts } = this.drawSquare(prepared, this.built);
    const onlyNewest = new Float32Array(64), amountsSoFar = new Float32Array(64);
    ZIGZAG.slice(0, count).forEach(i => (amountsSoFar[i] = amounts[i]));
    if (count) onlyNewest[newest] = amounts[newest];
    const soFar = addPatterns(amountsSoFar);
    drawSideBySide(this.chart("build"), [[greyImage(light)], [greyImage(addPatterns(onlyNewest))], [greyImage(soFar)]]);

    const [ctx, w] = prepare(this.chart("patterns")), cell = w / 8;
    ctx.imageSmoothingEnabled = false;
    ZIGZAG.forEach((pattern, place) => {
      const col = pattern & 7, row = pattern >> 3, amount = amounts[pattern];
      // The plain patterns have full contrast. The real amounts are drawn stronger than they are, small ones most of all.
      const plain = pattern ? 105 : 40, real = Math.sign(amount) * 127 * Math.min(1, Math.sqrt(Math.abs(amount) / 300));
      const strength = (look === "plain" ? plain : real) / Math.abs(WAVE[col * 8] * WAVE[row * 8]);
      const tile = greyImage(Array.from({ length: 64 }, (_, i) => 128 + strength * WAVE[col * 8 + (i & 7)] * WAVE[row * 8 + (i >> 3)]));
      ctx.globalAlpha = place < count ? 1 : 0.25;
      ctx.drawImage(tile, col * cell + 2, row * cell + 2, cell - 4, cell - 4);
    });
    ctx.globalAlpha = 1;
    if (count) drawOutline(ctx, (newest & 7) * cell + 2, (newest >> 3) * cell + 2, cell - 4, cell - 4);
    this.less.disabled = count === 0;
    this.more.disabled = count === 64;
    this.out("count", `${count} of 64`);
    this.out("amount", count ? numberText(Math.round(amounts[newest])) : "None yet");
    this.out("off", `${(light.reduce((sum, v, i) => sum + Math.abs(v - soFar[i]), 0) / 64).toFixed(1)} out of 255`);
  }
}

/** 5. The rounding. */
export class RoundingSection extends SquareDemo {
  show(prepared, theme) {
    const { picture, analysis } = prepared, { quality, view, list } = this.state, key = [prepared.name, quality, view].join();
    if (this.key !== key) {
      this.squeezed = squeeze(analysis, quality);
      const after = rebuild(analysis, this.squeezed), { data } = after;
      if (view === "lost") for (let i = 0; i < data.length; i++) if ((i & 3) < 3) data[i] = 128 + (picture.data[i] - data[i]) * 4;
      this.shown = bitmap(after);
      let zeros = 0, all = 0;
      for (const plane of this.squeezed.rounded) { all += plane.length; for (let i = 0; i < plane.length; i++) if (!plane[i]) zeros++; }
      this.zeros = zeros / all;
      this.key = key;
    }
    const { light, amounts } = this.drawSquare(prepared, this.shown), divide = this.squeezed.divide[0];
    const from = (this.state.row * analysis.planes[0].cols + this.state.col) * 64;
    const rounded = Array.from(this.squeezed.rounded[0].subarray(from, from + 64));
    const after = addPatterns(rounded.map((v, i) => v * divide[i])).map(v => Math.max(0, Math.min(255, v)));
    drawSideBySide(this.chart("trio"), [[greyImage(light)], [greyImage(after)], [greyImage(light.map((v, i) => 128 + (v - after[i]) * 4))]]);
    const shown = { exact: Array.from(amounts, v => Math.round(v) || 0), divide: Array.from(divide), rounded }[list];
    const { bg, fg, faint, muted } = theme;
    drawNumbers(this.chart("amounts"), shown, theme.font, v => (list === "divide" ? [bg, fg] : v ? [faint, fg] : [bg, muted]));
    this.out("here", `${rounded.filter(v => !v).length} of 64`);
    this.out("all", percentText(this.zeros));
    this.out("jpeg", fileSize(this.squeezed.file.length));
  }
}
