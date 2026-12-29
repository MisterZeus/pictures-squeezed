// Sections 11 to 13: against PNG and QOI, the same trick with sound, and the reader's own picture.

import { bitmap, colours, lines, outline, prepare, sideBySide } from "./charts.js";
import { number } from "./demo.js";
import { squeeze } from "./jpeg.js";
import { getMade, PictureDemo, size } from "./picture-demo.js";
import { PICTURES } from "./pictures.js";
import { canSqueeze, decode as openPng, encode as makePng } from "./png.js";
import { decode as openQoi, encode as makeQoi } from "./qoi.js";
import { save, share } from "./sections.js";
import { PIECE, RATE, SECONDS, squeezeSound, tune } from "./sound.js";

/** 11. JPEG against PNG and QOI. */
export class AgainstSection extends PictureDemo {
  ready() {
    const names = Object.keys(PICTURES);
    this.onPoint("bars", (_, y) => { this.state.picture = names[Math.floor(y * names.length)]; this.changed("picture"); });
  }

  /** Make the perfect files one at a time, letting the page breathe in between. */
  async arrive() {
    this.files = {};
    for (const name of Object.keys(PICTURES)) {
      try {
        const { picture, analysis } = await getMade(name), whole = { ...picture, channels: 3 };
        this.files[name] = { analysis, qoi: makeQoi(whole, false).file.length, png: canSqueeze() ? (await makePng(whole)).length : 0 };
      } catch (e) { console.error(e); }
      this.schedule();
      await new Promise(r => setTimeout(r));
    }
  }

  show({ name, picture: { w, h }, image }, c) {
    const { quality } = this.state;
    let [ctx, cw, ch] = prepare(this.chart("picture"));
    ctx.drawImage(image, 0, 0, cw, ch);
    [ctx, cw, ch] = prepare(this.chart("bars"));
    const names = Object.keys(PICTURES), tall = ch / names.length;
    ctx.textBaseline = "middle";
    names.forEach((k, i) => {
      const got = this.files?.[k], y = i * tall, here = k === name;
      ctx.font = `${here ? "600 " : ""}13px ${c.font}`;
      ctx.textAlign = "left";
      ctx.fillStyle = here ? c.fg : c.muted;
      ctx.fillText(PICTURES[k].label, 10, y + 16);
      if (!got) return ctx.fillText("…", 10, y + 36);
      got.jpeg ??= {};
      const jpeg = got.jpeg[quality] ??= squeeze(got.analysis, quality).file.length, most = Math.max(got.qoi, got.png, jpeg), room = cw - 130;
      ctx.font = `12px ${c.font}`;
      [["QOI", got.qoi], ["PNG", got.png], ["JPEG", jpeg]].forEach(([label, v], row) => {
        const at = y + 36 + row * 19;
        ctx.fillStyle = c.muted;
        ctx.textAlign = "left";
        ctx.fillText(label, 10, at);
        ctx.fillStyle = row === 2 ? c.accent : c.muted;
        ctx.globalAlpha = here ? 1 : 0.5;
        ctx.fillRect(50, at - 6, Math.max(1.5, v / most * room), 12);
        ctx.globalAlpha = 1;
        ctx.fillStyle = here ? c.fg : c.muted;
        ctx.textAlign = "right";
        ctx.fillText(v ? size(v) : "Can't", cw - 8, at);
      });
    });
    const got = this.files?.[name];
    this.out("raw", size(w * h * 3));
    this.out("qoi", got ? size(got.qoi) : "…");
    this.out("png", !got ? "…" : got.png ? size(got.png) : "Not in this browser");
    this.out("jpeg", got ? size(got.jpeg[quality]) : "…");
  }
}

const STEPS = [0.05, 0.1, 0.2, 0.4, 0.8];
export const ROUGH = ["Gentle", "Light", "Medium", "Rough", "Brutal"];
/** 12. Squares you can hear. */
export class HearSection extends PictureDemo {
  ready() {
    this.play = this.button(this.$(".again"), "Play", () => (this.source ? this.stop() : this.start(0)));
    this.play.className = "main";
  }

  /** The chosen sound: { pieces, overlap }, each { sound, zeros }, and `original`. */
  get sounds() {
    const { rough } = this.state;
    this.made ??= { original: { sound: tune() } };
    const x = this.made.original.sound;
    return { ...this.made, ...(this.made[rough] ??= { pieces: squeezeSound(x, STEPS[rough], false), overlap: squeezeSound(x, STEPS[rough], true) }) };
  }

  /** Browsers only allow sound after a tap, so this is called from one. */
  start(from) {
    this.audio ??= new AudioContext();
    this.audio.resume();
    this.stop(true);
    const { sound } = this.sounds[this.state.how], buffer = this.audio.createBuffer(1, sound.length, RATE), source = this.audio.createBufferSource(), gain = this.audio.createGain(), now = this.audio.currentTime;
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
    const c = colours(this.stage), { how, join } = this.state, sounds = this.sounds, reach = 80, at = join * PIECE - reach;
    for (const b of this.choices) b.setAttribute("aria-pressed", b.dataset.value === how);
    const part = s => Array.from(s.sound.subarray(at, at + reach * 2), v => v * 100);
    const before = part(sounds.original), after = part(sounds[how]), canvas = this.chart("wave");
    lines(canvas, c, [{ list: before, colour: c.muted, dash: [5, 4] }, { list: after, colour: c.accent }], reach * 2, -70, 70);
    const ctx = canvas.getContext("2d"), middle = 38 + (reach - 0.5) / (reach * 2 - 1) * (canvas.clientWidth - 42);
    ctx.strokeStyle = c.fg;
    ctx.lineWidth = 1;
    ctx.setLineDash([2, 3]);
    ctx.beginPath(); ctx.moveTo(middle, 0); ctx.lineTo(middle, canvas.clientHeight); ctx.stroke();
    ctx.setLineDash([]);
    // How much each version adds to the steps between neighbouring samples, at the joins.
    const x = sounds.original.sound, y = sounds[how].sound;
    let sum = 0, n = 0;
    for (let i = PIECE; i < x.length; i += PIECE, n++) sum += Math.abs(y[i] - y[i - 1] - x[i] + x[i - 1]);
    this.out("step", how === "original" ? "None" : `${(sum / n * 100).toFixed(1)}% of full height`);
    this.out("pieces", share(sounds.pieces.zeros));
    this.out("overlap", share(sounds.overlap.zeros));
  }
}

const SAFE = "Your pictures stay on this device. They're never uploaded or kept.", MOST_PIXELS = 3e6;
/** 13. Try your own picture. */
export class OwnSection extends PictureDemo {
  ready() {
    this.onPoint("picture");
    const row = this.$(".again"), input = document.createElement("input");
    input.type = "file";
    input.accept = "image/*";
    input.hidden = true;
    this.stage.append(input);
    this.button(row, "Choose a picture", () => input.click()).className = "main";
    input.addEventListener("change", () => { const file = input.files[0]; input.value = ""; if (file) this.open(file); });
    this.saver = this.button(row, "Download .jpg", () => save(this.result.file, `${this.made.title ?? this.made.name}-quality-${this.result.quality}.jpg`));
    this.words = SAFE;
  }

  go(x, y) { Object.assign(this.state, { x, y }); this.schedule(); }

  async open(blob) {
    this.words = "Opening…";
    this.$(".note").textContent = this.words;
    await new Promise(r => setTimeout(r, 30));  // so that the words show before the work starts
    try {
      if (blob.size > 100e6) throw new Error("Too big");
      const bytes = new Uint8Array(await blob.arrayBuffer());
      let how = "exact", picture = null;
      if (bytes[0] === 0x71 && bytes[1] === 0x6f) {  // "qo"
        const view = new DataView(bytes.buffer);
        if (bytes.length > 12 && view.getUint32(4) * view.getUint32(8) > MOST_PIXELS) throw new Error("Too big");
        picture = openQoi(bytes);
      } else if (bytes[0] === 0x89 && typeof DecompressionStream !== "undefined") picture = await openPng(bytes, MOST_PIXELS).catch(() => null);  // the browser may still manage
      if (picture) {
        const { data } = picture;  // JPEG has no see-through parts, so put it on white
        for (let i = 0; i < data.length; i += 4) for (let k = 0, a = data[i + 3] / 255; a < 1 && k < 3; k++) data[i + k] = data[i + k] * a + 255 * (1 - a);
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
        const n = 128, known = new Uint8ClampedArray(n * n * 4).map((_, i) => (i % 4 === 3 ? 255 : (i * 7919) >> 4)), test = document.createElement("canvas");
        test.width = test.height = n;
        const t = test.getContext("2d", { willReadFrequently: true });
        t.putImageData(new ImageData(known.slice(), n, n), 0, 0);
        how = t.getImageData(0, 0, n, n).data.some((v, i) => v !== known[i]) ? "altered" : by < 1 ? "shrunk" : "browser";
      }
      const title = (blob.name ?? "picture").replace(/\.[^.]*$/, "").replace(/[^\p{L}\p{N} ._-]/gu, "").trim().slice(0, 80) || "picture";
      this.own = { name: "own", title, picture, image: bitmap(picture), before: bytes.length };
      const menu = this.controlFor.picture.input;
      if (![...menu.options].some(o => o.value === "own")) menu.add(new Option("Your picture", "own"));
      Object.assign(this.state, { picture: "own", x: 0.5, y: 0.5 });
      this.made = null;
      this.words = `${{ exact: "Your file was read exactly, pixel for pixel.", browser: "Your browser opened that one, and passed its pixels on.", shrunk: `That was very big, so it was shrunk to ${number(picture.w)} by ${number(picture.h)}.`,
        altered: "Your browser slightly changes the pixels that pages read, to protect your privacy. So this copy has faint specks, and its JPEG is bigger than it should be." }[how]} ${SAFE}`;
      this.sync();
      this.schedule();
    } catch (e) {
      console.warn(e);
      this.words = e.message === "Too big" ? "That picture is too big for this page." : "That file couldn't be opened. Try a JPEG, PNG, WebP or QOI picture.";
    }
    this.$(".note").textContent = this.words;
  }

  /** The reader's picture is kept here, and not with the others, so that the last one can be forgotten. */
  fetchMade(name) { return name === "own" ? Promise.resolve(this.own) : super.fetchMade(name); }

  /** Ask the other threads for a JPEG, one at a time. Whatever was asked for meanwhile comes next. */
  async ask(made) {
    const { quality, full, view } = this.state, lost = view === "lost", was = this.result;
    if (this.busy || (was?.made === made && was.quality === quality && was.full === full && (was.lost || !lost))) return;
    this.busy = true;
    const { w, h, data } = made.picture, fresh = this.sent !== made;
    // Each strip is a multiple of 128 pixels high. That's 8 or 16 rows of squares, and the safety marks count in eights,
    // so the strips can be joined just as they are.
    const threads = Math.min(4, navigator.hardwareConcurrency || 2, Math.ceil(h * w / 100000)), tall = Math.ceil(h / threads / 128) * 128, strips = [];
    for (let y = 0; y < h; y += tall) strips.push(y);
    this.workers ??= [];
    this.sent = made;
    try {
      const parts = await Promise.all(strips.map((y, i) => new Promise((done, fail) => {
        const worker = this.workers[i] ??= new Worker(new URL("./own-worker.js", import.meta.url), { type: "module" });
        worker.onmessage = e => done(e.data);
        worker.onerror = e => fail(new Error(e.message));
        const top = Math.max(0, y - 16), high = Math.min(tall, h - y), end = Math.min(h, y + high + 16);
        worker.postMessage({ quality, full, lost, strip: fresh ? { picture: { w, h: end - top, data: data.slice(top * w * 4, end * w * 4) }, above: y - top, h: high } : null });
      })));
      const pieces = [parts[0].file.slice(0, parts[0].start)], head = pieces[0];
      for (let i = 0; i < head.length; i++) if (head[i] === 255 && head[i + 1] === 0xc0) { head[i + 5] = h >> 8; head[i + 6] = h & 255; break; }  // the whole height, not the first strip's
      parts.forEach(({ file, start }, i) => pieces.push(file.subarray(start, -2), Uint8Array.of(255, i === parts.length - 1 ? 0xd9 : 0xd7)));
      const draw = key => {
        const canvas = document.createElement("canvas");
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext("2d");
        parts.forEach((p, i) => ctx.putImageData(new ImageData(p[key], w), 0, strips[i]));
        return canvas;
      };
      this.result = { made, quality, full, file: new Blob(pieces, { type: "image/jpeg" }), change: parts.reduce((sum, p) => sum + p.change, 0) / (w * h * 3), jpeg: draw("after"), lost: lost && draw("lost") };
    } catch (e) {
      console.error(e);
      this.words = "Something went wrong while making the JPEG. Try a smaller picture.";
      this.result = { made, quality, full, lost: true, failed: true };
    }
    this.busy = false;
    this.schedule();
  }

  show(made) {
    this.ask(made);
    if (!this.words.startsWith("Opening")) this.$(".note").textContent = this.words;
    const { picture, image, before } = made, { w, h } = picture, { view } = this.state, result = this.result?.made === made && !this.result.failed ? this.result : null;
    this.saver.disabled = !result;
    // Any shape of picture, but never so tall that the buttons are off the screen.
    const canvas = this.chart("picture");
    canvas.style.aspectRatio = `${Math.max(w / h, 0.8)}`;
    const [ctx, cw, ch] = prepare(canvas), by = Math.min(cw / w, ch / h), left = (cw - w * by) / 2, top = (ch - h * by) / 2;
    ctx.imageSmoothingQuality = "high";
    ctx.drawImage((view === "jpeg" && result?.jpeg) || (view === "lost" && (result?.lost || result?.jpeg)) || image, left, top, w * by, h * by);
    const part = Math.min(48, w, h), place = (share, room, all, from) => Math.round(Math.max(0, Math.min(all - part, (share * room - from) / by - part / 2)));
    const x = place(this.state.x, cw, w, left), y = place(this.state.y, ch, h, top);
    outline(ctx, left + x * by, top + y * by, part * by, part * by);
    sideBySide(this.chart("close"), [[image, x, y, part, part], [result?.jpeg ?? image, x, y, part, part]]);
    this.out("shape", `${number(w)} × ${number(h)}`);
    this.out("before", before ? size(before) : "Made here");
    this.out("raw", size(w * h * 3));
    this.out("jpeg", result ? size(result.file.size) : "…");
    this.out("ratio", result ? `${(w * h * 3 / result.file.size).toFixed(1)} times` : "…");
    this.out("change", result ? `${result.change.toFixed(1)} out of 255` : "…");
  }
}
