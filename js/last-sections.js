// Sections 11 to 13: against PNG and QOI, the same trick with sound, and the reader's own picture.

import { bitmap, drawLines, drawOutline, drawSideBySide, prepare, themeColours } from "./charts.js";
import { number } from "./demo.js";
import { squeeze } from "./jpeg.js";
import { getPrepared, PictureDemo, fileSize } from "./picture-demo.js";
import { PICTURES } from "./pictures.js";
import { canSqueeze, decode as openPng, encode as makePng } from "./png.js";
import { decode as openQoi, encode as makeQoi } from "./qoi.js";
import { CLOSE_UP, downloadJpeg, percentText } from "./sections.js";
import { PIECE, RATE, SECONDS, squeezeSound, tune } from "./sound.js";

/** 11. JPEG against PNG and QOI. */
export class AgainstSection extends PictureDemo {
  setUp() {
    const names = Object.keys(PICTURES);
    this.onPoint("bars", (_, y) => { this.state.picture = names[Math.floor(y * names.length)]; this.changed("picture"); });
  }

  /** Make the perfect files one at a time, letting the page breathe in between. */
  async arrive() {
    this.files = {};
    for (const name of Object.keys(PICTURES)) {
      try {
        const { picture, analysis } = await getPrepared(name), whole = { ...picture, channels: 3 };
        const qoi = makeQoi(whole, false).file.length;
        await new Promise(r => setTimeout(r));
        this.files[name] = { analysis, qoi, png: canSqueeze() ? (await makePng(whole)).length : 0 };
      } catch (e) { console.error(e); }
      this.schedule();
      await new Promise(r => setTimeout(r));
    }
  }

  show({ name, picture: { w, h }, image }, theme) {
    const { quality } = this.state;
    let [ctx, wide, high] = prepare(this.chart("picture"));
    ctx.drawImage(image, 0, 0, wide, high);
    [ctx, wide, high] = prepare(this.chart("bars"));
    const names = Object.keys(PICTURES), tall = high / names.length;
    ctx.textBaseline = "middle";
    names.forEach((k, i) => {
      const files = this.files?.[k], top = i * tall, isChosen = k === name;
      ctx.font = `${isChosen ? "600 " : ""}13px ${theme.font}`;
      ctx.textAlign = "left";
      ctx.fillStyle = isChosen ? theme.fg : theme.muted;
      ctx.fillText(PICTURES[k].label, 10, top + 16);
      if (!files) return ctx.fillText("…", 10, top + 36);
      files.jpeg ??= {};
      const jpeg = files.jpeg[quality] ??= squeeze(files.analysis, quality).file.length;  // sizes, by quality
      const most = Math.max(files.qoi, files.png, jpeg), room = wide - 130;
      ctx.font = `12px ${theme.font}`;
      [["QOI", files.qoi], ["PNG", files.png], ["JPEG", jpeg]].forEach(([label, bytes], row) => {
        const at = top + 36 + row * 19;
        ctx.fillStyle = theme.muted;
        ctx.textAlign = "left";
        ctx.fillText(label, 10, at);
        ctx.fillStyle = row === 2 ? theme.accent : theme.muted;
        ctx.globalAlpha = isChosen ? 1 : 0.5;
        ctx.fillRect(50, at - 6, Math.max(1.5, bytes / most * room), 12);
        ctx.globalAlpha = 1;
        ctx.fillStyle = isChosen ? theme.fg : theme.muted;
        ctx.textAlign = "right";
        ctx.fillText(bytes ? fileSize(bytes) : "Can't", wide - 8, at);
      });
    });
    const files = this.files?.[name];
    this.out("raw", fileSize(w * h * 3));
    this.out("qoi", files ? fileSize(files.qoi) : "…");
    this.out("png", !files ? "…" : files.png ? fileSize(files.png) : "Not in this browser");
    this.out("jpeg", files ? fileSize(files.jpeg[quality]) : "…");
  }
}

const ROUNDING_STEPS = [0.05, 0.1, 0.2, 0.4, 0.8];
export const ROUGH_NAMES = ["Gentle", "Light", "Medium", "Rough", "Brutal"];
/** 12. Squares you can hear. */
export class HearSection extends PictureDemo {
  setUp() {
    this.play = this.button(this.$(".again"), "Play", () => (this.source ? this.stop() : this.start(0)));
    this.play.className = "main";
  }

  /** The chosen sound: { pieces, overlap }, each { sound, zeros }, and `original`. */
  get sounds() {
    const { rough } = this.state, step = ROUNDING_STEPS[rough];
    this.original ??= { sound: tune() };
    this.squeezed ??= {};
    this.squeezed[rough] ??= { pieces: squeezeSound(this.original.sound, step, false), overlap: squeezeSound(this.original.sound, step, true) };
    return { original: this.original, ...this.squeezed[rough] };
  }

  /** Browsers only allow sound after a tap, so this is called from one. */
  start(from) {
    this.audio ??= new AudioContext();
    this.audio.resume();
    this.stop(true);
    const { sound } = this.sounds[this.state.how], now = this.audio.currentTime;
    const buffer = this.audio.createBuffer(1, sound.length, RATE), source = this.audio.createBufferSource(), gain = this.audio.createGain();
    buffer.copyToChannel(sound, 0);
    source.buffer = buffer;
    gain.gain.setValueAtTime(0, now);
    gain.gain.linearRampToValueAtTime(0.5, now + 0.02);
    source.connect(gain).connect(this.audio.destination);
    source.start(now, from);
    source.onended = () => { if (this.source === source) this.stop(); };
    Object.assign(this, { source, gain, began: now - from });
    this.play.textContent = "Stop";
  }

  stop(swapping = false) {
    if (!this.source) return;
    const now = this.audio.currentTime, { source, gain } = this;
    gain.gain.cancelScheduledValues(now);
    gain.gain.setTargetAtTime(0, now, 0.006);  // a sudden stop would click
    source.stop(now + 0.05);
    this.source = null;
    if (!swapping) this.play.textContent = "Play";
  }

  changed(key) {
    if (!key) this.stop();
    else if (this.source && key !== "join") this.start((this.audio.currentTime - this.began) % SECONDS);  // carry on from the same place
    this.schedule();
  }

  draw() {
    const theme = themeColours(this.stage), { how, join } = this.state, sounds = this.sounds, reach = 80, at = join * PIECE - reach;
    for (const b of this.choices) b.setAttribute("aria-pressed", b.dataset.value === how);
    const near = ({ sound }) => Array.from(sound.subarray(at, at + reach * 2), v => v * 100);  // the samples on each side of the join
    const before = near(sounds.original), after = near(sounds[how]), canvas = this.chart("wave");
    drawLines(canvas, theme, [{ list: before, colour: theme.muted, dash: [5, 4] }, { list: after, colour: theme.accent }], reach * 2, -70, 70);
    const ctx = canvas.getContext("2d"), middle = 38 + (reach - 0.5) / (reach * 2 - 1) * (canvas.clientWidth - 42);
    ctx.strokeStyle = theme.fg;
    ctx.lineWidth = 1;
    ctx.setLineDash([2, 3]);
    ctx.beginPath(); ctx.moveTo(middle, 0); ctx.lineTo(middle, canvas.clientHeight); ctx.stroke();
    ctx.setLineDash([]);
    // How much each version adds to the steps between neighbouring samples, at the joins.
    const original = sounds.original.sound, chosen = sounds[how].sound;
    let sum = 0, joins = 0;
    for (let i = PIECE; i < original.length; i += PIECE, joins++) sum += Math.abs((chosen[i] - chosen[i - 1]) - (original[i] - original[i - 1]));
    this.out("step", how === "original" ? "None" : `${(sum / joins * 100).toFixed(1)}% of full height`);
    this.out("pieces", percentText(sounds.pieces.zeros));
    this.out("overlap", percentText(sounds.overlap.zeros));
  }
}

const PRIVACY = "Your pictures stay on this device. They're never uploaded or kept.";
const MOST_PIXELS = 3e6;  // more would make the slider slow
/** 13. Try your own picture. */
export class OwnSection extends PictureDemo {
  setUp() {
    this.onPoint("picture");
    const row = this.$(".again"), input = document.createElement("input");
    input.type = "file";
    input.accept = "image/*";
    input.hidden = true;
    this.stage.append(input);
    this.button(row, "Choose a picture", () => input.click()).className = "main";
    input.addEventListener("change", () => { const file = input.files[0]; input.value = ""; if (file) this.openFile(file); });
    this.downloadButton = this.button(row, "Download .jpg", () => {
      const { prepared: { title, name }, file, quality } = this.result;
      downloadJpeg(file, `${title ?? name}-quality-${quality}.jpg`);
    });
    this.message = PRIVACY;
  }

  choosePlace(x, y) { Object.assign(this.state, { x, y }); this.schedule(); }

  async openFile(blob) {
    this.message = "Opening…";
    this.$(".note").textContent = this.message;
    await new Promise(r => setTimeout(r, 30));  // so that the words show before the work starts
    try {
      if (blob.size > 100e6) throw new Error("Too big");
      const bytes = new Uint8Array(await blob.arrayBuffer());
      let howRead = "exact", picture = null;
      if (bytes[0] === 0x71 && bytes[1] === 0x6f) {  // "qo"
        const view = new DataView(bytes.buffer);
        if (bytes.length > 12 && view.getUint32(4) * view.getUint32(8) > MOST_PIXELS) throw new Error("Too big");
        picture = openQoi(bytes);
      } else if (bytes[0] === 0x89 && typeof DecompressionStream !== "undefined") {
        picture = await openPng(bytes, MOST_PIXELS).catch(() => null);  // the browser may still manage
      }
      if (picture) {
        const { data } = picture;  // JPEG has no see-through parts, so put it on white
        for (let i = 0; i < data.length; i += 4) {
          const solid = data[i + 3] / 255;
          if (solid < 1) for (let k = 0; k < 3; k++) data[i + k] = data[i + k] * solid + 255 * (1 - solid);
        }
      } else {
        // The one place that a picture is read from a canvas: only the browser can open every kind of file.
        const image = await createImageBitmap(blob), by = Math.min(1, Math.sqrt(MOST_PIXELS / (image.width * image.height)));
        const w = Math.max(1, Math.floor(image.width * by)), h = Math.max(1, Math.floor(image.height * by)), canvas = document.createElement("canvas");
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext("2d", { willReadFrequently: true });
        ctx.imageSmoothingQuality = "high";
        ctx.fillStyle = "#fff";
        ctx.fillRect(0, 0, w, h);
        ctx.drawImage(image, 0, 0, w, h);
        image.close();
        picture = { w, h, data: ctx.getImageData(0, 0, w, h).data };
        // Some browsers change a few pixels, to stop pages tracking people. Put some known ones in, and see if they come back.
        const known = new Uint8ClampedArray(128 * 128 * 4).map((_, i) => (i % 4 === 3 ? 255 : (i * 7919) >> 4)), testCanvas = document.createElement("canvas");
        testCanvas.width = testCanvas.height = 128;
        const test = testCanvas.getContext("2d", { willReadFrequently: true });
        test.putImageData(new ImageData(known.slice(), 128, 128), 0, 0);
        howRead = test.getImageData(0, 0, 128, 128).data.some((v, i) => v !== known[i]) ? "altered" : by < 1 ? "shrunk" : "browser";
      }
      const title = (blob.name ?? "picture").replace(/\.[^.]*$/, "").replace(/[^\p{L}\p{N} ._-]/gu, "").trim().slice(0, 80) || "picture";
      this.own = { name: "own", title, picture, image: bitmap(picture), before: bytes.length };
      const menu = this.controlFor.picture.input;
      if (![...menu.options].some(o => o.value === "own")) menu.add(new Option("Your picture", "own"));
      Object.assign(this.state, { picture: "own", x: 0.5, y: 0.5 });
      this.prepared = null;
      this.message = `${{
        exact: "Your file was read exactly, pixel for pixel.",
        browser: "Your browser opened that one, and passed its pixels on.",
        shrunk: `That was very big, so it was shrunk to ${number(picture.w)} by ${number(picture.h)}.`,
        altered: "Your browser slightly changes the pixels that pages read, to protect your privacy. "
          + "So this copy has faint specks, and its JPEG is bigger than it should be.",
      }[howRead]} ${PRIVACY}`;
      this.sync();
      this.schedule();
    } catch (e) {
      console.warn(e);
      this.message = e.message === "Too big" ? "That picture is too big for this page." : "That file couldn't be opened. Try a JPEG, PNG, WebP or QOI picture.";
    }
    this.$(".note").textContent = this.message;
  }

  /** The reader's picture is kept here, and not with the others, so that the last one can be forgotten. */
  fetchPrepared(name) { return name === "own" ? Promise.resolve(this.own) : super.fetchPrepared(name); }

  /** Ask the other threads for a JPEG, one at a time. Whatever was asked for meanwhile comes next. */
  async makeJpeg(prepared) {
    const { quality, full, view } = this.state, lost = view === "lost", last = this.result;
    if (this.busy || (last?.prepared === prepared && last.quality === quality && last.full === full && (last.lost || !lost))) return;
    this.busy = true;
    const { w, h, data } = prepared.picture, isNew = this.sent !== prepared;
    // Each strip is a multiple of 128 pixels high. That's 8 or 16 rows of squares, and the safety marks count in eights,
    // so the strips can be joined just as they are.
    const threads = Math.min(4, navigator.hardwareConcurrency || 2, Math.ceil(h * w / 100000)), tall = Math.ceil(h / threads / 128) * 128;
    const stripTops = [];
    for (let y = 0; y < h; y += tall) stripTops.push(y);
    this.workers ??= [];
    this.sent = prepared;
    try {
      const strips = await Promise.all(stripTops.map((y, i) => new Promise((done, fail) => {
        const worker = this.workers[i] ??= new Worker(new URL("./own-worker.js", import.meta.url), { type: "module" });
        worker.onmessage = e => done(e.data);
        worker.onerror = e => fail(new Error(e.message));
        const top = Math.max(0, y - 16), high = Math.min(tall, h - y), bottom = Math.min(h, y + high + 16);
        const strip = isNew ? { picture: { w, h: bottom - top, data: data.slice(top * w * 4, bottom * w * 4) }, above: y - top, h: high } : null;
        worker.postMessage({ quality, full, lost, strip });
      })));

      // One file: the start of the first strip's, with the whole height put in, then the packed numbers of each.
      const header = strips[0].file.slice(0, strips[0].start), size = header.findIndex((v, i) => v === 0xff && header[i + 1] === 0xc0);
      header[size + 5] = h >> 8;
      header[size + 6] = h & 255;
      const pieces = [header];
      strips.forEach(({ file, start }, i) => pieces.push(file.subarray(start, -2), Uint8Array.of(0xff, i === strips.length - 1 ? 0xd9 : 0xd7)));
      const draw = key => {
        const canvas = document.createElement("canvas");
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext("2d");
        strips.forEach((strip, i) => ctx.putImageData(new ImageData(strip[key], w), 0, stripTops[i]));
        return canvas;
      };
      const file = new Blob(pieces, { type: "image/jpeg" }), change = strips.reduce((sum, strip) => sum + strip.change, 0) / (w * h * 3);
      this.result = { prepared, quality, full, file, change, jpeg: draw("after"), lost: lost && draw("lost") };
    } catch (e) {
      console.error(e);
      this.message = "Something went wrong while making the JPEG. Try a smaller picture.";
      this.result = { prepared, quality, full, lost: true, failed: true };
    }
    this.busy = false;
    this.schedule();
  }

  show(prepared) {
    this.makeJpeg(prepared);
    if (!this.message.startsWith("Opening")) this.$(".note").textContent = this.message;
    const { picture: { w, h }, image, before } = prepared, { view } = this.state;
    const result = this.result?.prepared === prepared && !this.result.failed ? this.result : null;
    this.downloadButton.disabled = !result;
    // Any shape of picture, but never so tall that the buttons are off the screen.
    const canvas = this.chart("picture");
    canvas.style.aspectRatio = `${Math.max(w / h, 0.8)}`;
    const [ctx, wide, high] = prepare(canvas), scale = Math.min(wide / w, high / h), left = (wide - w * scale) / 2, top = (high - h * scale) / 2;
    const jpeg = result?.jpeg ?? image, shown = { original: image, jpeg, lost: result?.lost || jpeg }[view];
    ctx.imageSmoothingQuality = "high";
    ctx.drawImage(shown, left, top, w * scale, h * scale);
    const part = Math.min(CLOSE_UP, w, h), keepInside = (at, all) => Math.round(Math.max(0, Math.min(all - part, at - part / 2)));
    const x = keepInside((this.state.x * wide - left) / scale, w), y = keepInside((this.state.y * high - top) / scale, h);
    drawOutline(ctx, left + x * scale, top + y * scale, part * scale, part * scale);
    drawSideBySide(this.chart("close"), [image, jpeg].map(whole => [whole, x, y, part, part]));
    this.out("shape", `${number(w)} × ${number(h)}`);
    this.out("before", before ? fileSize(before) : "Made here");
    this.out("raw", fileSize(w * h * 3));
    this.out("jpeg", result ? fileSize(result.file.size) : "…");
    this.out("ratio", result ? `${(w * h * 3 / result.file.size).toFixed(1)} times` : "…");
    this.out("change", result ? `${result.change.toFixed(1)} out of 255` : "…");
  }
}
