// Sections 6 to 10: packing, what each square costs, writing, saving again, and damage.

import { bitmap, lines, minus, numbers, outline, prepare, sideBySide } from "./charts.js";
import { analyse, open, rebuild, squeeze, toPlanes, ZIGZAG } from "./jpeg.js";
import { size } from "./picture-demo.js";
import { DamageSection, share, SquareDemo } from "./sections.js";

const plural = (n, word) => `${n.toLocaleString("en-GB")} ${word}${n === 1 ? "" : "s"}`;
const binary = (v, length) => v.toString(2).padStart(length, "0");

/** 6. Packing it up. */
export class PackingSection extends SquareDemo {
  ready() {
    super.ready();
    this.box = this.$(".bits");
    this.box.addEventListener("click", e => {
      // Firefox on Android can say that the box was tapped, so go by the place if need be.
      const near = i => { const r = i.getBoundingClientRect(); return Math.hypot(e.clientX - (r.left + r.right) / 2, e.clientY - (r.top + r.bottom) / 2); };
      const piece = e.target.closest("[data-piece]") ?? [...this.box.children].sort((a, b) => near(a) - near(b))[0];
      if (piece) { this.state.piece = +piece.dataset.piece; this.schedule(); }
    });
    const step = by => () => { this.state.piece += by; this.schedule(); };
    this.back = this.button(this.$(".steps"), "Back", step(-1));
    this.next = this.button(this.$(".steps"), "Next", step(1));
  }

  changed(key) {
    if (key) this.state.piece = 0;
    super.changed(key);
  }

  show(made, c) {
    const { analysis } = made, { quality, col, row } = this.state, from = (row * analysis.planes[0].cols + col) * 64, key = [made.name, quality, from].join();
    if (this.key !== key) {
      this.pieces = [];
      const { rounded } = squeeze(analysis, quality, { tell: (k, square, at, zeros, v, code, length, size) => {
        if (!k && square === from) this.pieces.push({ at, zeros, v, code: binary(code, length), value: size ? binary(v < 0 ? v + (1 << size) - 1 : v, size) : "" });
      } });
      this.list = Array.from(rounded[0].subarray(from, from + 64), v => v || 0);
      this.box.replaceChildren(...this.pieces.map((p, i) => {
        const e = document.createElement("i"), value = document.createElement("b");
        e.dataset.piece = i;
        value.textContent = p.value;
        e.append(p.code, value);
        return e;
      }));
      this.key = key;
    }
    this.square(made);
    const n = this.state.piece = Math.max(0, Math.min(this.pieces.length - 1, this.state.piece)), { at, zeros, v, code, value } = this.pieces[n];
    const end = at ? at + zeros + (zeros < 16 && v !== null ? 1 : 0) : 1, place = [];  // the numbers it covers, along the zigzag
    ZIGZAG.forEach((i, k) => (place[i] = k));
    numbers(this.chart("amounts"), this.list, c.font, (_, i) => (place[i] >= at && place[i] < end ? [c.accent, c.bg] : place[i] < at ? [c.faint, c.fg] : [c.bg, c.muted]), ZIGZAG);
    [...this.box.children].forEach((e, i) => e.classList.toggle("now", i === n));
    this.back.disabled = n === 0;
    this.next.disabled = n === this.pieces.length - 1;
    const bits = value.length, meaning = !at ? `The next ${plural(bits, "bit")} ${bits === 1 ? "is" : "are"} a number` : v === null ? "All the rest are 0" : zeros === 16 ? "16 zeros"
      : `${zeros ? `${plural(zeros, "zero")}, then` : "No zeros, then"} a number of ${plural(bits, "bit")}`;
    const rows = [[code, bits || at ? meaning : "No change"], [value || "\u2013", !bits ? (at ? "No number needed" : "Same as the square before it in the file") : at ? `The number is ${minus(v)}` : `${minus(Math.abs(v))} ${v < 0 ? "less" : "more"} than the square before it in the file`]];
    this.stage.querySelectorAll(".meanings tr").forEach((tr, i) => rows[i].forEach((t, k) => (tr.children[k].textContent = t)));
    const all = this.pieces.reduce((sum, p) => sum + p.code.length + p.value.length, 0);
    this.out("piece", `${n + 1} of ${this.pieces.length}`);
    this.out("packed", `${plural(all, "bit")}, or ${(all / 8).toFixed(1)} bytes`);
  }
}

/** 7. Where the bytes went. */
export class CostSection extends SquareDemo {
  show(made, c) {
    const { picture: { w, h }, analysis, image } = made, { quality, view, col, row } = this.state, key = [made.name, quality, c.accent].join(), [light] = analysis.planes;
    if (this.key !== key) {
      const bits = [0, 0, 0], cost = new Float32Array(light.amounts.length / 64);
      const { file, start } = squeeze(analysis, quality, { tell: (k, from, at, zeros, v, code, length, size) => {
        const n = from / 64;
        bits[k] += length + size;
        if (!k) { cost[n] += length + size; return; }
        // A colour square covers four brightness ones, so share it out.
        const { cols } = analysis.planes[k], first = Math.floor(n / cols) * 2 * light.cols + (n % cols) * 2;
        for (const i of [0, 1, light.cols, light.cols + 1]) cost[first + i] += (length + size) / 4;
      } });
      Object.assign(this, { file, start, bits, cost, key });
      const most = Float32Array.from(cost).sort()[Math.floor(cost.length * 0.98)], data = new Uint8ClampedArray(w * h * 4);
      const planes = toPlanes(made.picture)[0];
      for (let y = 0, i = 0; y < h; y++) for (let x = 0; x < w; x++, i++) {
        const v = Math.min(1, cost[(y >> 3) * light.cols + (x >> 3)] / most), dim = 0.72 + 0.28 * planes[i] / 255;
        // Dark purple, through raspberry, to pale yellow.
        data[i * 4] = (40 + 215 * Math.min(1, v * 1.5)) * dim; data[i * 4 + 1] = (20 + 220 * v * v) * dim; data[i * 4 + 2] = (70 + 60 * Math.sin(v * Math.PI)) * dim; data[i * 4 + 3] = 255;
      }
      this.map = bitmap({ w, h, data });
    }
    this.square(made, view === "cost" ? this.map : image);
    const plain = w * h * 3, rows = [["Plain", plain], ["Less colour", plain / 2], ["Patterns, rounded", plain / 2], ["Packed", this.file.length]];
    const [ctx, cw, ch] = prepare(this.chart("bars")), tall = ch / rows.length;
    ctx.font = `13px ${c.font}`;
    rows.forEach(([label, v], i) => {
      ctx.fillStyle = c.fg;
      ctx.textAlign = "left";
      ctx.fillText(label, 10, i * tall + 18);
      ctx.textAlign = "right";
      ctx.fillText(size(Math.round(v)), cw - 10, i * tall + 18);
      ctx.fillStyle = c.faint;
      ctx.fillRect(10, i * tall + 25, cw - 20, tall - 32);
      ctx.fillStyle = c.accent;
      ctx.fillRect(10, i * tall + 25, Math.max(1, v / plain * (cw - 20)), tall - 32);
    });
    this.out("light", `${size(Math.round(this.bits[0] / 8))} (${share(this.bits[0] / 8 / this.file.length)})`);
    this.out("colour", `${size(Math.round((this.bits[1] + this.bits[2]) / 8))} (${share((this.bits[1] + this.bits[2]) / 8 / this.file.length)})`);
    this.out("head", size(this.start));
    this.out("here", `${(this.cost[row * light.cols + col] / 8).toFixed(1)} bytes, down from 192`);
  }
}

/** 8. Text and line art. */
export class WritingSection extends DamageSection {
  show(made, c) {
    if (this.state.full && this.fullOf !== made.name) { this.fullOf = made.name; this.fullAnalysis = analyse(made.picture, false); }
    super.show(this.state.full ? { ...made, name: `${made.name} full`, analysis: this.fullAnalysis } : made, c);
    const { x, y, part } = this.part, row = y + part / 2, canvas = this.chart("close");
    const ctx = canvas.getContext("2d");
    ctx.fillStyle = c.accent;
    ctx.fillRect(0, canvas.clientHeight / 2, canvas.clientWidth, 1.5);
    const sets = [[made.picture, c.muted, [5, 4]], [this.after, c.accent]].map(([p, colour, dash]) => {
      const at = (row * p.w + x) * 4;
      return { list: Array.from(toPlanes({ w: part, h: 1, data: p.data.subarray(at, at + part * 4) })[0]), colour, dash };
    });
    lines(this.chart("row"), c, sets, part, 0, 255);
    this.out("worst", `${Math.round(Math.max(...sets[0].list.map((v, i) => Math.abs(v - sets[1].list[i]))))} out of 255`);
  }
}

const MOST = 100;
/** 9. Save it again. */
export class AgainSection extends DamageSection {
  ready() {
    this.onPoint("picture");
    this.runs = {};
    const row = this.$(".again");
    this.once = this.button(row, "Save once more", () => { this.stop(); this.save(); this.schedule(); });
    this.play = this.button(row, `Save ${MOST} times`, () => {
      if (this.timer) return this.stop();
      if (this.run?.history.length > MOST) this.runs[this.state.how] = null;
      this.play.textContent = "Stop";
      const next = () => {
        this.save();
        this.draw();
        this.timer = this.run.history.length > MOST ? this.stop() : setTimeout(next, 4);
      };
      this.timer = setTimeout(next);
    });
    this.play.className = "main";
  }

  stop() { clearTimeout(this.timer); this.timer = null; this.play.textContent = `Save ${MOST} times`; }

  go(x, y) { Object.assign(this.state, { x, y }); this.schedule(); }

  changed(key) {
    this.stop();
    if (key !== "how") this.runs = {};
    super.changed(key);
  }

  get run() { return this.runs[this.state.how]; }

  /** Save the picture as a JPEG and open it, once more. */
  save() {
    const { picture } = this.made, { w, h } = picture, { how, quality } = this.state;
    const run = this.runs[how] ??= { picture, history: [0] };
    const by = how === "moved" ? run.history.length % 16 : 0;
    // Move everything right and down by this much, wrapping round at the edges, and back again afterwards.
    const move = (p, by) => {
      const data = new Uint8ClampedArray(p.data.length), from = new Uint32Array(p.data.buffer), to = new Uint32Array(data.buffer);
      for (let y = 0, i = 0; y < h; y++) for (let x = 0, row = (y + by + h) % h * w; x < w; x++, i++) to[row + (x + by + w) % w] = from[i];
      return { w, h, data };
    };
    const analysis = analyse(by ? move(run.picture, by) : run.picture), after = rebuild(analysis, squeeze(analysis, quality, { pack: false }));  // packing loses nothing, so it can be left out
    run.picture = by ? move(after, -by) : after;
    let sum = 0;
    for (let i = 0; i < picture.data.length; i++) sum += Math.abs(picture.data[i] - run.picture.data[i]);
    run.history.push(sum / (w * h * 3));
  }

  show(made, c) {
    if (!this.run) this.save();
    const { w, h } = made.picture, now = bitmap(this.run.picture), part = 48;
    const x = Math.round(Math.max(0, Math.min(w - part, this.state.x * w - part / 2))), y = Math.round(Math.max(0, Math.min(h - part, this.state.y * h - part / 2)));
    const [ctx, cw, ch] = prepare(this.chart("picture"));
    ctx.drawImage(now, 0, 0, cw, ch);
    outline(ctx, x / w * cw, y / h * ch, part / w * cw, part / h * ch);
    sideBySide(this.chart("close"), [[made.image, x, y, part, part], [now, x, y, part, part]]);
    const { same, moved } = this.runs, high = Math.max(10, ...[same, moved].flatMap(r => r?.history ?? []));
    lines(this.chart("graph"), c, [{ list: same?.history ?? [], colour: c.muted }, { list: moved?.history ?? [], colour: c.accent }], MOST + 1, 0, Math.ceil(high / 10) * 10, true);
    this.once.disabled = this.run.history.length > MOST;
    this.out("saves", `${this.run.history.length - 1}`);
    this.out("change", `${this.run.history.at(-1).toFixed(1)} out of 255`);
  }
}

/** 10. When a file is damaged. */
export class BrokenSection extends DamageSection {
  ready() {
    this.onPoint("picture");
    const row = this.$(".again"), step = by => () => { this.state.bit = Math.max(0, this.state.bit + by); this.schedule(); };
    this.back = this.button(row, "Previous bit", step(-1));
    this.button(row, "Next bit", step(1));
  }

  go(x, y) {
    const { w, h } = this.made?.picture ?? { w: 480, h: 360 }, cols = Math.ceil(w / 16);
    this.state.at = Math.floor(y * h / 16) * cols + Math.floor(x * w / 16);
    this.changed("at");
  }

  changed(key) {
    if (key === "at") this.state.bit = 0;
    super.changed(key);
  }

  show(made, c) {
    const { picture: { w, h }, analysis } = made, { quality, marks, at, bit } = this.state, key = [made.name, quality, marks].join();
    if (this.key !== key) {
      this.places = [];  // the byte that each 16 by 16 square begins in
      const { file } = this.whole = squeeze(analysis, quality, { restart: marks, tell: (k, from, i, zeros, v, code, length, size, p) => {
        if (k === 1 && !i) this.places[from / 64 + 1] = p;
      } });
      this.places[0] = this.whole.start;
      this.clean = rebuild(...open(file));
      this.key = key;
    }
    const { file, start } = this.whole, n = Math.min(at, this.places.length - 2), spot = Math.min(this.places[n] * 8 + bit, file.length * 8 - 17);
    const broken = file.slice();
    broken[spot >> 3] ^= 128 >> (spot & 7);
    const after = rebuild(...open(broken)), a = after.data, b = this.clean.data;
    let changed = 0;
    for (let i = 0; i < a.length; i += 4) if (Math.abs(a[i] - b[i]) + Math.abs(a[i + 1] - b[i + 1]) + Math.abs(a[i + 2] - b[i + 2]) > 12) changed++;
    const [ctx, cw, ch] = prepare(this.chart("picture")), cols = Math.ceil(w / 16);
    ctx.drawImage(bitmap(after), 0, 0, cw, ch);
    outline(ctx, n % cols * 16 / w * cw, Math.floor(n / cols) * 16 / h * ch, 16 / w * cw, 16 / h * ch);
    this.back.disabled = bit === 0;
    this.out("bit", `${(spot - start * 8 + 1).toLocaleString("en-GB")} of ${((file.length - start - 2) * 8).toLocaleString("en-GB")}`);
    this.out("changed", changed && changed / (w * h) < 0.005 ? "Under 1%" : share(changed / (w * h)));
    this.out("file", size(file.length));
  }
}
