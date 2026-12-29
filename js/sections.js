// Sections 1 to 5: what quality does, colour, squares, patterns and rounding.

import { bitmap, grey, minus, numbers, outline, prepare, sideBySide } from "./charts.js";
import { addUp, amountsOf, fromPlanes, rebuild, shrink, squeeze, stretch, toPlanes, WAVE, ZIGZAG } from "./jpeg.js";
import { PictureDemo, size } from "./picture-demo.js";
import { PICTURES } from "./pictures.js";

export const share = v => (v > 0.995 && v < 1 ? "over 99%" : `${Math.round(v * 100)}%`);

/** Save a JPEG as a file. */
export function save(file, name) {
  const link = document.createElement("a");
  link.href = URL.createObjectURL(new Blob([file], { type: "image/jpeg" }));
  link.download = name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 10000);
}

/** 1. Spot the damage. */
export class DamageSection extends PictureDemo {
  ready() {
    this.onPoint("picture");
    this.button(this.$(".readout .actions"), "Download .jpg", () => {
      if (!this.file) return;
      save(this.file, `${PICTURES[this.state.picture].label.toLowerCase().replaceAll(" ", "-")}-quality-${this.state.quality}.jpg`);
    });
  }

  go(x, y) { Object.assign(this.state, { x, y }); this.changed(); }

  show(made, c) {
    const { picture: { w, h }, image, analysis } = made, { quality } = this.state, key = `${made.name} ${quality}`;
    if (this.key !== key) {
      const squeezed = squeeze(analysis, quality);
      this.after = rebuild(analysis, squeezed);
      this.jpeg = bitmap(this.after);
      this.file = squeezed.file;
      this.key = key;
    }
    const part = 48, x = Math.round(Math.max(0, Math.min(w - part, this.state.x * w - part / 2))), y = Math.round(Math.max(0, Math.min(h - part, this.state.y * h - part / 2)));
    this.part = { x, y, part };
    const [ctx, cw, ch] = prepare(this.chart("picture"));
    ctx.drawImage(this.jpeg, 0, 0, cw, ch);
    outline(ctx, x / w * cw, y / h * ch, part / w * cw, part / h * ch);
    sideBySide(this.chart("close"), [[image, x, y, part, part], [this.jpeg, x, y, part, part]]);
    this.out("raw", size(w * h * 3));
    this.out("jpeg", size(this.file.length));
    this.out("ratio", `${(w * h * 3 / this.file.length).toFixed(1)} times`);
  }
}

/** 2. Colour is cheap. */
export class ColourSection extends PictureDemo {
  show({ name, picture }) {
    const { w, h } = picture, { by, what } = this.state, key = [name, by, what].join();
    if (this.key !== key) {
      const planes = toPlanes(picture).map((plane, k) => (by > 1 && (k ? "colour" : "light") === what ? stretch(shrink(plane, w, h, by), Math.ceil(w / by), by, w, h) : plane));
      const flat = new Float32Array(w * h).fill(128);
      this.images = [planes, [planes[0], flat, flat], [flat, planes[1], flat], [flat, flat, planes[2]]].map(p => bitmap(fromPlanes(w, h, p)));
      this.key = key;
    }
    const [ctx, cw, ch] = prepare(this.chart("picture"));
    ctx.drawImage(this.images[0], 0, 0, cw, ch);
    sideBySide(this.chart("planes"), this.images.slice(1).map(image => [image]));
    const left = what === "colour" ? 1 + 2 / by ** 2 : 1 / by ** 2 + 2;
    this.out("light", by > 1 && what === "light" ? `1 per ${by * by} pixels` : "1 per pixel");
    this.out("colour", by > 1 && what === "colour" ? `2 per ${by * by} pixels` : "2 per pixel");
    this.out("kept", share(left / 3));
  }
}

const squares = [];
/** What sections 3 to 5 share: one chosen square, which stays the same from section to section. */
export class SquareDemo extends PictureDemo {
  ready() { squares.push(this); this.onPoint("picture"); }

  go(x, y) {
    const { w, h } = this.made?.picture ?? { w: 480, h: 360 };
    Object.assign(this.state, { col: Math.floor(x * w / 8), row: Math.floor(y * h / 8) });
    this.changed("col");
  }

  changed(key) {
    if (!key || ["picture", "col", "row"].includes(key)) {
      const { picture, col, row } = this.state;
      for (const other of squares) if (other !== this) { other.stop?.(); Object.assign(other.state, { picture, col, row }); other.sync(); other.schedule(); }
    }
    super.changed(key);
  }

  /** Draw the picture with the square marked, and find its brightness and amounts. */
  square({ picture, image }, shown = image) {
    const { col, row } = this.state, { w, h } = picture, [ctx, cw, ch] = prepare(this.chart("picture"));
    ctx.drawImage(shown, 0, 0, cw, ch);
    outline(ctx, col * 8 / w * cw, row * 8 / h * ch, 8 / w * cw, 8 / h * ch);
    const data = new Uint8ClampedArray(256);
    for (let y = 0; y < 8; y++) data.set(picture.data.subarray(((row * 8 + y) * w + col * 8) * 4, ((row * 8 + y) * w + col * 8 + 8) * 4), y * 32);
    const light = toPlanes({ w: 8, h: 8, data })[0];
    return { light, amounts: amountsOf(light, 8, 0) };
  }
}

/** 3. Little squares. */
export class SquaresSection extends SquareDemo {
  show(made, c) {
    const { light } = this.square(made), { w, h } = made.picture;
    numbers(this.chart("square"), light.map(Math.round), c.font, v => [`rgb(${v}, ${v}, ${v})`, v < 118 ? "#fff" : "#000"]);
    const low = Math.round(Math.min(...light)), high = Math.round(Math.max(...light));
    this.out("which", `${(this.state.row * w / 8 + this.state.col + 1).toLocaleString("en-GB")} of ${(w * h / 64).toLocaleString("en-GB")}`);
    this.out("range", `${low} to ${high}`);
    this.out("kind", high - low < 16 ? "Smooth" : high - low < 60 ? "A little detail" : "Busy");
  }
}

const ONES = new Uint8Array(64).fill(1);
/** 4. Sixty-four patterns. */
export class PatternsSection extends SquareDemo {
  ready() {
    super.ready();
    this.onPoint("patterns", (x, y) => { this.state.count = ZIGZAG.indexOf(Math.floor(y * 8) * 8 + Math.floor(x * 8)) + 1; this.changed("count"); });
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

  show(made, c) {
    const { count, look } = this.state, newest = ZIGZAG[count - 1], key = `${made.name} ${count}`, { analysis } = made;
    if (this.key !== key) {
      const exact = { rounded: analysis.planes.map(p => p.amounts), divide: [ONES, ONES] };  // not divided or rounded yet
      this.built = bitmap(rebuild(analysis, exact, count));
      this.key = key;
    }
    const { light, amounts } = this.square(made, this.built);
    const only = new Float32Array(64), so = new Float32Array(64);
    ZIGZAG.slice(0, count).forEach(i => (so[i] = amounts[i]));
    if (count) only[newest] = amounts[newest];
    const now = addUp(so);
    sideBySide(this.chart("build"), [[grey(light)], [grey(addUp(only))], [grey(now)]]);

    const [ctx, w] = prepare(this.chart("patterns")), cell = w / 8;
    ctx.imageSmoothingEnabled = false;
    ZIGZAG.forEach((i, k) => {
      const u = i & 7, v = i >> 3, a = amounts[i];
      // The plain patterns have full contrast. The real amounts are drawn stronger than they are, small ones most of all.
      const strength = look === "plain" ? (i ? 105 : 40) : Math.sign(a) * 127 * Math.min(1, Math.sqrt(Math.abs(a) / 300)), top = Math.abs(WAVE[u * 8] * WAVE[v * 8]);
      const tile = grey(Array.from({ length: 64 }, (_, p) => 128 + strength * WAVE[u * 8 + (p & 7)] * WAVE[v * 8 + (p >> 3)] / top));
      ctx.globalAlpha = k < count ? 1 : 0.25;
      ctx.drawImage(tile, u * cell + 2, v * cell + 2, cell - 4, cell - 4);
    });
    ctx.globalAlpha = 1;
    if (count) outline(ctx, (newest & 7) * cell + 2, (newest >> 3) * cell + 2, cell - 4, cell - 4);
    this.less.disabled = count === 0;
    this.more.disabled = count === 64;
    this.out("count", `${count} of 64`);
    this.out("amount", count ? minus(Math.round(amounts[newest])) : "None yet");
    this.out("off", `${(light.reduce((sum, v, i) => sum + Math.abs(v - now[i]), 0) / 64).toFixed(1)} out of 255`);
  }
}

/** 5. The rounding. */
export class RoundingSection extends SquareDemo {
  show(made, c) {
    const { picture, analysis } = made, { quality, view, list } = this.state, key = [made.name, quality, view].join();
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
    const { light, amounts } = this.square(made, this.shown), divide = this.squeezed.divide[0];
    const from = (this.state.row * analysis.planes[0].cols + this.state.col) * 64, rounded = Array.from(this.squeezed.rounded[0].subarray(from, from + 64), v => v || 0);
    const after = addUp(rounded.map((v, i) => v * divide[i])).map(v => Math.max(0, Math.min(255, v)));
    sideBySide(this.chart("trio"), [[grey(light)], [grey(after)], [grey(light.map((v, i) => 128 + (v - after[i]) * 4))]]);
    const shown = { exact: Array.from(amounts, v => Math.round(v) || 0), divide: Array.from(divide), rounded }[list];
    numbers(this.chart("amounts"), shown, c.font, v => (list === "divide" ? [c.bg, c.fg] : v ? [c.faint, c.fg] : [c.bg, c.muted]));
    this.out("here", `${rounded.filter(v => !v).length} of 64`);
    this.out("all", share(this.zeros));
    this.out("jpeg", size(this.squeezed.file.length));
  }
}
