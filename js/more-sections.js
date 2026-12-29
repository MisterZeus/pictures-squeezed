// Sections 6 to 10: packing, what each square costs, writing, saving again, and damage.

import { bitmap, drawLines, drawNumbers, drawOutline, numberText, prepare } from "./charts.js";
import { number } from "./demo.js";
import { analyse, openJpeg, rebuild, squeeze, toPlanes, ZIGZAG } from "./jpeg.js";
import { fileSize } from "./picture-demo.js";
import { CLOSE_UP, DamageSection, percentText, SquareDemo } from "./sections.js";

const plural = (n, word) => `${number(n)} ${word}${n === 1 ? "" : "s"}`;
const binary = (v, length) => v.toString(2).padStart(length, "0");

/** 6. Packing it up. */
export class PackingSection extends SquareDemo {
  setUp() {
    super.setUp();
    this.box = this.$(".bits");
    this.box.addEventListener("click", e => {
      // Firefox on Android can say that the box was tapped, so go by the place if need be.
      const distance = piece => {
        const { left, right, top, bottom } = piece.getBoundingClientRect();
        return Math.hypot(e.clientX - (left + right) / 2, e.clientY - (top + bottom) / 2);
      };
      const piece = e.target.closest("[data-piece]") ?? [...this.box.children].sort((a, b) => distance(a) - distance(b))[0];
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

  show(prepared, theme) {
    const { analysis } = prepared, { quality, col, row } = this.state, from = (row * analysis.planes[0].cols + col) * 64;
    const key = [prepared.name, quality, from].join();
    if (this.key !== key) {
      this.pieces = [];
      const { rounded } = squeeze(analysis, quality, { onPiece: ({ plane, square, place, zeros, value, code, codeBits, valueBits }) => {
        if (plane || square !== from) return;
        const written = value < 0 ? value + (1 << valueBits) - 1 : value;
        this.pieces.push({ place, zeros, value, code: binary(code, codeBits), number: valueBits ? binary(written, valueBits) : "" });
      } });
      this.amounts = Array.from(rounded[0].subarray(from, from + 64));
      this.box.replaceChildren(...this.pieces.map((p, i) => {
        const element = document.createElement("i"), number = document.createElement("b");
        element.dataset.piece = i;
        number.textContent = p.number;
        element.append(p.code, number);
        return element;
      }));
      this.key = key;
    }
    this.drawSquare(prepared);
    const index = this.state.piece = Math.max(0, Math.min(this.pieces.length - 1, this.state.piece));
    const { place, zeros, value, code, number: bits } = this.pieces[index], isFirst = place === 0, isRest = value === null;
    const end = isFirst ? 1 : place + zeros + (zeros < 16 && !isRest ? 1 : 0);  // the numbers it covers, along the zigzag
    const { bg, fg, faint, muted, accent } = theme;
    drawNumbers(this.chart("amounts"), this.amounts, theme.font, (_, i) => {
      const at = ZIGZAG.indexOf(i);
      return at >= place && at < end ? [accent, bg] : at < place ? [faint, fg] : [bg, muted];
    }, ZIGZAG);
    [...this.box.children].forEach((element, i) => element.classList.toggle("now", i === index));
    this.back.disabled = index === 0;
    this.next.disabled = index === this.pieces.length - 1;

    let codeMeans, numberMeans;
    if (isFirst) {
      codeMeans = bits ? `The next ${plural(bits.length, "bit")} ${bits.length === 1 ? "is" : "are"} a number` : "No change";
      numberMeans = `${bits ? `${number(Math.abs(value))} ${value < 0 ? "less" : "more"} than` : "Same as"} the square before it in the file`;
    } else {
      const skipped = zeros ? plural(zeros, "zero") : "No zeros";
      codeMeans = isRest ? "All the rest are 0" : zeros === 16 ? "16 zeros" : `${skipped}, then a number of ${plural(bits.length, "bit")}`;
      numberMeans = bits ? `The number is ${numberText(value)}` : "No number needed";
    }
    const rows = [[code, codeMeans], [bits || "\u2013", numberMeans]];
    this.stage.querySelectorAll(".meanings tr").forEach((tr, i) => rows[i].forEach((words, k) => (tr.children[k].textContent = words)));
    const allBits = this.pieces.reduce((sum, p) => sum + p.code.length + p.number.length, 0);
    this.out("piece", `${index + 1} of ${this.pieces.length}`);
    this.out("packed", `${plural(allBits, "bit")}, or ${(allBits / 8).toFixed(1)} bytes`);
  }
}

/** 7. Where the bytes went. */
export class CostSection extends SquareDemo {
  show(prepared, theme) {
    const { picture: { w, h }, analysis, image } = prepared, { quality, view, col, row } = this.state, [light] = analysis.planes;
    const key = [prepared.name, quality].join();
    if (this.key !== key) {
      const planeBits = [0, 0, 0], squareBits = new Float32Array(light.amounts.length / 64);
      const { file, start } = squeeze(analysis, quality, { onPiece: ({ plane, square, codeBits, valueBits }) => {
        const n = square / 64, bits = codeBits + valueBits;
        planeBits[plane] += bits;
        if (plane === 0) { squareBits[n] += bits; return; }
        // A colour square covers four brightness ones, so share it out.
        const { cols } = analysis.planes[plane], first = Math.floor(n / cols) * 2 * light.cols + (n % cols) * 2;
        for (const i of [0, 1, light.cols, light.cols + 1]) squareBits[first + i] += bits / 4;
      } });
      Object.assign(this, { file, start, planeBits, squareBits, key });
      const most = Float32Array.from(squareBits).sort()[Math.floor(squareBits.length * 0.98)];  // a few cost far more, so leave them out
      const shades = toPlanes(prepared.picture)[0], data = new Uint8ClampedArray(w * h * 4);
      for (let y = 0, i = 0; y < h; y++) {
        for (let x = 0; x < w; x++, i++) {
          const cost = Math.min(1, squareBits[(y >> 3) * light.cols + (x >> 3)] / most), dim = 0.72 + 0.28 * shades[i] / 255;
          // Dark purple, through raspberry, to pale yellow.
          data[i * 4] = (40 + 215 * Math.min(1, cost * 1.5)) * dim;
          data[i * 4 + 1] = (20 + 220 * cost * cost) * dim;
          data[i * 4 + 2] = (70 + 60 * Math.sin(cost * Math.PI)) * dim;
          data[i * 4 + 3] = 255;
        }
      }
      this.map = bitmap({ w, h, data });
    }
    this.drawSquare(prepared, view === "cost" ? this.map : image);

    const plain = w * h * 3, bars = [["Plain", plain], ["Less colour", plain / 2], ["Patterns, rounded", plain / 2], ["Packed", this.file.length]];
    const [ctx, wide, high] = prepare(this.chart("bars")), tall = high / bars.length;
    ctx.font = `13px ${theme.font}`;
    bars.forEach(([label, bytes], i) => {
      const top = i * tall;
      ctx.fillStyle = theme.fg;
      ctx.textAlign = "left";
      ctx.fillText(label, 10, top + 18);
      ctx.textAlign = "right";
      ctx.fillText(fileSize(Math.round(bytes)), wide - 10, top + 18);
      ctx.fillStyle = theme.faint;
      ctx.fillRect(10, top + 25, wide - 20, tall - 32);
      ctx.fillStyle = theme.accent;
      ctx.fillRect(10, top + 25, Math.max(1, bytes / plain * (wide - 20)), tall - 32);
    });
    const sizeAndShare = bits => `${fileSize(Math.round(bits / 8))} (${percentText(bits / 8 / this.file.length)})`;
    this.out("light", sizeAndShare(this.planeBits[0]));
    this.out("colour", sizeAndShare(this.planeBits[1] + this.planeBits[2]));
    this.out("head", fileSize(this.start));
    this.out("here", `${(this.squareBits[row * light.cols + col] / 8).toFixed(1)} bytes, down from 192`);
  }
}

/** 8. Text and line art. */
export class WritingSection extends DamageSection {
  show(prepared, theme) {
    if (this.state.full) {
      if (this.fullColour?.name !== prepared.name) this.fullColour = { name: prepared.name, analysis: analyse(prepared.picture, false) };
      super.show({ ...prepared, name: `${prepared.name} full`, analysis: this.fullColour.analysis });
    } else super.show(prepared);

    const { x, y } = this.closeUp, row = y + CLOSE_UP / 2, canvas = this.chart("close"), ctx = canvas.getContext("2d");
    ctx.fillStyle = theme.accent;
    ctx.fillRect(0, canvas.clientHeight / 2, canvas.clientWidth, 1.5);
    const rowOf = ({ w, data }) => {
      const from = (row * w + x) * 4;
      return Array.from(toPlanes({ w: CLOSE_UP, h: 1, data: data.subarray(from, from + CLOSE_UP * 4) })[0]);
    };
    const before = rowOf(prepared.picture), after = rowOf(this.after);
    drawLines(this.chart("row"), theme, [{ list: before, colour: theme.muted, dash: [5, 4] }, { list: after, colour: theme.accent }], CLOSE_UP, 0, 255);
    this.out("worst", `${Math.round(Math.max(...before.map((v, i) => Math.abs(v - after[i]))))} out of 255`);
  }
}

const MOST_SAVES = 100;
/** 9. Save it again. */
export class AgainSection extends DamageSection {
  setUp() {
    this.onPoint("picture");
    this.runs = {};
    const row = this.$(".again");
    this.saveOnce = this.button(row, "Save once more", () => { this.stop(); this.saveAgain(); this.schedule(); });
    this.play = this.button(row, `Save ${MOST_SAVES} times`, () => {
      if (this.timer) return this.stop();
      if (this.run?.history.length > MOST_SAVES) this.runs[this.state.how] = null;
      this.play.textContent = "Stop";
      const next = () => {
        this.saveAgain();
        this.draw();
        this.timer = this.run.history.length > MOST_SAVES ? this.stop() : setTimeout(next, 4);
      };
      this.timer = setTimeout(next);
    });
    this.play.className = "main";
  }

  stop() { clearTimeout(this.timer); this.timer = null; this.play.textContent = `Save ${MOST_SAVES} times`; }

  changed(key) {
    this.stop();
    if (key !== "how") this.runs = {};
    super.changed(key);
  }

  get run() { return this.runs[this.state.how]; }

  /** Save the picture as a JPEG and open it, once more. */
  saveAgain() {
    const { picture } = this.prepared, { w, h } = picture, { how, quality } = this.state;
    const run = this.runs[how] ??= { picture, history: [0] };
    const by = how === "moved" ? run.history.length % 16 : 0;
    // Move everything right and down by this much, wrapping round at the edges, and back again afterwards.
    const move = (moving, by) => {
      const data = new Uint8ClampedArray(moving.data.length), from = new Uint32Array(moving.data.buffer), to = new Uint32Array(data.buffer);
      for (let y = 0, i = 0; y < h; y++) {
        const row = (y + by + h) % h * w;
        for (let x = 0; x < w; x++, i++) to[row + (x + by + w) % w] = from[i];
      }
      return { w, h, data };
    };
    // Packing loses nothing, so it can be left out.
    const analysis = analyse(by ? move(run.picture, by) : run.picture), after = rebuild(analysis, squeeze(analysis, quality, { pack: false }));
    run.picture = by ? move(after, -by) : after;
    let sum = 0;
    for (let i = 0; i < picture.data.length; i++) sum += Math.abs(picture.data[i] - run.picture.data[i]);
    run.history.push(sum / (w * h * 3));
  }

  show(prepared, theme) {
    if (!this.run) this.saveAgain();
    this.drawCloseUp(prepared.image, bitmap(this.run.picture));
    const same = this.runs.same?.history ?? [], moved = this.runs.moved?.history ?? [], high = Math.ceil(Math.max(10, ...same, ...moved) / 10) * 10;
    drawLines(this.chart("graph"), theme, [{ list: same, colour: theme.muted }, { list: moved, colour: theme.accent }], MOST_SAVES + 1, 0, high, true);
    this.saveOnce.disabled = this.run.history.length > MOST_SAVES;
    this.out("saves", `${this.run.history.length - 1}`);
    this.out("change", `${this.run.history.at(-1).toFixed(1)} out of 255`);
  }
}

/** 10. When a file is damaged. */
export class BrokenSection extends DamageSection {
  setUp() {
    this.onPoint("picture");
    const row = this.$(".again"), step = by => () => { this.state.bit = Math.max(0, this.state.bit + by); this.schedule(); };
    this.back = this.button(row, "Previous bit", step(-1));
    this.button(row, "Next bit", step(1));
  }

  choosePlace(x, y) {
    const { w, h } = this.prepared?.picture ?? { w: 480, h: 360 }, cols = Math.ceil(w / 16);
    this.state.at = Math.floor(y * h / 16) * cols + Math.floor(x * w / 16);
    this.changed("at");
  }

  changed(key) {
    if (key === "at") this.state.bit = 0;
    super.changed(key);
  }

  show(prepared) {
    const { picture: { w, h }, analysis } = prepared, { quality, marks, at, bit } = this.state, key = [prepared.name, quality, marks].join();
    if (this.key !== key) {
      this.starts = [];  // the byte that each 16 by 16 square begins in
      const { cols } = analysis.planes[0];
      const onPiece = ({ plane, square, place, byte }) => {
        const col = square / 64 % cols, row = Math.floor(square / 64 / cols);
        if (plane === 0 && place === 0 && row % 2 === 0 && col % 2 === 0) this.starts[(row * cols / 2 + col) / 2] = byte;  // the first of its four
      };
      this.squeezed = squeeze(analysis, quality, { restart: marks, onPiece });
      this.undamaged = rebuild(...openJpeg(this.squeezed.file));
      this.key = key;
    }
    const { file, start } = this.squeezed, chosen = Math.min(at, this.starts.length - 1);
    const flipped = Math.min(this.starts[chosen] * 8 + bit, file.length * 8 - 17);  // counting bits from the start of the file
    const damaged = file.slice();
    damaged[flipped >> 3] ^= 128 >> (flipped & 7);
    const after = rebuild(...openJpeg(damaged)), a = after.data, b = this.undamaged.data;
    let changed = 0;
    for (let i = 0; i < a.length; i += 4) if (Math.abs(a[i] - b[i]) + Math.abs(a[i + 1] - b[i + 1]) + Math.abs(a[i + 2] - b[i + 2]) > 12) changed++;

    const [ctx, wide, high] = prepare(this.chart("picture")), cols = Math.ceil(w / 16);
    ctx.drawImage(bitmap(after), 0, 0, wide, high);
    drawOutline(ctx, chosen % cols * 16 / w * wide, Math.floor(chosen / cols) * 16 / h * high, 16 / w * wide, 16 / h * high);
    this.back.disabled = bit === 0;
    this.out("bit", `${number(flipped - start * 8 + 1)} of ${number((file.length - start - 2) * 8)}`);
    this.out("changed", changed && changed / (w * h) < 0.005 ? "Under 1%" : percentText(changed / (w * h)));
    this.out("file", fileSize(file.length));
  }
}
