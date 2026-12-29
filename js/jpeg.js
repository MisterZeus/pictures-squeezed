// JPEG: a baseline encoder, written from the standard (ITU-T T.81), and enough of a decoder to show what
// comes back out. No DOM, no dependencies.
//
// It works in steps, so that a page can show each one, and so that moving a quality slider only repeats the last two:
//   analyse(picture)            brightness and colour, cut into 8 by 8 squares, as amounts of the 64 patterns
//   squeeze(analysis, quality)  rounds the amounts, and packs them into a .jpg file
//   rebuild(analysis, squeezed) the picture that the file holds
// A picture is { w, h, data }, with 4 bytes (red, green, blue, 255) for each pixel.

/** The order that patterns are stored in, from broad to fine. Each is a place in a square of 64, row by row. */
export const ZIGZAG = [
  0, 1, 8, 16, 9, 2, 3, 10, 17, 24, 32, 25, 18, 11, 4, 5, 12, 19, 26, 33, 40, 48, 41, 34, 27, 20, 13, 6, 7, 14, 21, 28,
  35, 42, 49, 56, 57, 50, 43, 36, 29, 22, 15, 23, 30, 37, 44, 51, 58, 59, 52, 45, 38, 31, 39, 46, 53, 60, 61, 54, 47, 55, 62, 63];

// The standard's example tables, which most programs use. Quality 50 divides by exactly these. In zigzag order.
const DIVIDE = [
  [16, 11, 12, 14, 12, 10, 16, 14, 13, 14, 18, 17, 16, 19, 24, 40, 26, 24, 22, 22, 24, 49, 35, 37, 29, 40, 58, 51, 61, 60, 57, 51,
    56, 55, 64, 72, 92, 78, 64, 68, 87, 69, 55, 56, 80, 109, 81, 87, 95, 98, 103, 104, 103, 62, 77, 113, 121, 112, 100, 120, 92, 101, 103, 99],
  [17, 18, 18, 24, 21, 24, 47, 26, 26, 47, 99, 66, 56, 66, ...Array(50).fill(99)]];

const hex = s => Uint8Array.from(s.match(/../g), v => parseInt(v, 16));
// Huffman tables, also the standard's examples: how many codes have each length from 1 to 16, then what they mean.
const CODES = [
  { id: 0x00, table: hex("00010501010101010100000000000000000102030405060708090a0b") },
  { id: 0x10, table: hex("0002010303020403050504040000017d01020300041105122131410613516107227114328191a1082342b1c11552d1f02433627282090a161718191a25262728292a3435363738393a434445464748494a535455565758595a636465666768696a737475767778797a838485868788898a92939495969798999aa2a3a4a5a6a7a8a9aab2b3b4b5b6b7b8b9bac2c3c4c5c6c7c8c9cad2d3d4d5d6d7d8d9dae1e2e3e4e5e6e7e8e9eaf1f2f3f4f5f6f7f8f9fa") },
  { id: 0x01, table: hex("00030101010101010101010000000000000102030405060708090a0b") },
  { id: 0x11, table: hex("00020102040403040705040400010277000102031104052131061241510761711322328108144291a1b1c109233352f0156272d10a162434e125f11718191a262728292a35363738393a434445464748494a535455565758595a636465666768696a737475767778797a82838485868788898a92939495969798999aa2a3a4a5a6a7a8a9aab2b3b4b5b6b7b8b9bac2c3c4c5c6c7c8c9cad2d3d4d5d6d7d8d9dae2e3e4e5e6e7e8e9eaf2f3f4f5f6f7f8f9fa") },
].map(({ id, table }) => {
  const code = new Uint16Array(256), length = new Uint8Array(256);
  for (let bits = 1, next = 0, at = 16; bits <= 16; bits++, next <<= 1) {
    for (let k = 0; k < table[bits - 1]; k++, at++) { code[table[at]] = next++; length[table[at]] = bits; }
  }
  return { id, table, code, length };
});

/** WAVE[u * 8 + x]: the height at x of the wave with u half turns. A pattern is one wave across times one down. */
export const WAVE = Float32Array.from({ length: 64 }, (_, i) => (i < 8 ? Math.SQRT1_2 : 1) / 2 * Math.cos((2 * (i & 7) + 1) * (i >> 3) * Math.PI / 16));

/** Brightness, then how blue and how red compared with that. All 0 to 255, with 128 in the middle for the colours. */
export function toPlanes({ w, h, data }) {
  const planes = [0, 0, 0].map(() => new Float32Array(w * h));
  for (let i = 0, at = 0; i < w * h; i++, at += 4) {
    const r = data[at], g = data[at + 1], b = data[at + 2];
    planes[0][i] = 0.299 * r + 0.587 * g + 0.114 * b;
    planes[1][i] = 128 - 0.168736 * r - 0.331264 * g + 0.5 * b;
    planes[2][i] = 128 + 0.5 * r - 0.418688 * g - 0.081312 * b;
  }
  return planes;
}

/** Back to red, green and blue. */
export function fromPlanes(w, h, [light, blue, red]) {
  const data = new Uint8ClampedArray(w * h * 4);
  for (let i = 0, at = 0; i < w * h; i++, at += 4) {
    const y = light[i], cb = blue[i] - 128, cr = red[i] - 128;
    data[at] = y + 1.402 * cr;
    data[at + 1] = y - 0.344136 * cb - 0.714136 * cr;
    data[at + 2] = y + 1.772 * cb;
    data[at + 3] = 255;
  }
  return { w, h, data };
}

/** Average tiles of `by` pixels. The result is `cols` wide and `rows` high, and carries on the last pixels if that's past the edge. */
export function shrink(plane, w, h, by, cols = Math.ceil(w / by), rows = Math.ceil(h / by)) {
  const out = new Float32Array(cols * rows);
  for (let y = 0, i = 0; y < rows; y++) {
    for (let x = 0; x < cols; x++, i++) {
      let sum = 0;
      for (let v = 0; v < by; v++) {
        const row = Math.min(h - 1, y * by + v) * w;
        for (let u = 0; u < by; u++) sum += plane[row + Math.min(w - 1, x * by + u)];
      }
      out[i] = sum / (by * by);
    }
  }
  return out;
}

/** Stretch a plane of `cols` numbers a row by `by`, blending smoothly, and cut it to w by h. */
export function stretch(plane, cols, by, w, h) {
  const rows = plane.length / cols, out = new Float32Array(w * h);
  const left = new Uint16Array(w), right = new Uint16Array(w), parts = new Float32Array(w);
  for (let x = 0; x < w; x++) { const at = Math.max(0, (x + 0.5) / by - 0.5); left[x] = at; right[x] = Math.min(cols - 1, left[x] + 1); parts[x] = at - left[x]; }
  for (let y = 0, i = 0; y < h; y++) {
    const at = Math.max(0, (y + 0.5) / by - 0.5), k = Math.floor(at), part = at - k, top = k * cols, low = Math.min(rows - 1, k + 1) * cols;
    for (let x = 0; x < w; x++, i++) {
      const a = left[x], b = right[x], p = parts[x];
      out[i] = (plane[top + a] * (1 - p) + plane[top + b] * p) * (1 - part) + (plane[low + a] * (1 - p) + plane[low + b] * p) * part;
    }
  }
  return out;
}

const half = new Float32Array(64);  // halfway there: done across, but not yet down

/** The amount of each of the 64 patterns in a square of 64 numbers, starting at `from` in a plane. */
export function amountsOf(plane, w, from, out = new Float32Array(64), to = 0) {
  // Even waves are the same both ways round, and odd ones are upside down. So numbers opposite each other can be
  // added (or taken away) first, which halves the multiplying.
  for (let y = 0; y < 8; y++) {
    const at = from + y * w;
    const a = plane[at] - 128, b = plane[at + 1] - 128, c = plane[at + 2] - 128, d = plane[at + 3] - 128;
    const e = plane[at + 4] - 128, f = plane[at + 5] - 128, g = plane[at + 6] - 128, h = plane[at + 7] - 128;
    for (let u = 0; u < 8; u++) {
      const k = u * 8, s = u & 1 ? -1 : 1;
      half[y * 8 + u] = (a + s * h) * WAVE[k] + (b + s * g) * WAVE[k + 1] + (c + s * f) * WAVE[k + 2] + (d + s * e) * WAVE[k + 3];
    }
  }
  for (let u = 0; u < 8; u++) {
    const a = half[u], b = half[8 + u], c = half[16 + u], d = half[24 + u], e = half[32 + u], f = half[40 + u], g = half[48 + u], h = half[56 + u];
    for (let v = 0; v < 8; v++) {
      const k = v * 8, s = v & 1 ? -1 : 1;
      out[to + k + u] = (a + s * h) * WAVE[k] + (b + s * g) * WAVE[k + 1] + (c + s * f) * WAVE[k + 2] + (d + s * e) * WAVE[k + 3];
    }
  }
  return out;
}

/** Add up patterns to get a square of 64 numbers back. Skips the zeros, which are most of them. */
export function addUp(amounts, plane = new Float32Array(64), w = 8, to = 0) {
  half.fill(0);
  let used = 0;
  for (let v = 0; v < 8; v++) {
    for (let u = 0; u < 8; u++) {
      const a = amounts[v * 8 + u];
      if (!a) continue;
      used |= 1 << v;
      for (let x = 0; x < 8; x++) half[v * 8 + x] += a * WAVE[u * 8 + x];
    }
  }
  for (let y = 0, at = to; y < 8; y++, at += w) for (let x = 0; x < 8; x++) plane[at + x] = 128;
  for (let v = 0; v < 8; v++) {
    if (!(used >> v & 1)) continue;
    for (let y = 0, at = to; y < 8; y++, at += w) {
      const by = WAVE[v * 8 + y];
      for (let x = 0; x < 8; x++) plane[at + x] += half[v * 8 + x] * by;
    }
  }
  return plane;
}

/** With `halved`, colour is kept at half the width and height, as in most JPEGs. */
export function analyse(picture, halved = true) {
  const { w, h } = picture, unit = halved ? 16 : 8, wide = Math.ceil(w / unit) * unit, high = Math.ceil(h / unit) * unit;
  return { w, h, halved, planes: toPlanes(picture).map((plane, k) => {
    const by = halved && k ? 2 : 1, pw = wide / by, ph = high / by, samples = shrink(plane, w, h, by, pw, ph), amounts = new Float32Array(pw * ph);
    for (let y = 0, to = 0; y < ph; y += 8) for (let x = 0; x < pw; x += 8, to += 64) amountsOf(samples, pw, y * pw + x, amounts, to);
    return { w: pw, h: ph, cols: pw / 8, amounts };
  }) };
}

/** What a quality from 1 to 100 divides each pattern's amount by: for brightness, then for colour. The scale is libjpeg's. */
export function divisors(quality) {
  const scale = quality < 50 ? 5000 / quality : 200 - quality * 2;
  return DIVIDE.map(list => {
    const out = new Uint8Array(64);
    list.forEach((v, i) => { out[ZIGZAG[i]] = Math.min(255, Math.max(1, Math.floor((v * scale + 50) / 100))); });
    return out;
  });
}

/**
 * Round the amounts and make the file: { file, divide, rounded, start }. `rounded` has a list for each plane, and `start`
 * is where the packed numbers begin in the file. With `restart`, a marker after each row of squares lets a damaged file
 * recover. Without `pack`, it stops after rounding, and makes no file. `tell` hears about each piece: (plane, where its square starts, place in the zigzag of the first number it covers,
 * how many zeros it skips, the value, the code, bits in the code, bits for the value, the byte it begins in).
 * A value of null means that the rest are all zero.
 */
export function squeeze({ w, h, halved, planes }, quality, { restart = false, pack = true, tell } = {}) {
  const divide = divisors(quality);
  const rounded = planes.map(({ amounts }, k) => {
    const by = divide[k ? 1 : 0], out = new Int16Array(amounts.length);
    // The format has no room for more than 1023, which only quality 100 gets near.
    for (let i = 0; i < out.length; i++) { const v = amounts[i] / by[i & 63]; out[i] = Math.max(-1023, Math.min(1023, v < 0 ? -Math.floor(0.5 - v) : Math.floor(v + 0.5))); }
    return out;
  });
  if (!pack) return { divide, rounded };

  let out = new Uint8Array(4096 + w * h), p = 0;
  const part = (marker, bytes) => { out.set([0xff, marker, (bytes.length + 2) >> 8, (bytes.length + 2) & 255, ...bytes], p); p += bytes.length + 4; };
  out.set([0xff, 0xd8]); p = 2;
  part(0xe0, [0x4a, 0x46, 0x49, 0x46, 0, 1, 1, 0, 0, 1, 0, 1, 0, 0]);  // "JFIF"
  divide.forEach((list, k) => part(0xdb, [k, ...ZIGZAG.map(i => list[i])]));
  part(0xc0, [8, h >> 8, h & 255, w >> 8, w & 255, 3, 1, halved ? 0x22 : 0x11, 0, 2, 0x11, 1, 3, 0x11, 1]);
  for (const { id, table } of CODES) part(0xc4, [id, ...table]);
  if (restart) part(0xdd, [0, planes[1].cols]);
  part(0xda, [3, 1, 0, 2, 0x11, 3, 0x11, 0, 63, 0]);

  const start = p;
  let bits = 0, waiting = 0;
  const put = (value, length) => {
    bits = (bits << length) | value;  // never more than 7 + 16 bits
    for (waiting += length; waiting >= 8; waiting -= 8) {
      const byte = (bits >> (waiting - 8)) & 255;
      out[p++] = byte;
      if (byte === 255) out[p++] = 0;  // so that it can't be mistaken for a marker
    }
    bits &= (1 << waiting) - 1;
  };
  const number = (v, length) => { if (length) put(v < 0 ? v + (1 << length) - 1 : v, length); };
  const before = [0, 0, 0];
  const square = (k, from) => {
    const list = rounded[k], flat = CODES[k ? 2 : 0], rest = CODES[k ? 3 : 1];
    const change = list[from] - before[k], size = 32 - Math.clz32(Math.abs(change));
    before[k] = list[from];
    tell?.(k, from, 0, 0, change, flat.code[size], flat.length[size], size, p);
    put(flat.code[size], flat.length[size]);
    number(change, size);
    let zeros = 0;
    for (let i = 1; i < 64; i++) {
      const v = list[from + ZIGZAG[i]];
      if (!v) { zeros++; continue; }
      for (; zeros > 15; zeros -= 16) {
        tell?.(k, from, i - zeros, 16, 0, rest.code[0xf0], rest.length[0xf0], 0, p);
        put(rest.code[0xf0], rest.length[0xf0]);
      }
      const size = 32 - Math.clz32(Math.abs(v)), symbol = zeros << 4 | size;
      tell?.(k, from, i - zeros, zeros, v, rest.code[symbol], rest.length[symbol], size, p);
      put(rest.code[symbol], rest.length[symbol]);
      number(v, size);
      zeros = 0;
    }
    if (!zeros) return;
    tell?.(k, from, 64 - zeros, zeros, null, rest.code[0], rest.length[0], 0, p);
    put(rest.code[0], rest.length[0]);
  };
  const [light, colour] = planes, each = halved ? 2 : 1;
  for (let y = 0; y < colour.h / 8; y++) {
    if (restart && y) {
      if (waiting) put((1 << (8 - waiting)) - 1, 8 - waiting);
      out[p++] = 0xff; out[p++] = 0xd0 | (y - 1 & 7);
      before.fill(0);
    }
    for (let x = 0; x < colour.cols; x++) {
      if (p + 6000 > out.length) { const more = new Uint8Array(out.length * 2); more.set(out); out = more; }
      for (let v = 0; v < each; v++) for (let u = 0; u < each; u++) square(0, ((y * each + v) * light.cols + x * each + u) * 64);
      square(1, (y * colour.cols + x) * 64);
      square(2, (y * colour.cols + x) * 64);
    }
  }
  if (waiting) put((1 << (8 - waiting)) - 1, 8 - waiting);
  out.set([0xff, 0xd9], p);
  return { file: out.slice(0, p + 2), divide, rounded, start };
}

/**
 * Open one of our own files, even if it's damaged: [analysis, squeezed], ready for `rebuild`. It only reads what `squeeze`
 * writes, and expects the headers to be intact. Like libjpeg, it takes a code that means nothing as a zero, and carries on.
 */
export function open(file) {
  const divide = [], codes = {};
  let p = 2, w, h, halved, every = Infinity;
  for (let marker = 0; marker !== 0xda;) {
    marker = file[p + 1];
    const length = file[p + 2] << 8 | file[p + 3], d = file.subarray(p + 4, p + 2 + length);
    if (marker === 0xdb) { divide[d[0]] = new Uint8Array(64); ZIGZAG.forEach((at, i) => (divide[d[0]][at] = d[i + 1])); }
    if (marker === 0xc0) { h = d[1] << 8 | d[2]; w = d[3] << 8 | d[4]; halved = d[7] === 0x22; }
    if (marker === 0xdd) every = d[0] << 8 | d[1];
    if (marker === 0xc4) {
      const map = codes[d[0]] = new Int16Array(1 << 17).fill(-1);  // a 1, then the code, gives what it means
      for (let bits = 1, next = 0, at = 17; bits <= 16; bits++, next <<= 1) for (let k = 0; k < d[bits]; k++) map[1 << bits | next++] = d[at++];
    }
    p += 2 + length;
  }
  const unit = halved ? 16 : 8, across = Math.ceil(w / unit), down = Math.ceil(h / unit), each = halved ? 2 : 1;
  const planes = [each, 1, 1].map(n => ({ w: across * n * 8, h: down * n * 8, cols: across * n }));
  const rounded = planes.map(plane => new Int16Array(plane.w * plane.h));

  let waiting = 0, byte = 0;
  const bit = () => {
    if (!waiting) {
      if (p >= file.length || (file[p] === 255 && file[p + 1])) return 0;  // a marker: nothing more to read
      byte = file[p];
      p += byte === 255 ? 2 : 1;
      waiting = 8;
    }
    return byte >> --waiting & 1;
  };
  const symbol = map => {
    for (let v = 1, n = 0; n < 16; n++) { v = v << 1 | bit(); if (map[v] >= 0) return map[v]; }
    return 0;
  };
  const number = size => {
    let v = 0;
    for (let i = 0; i < size; i++) v = v << 1 | bit();
    return size && v < 1 << (size - 1) ? v - (1 << size) + 1 : v;
  };
  const before = [0, 0, 0];
  const square = (k, from) => {
    const list = rounded[k], id = k ? 1 : 0;
    before[k] += number(symbol(codes[id]) & 15);
    list[from] = before[k];
    for (let i = 1; i < 64; i++) {
      const v = symbol(codes[16 | id]), size = v & 15;
      if (!size && v !== 0xf0) break;
      i += v >> 4;
      const value = number(size);
      if (i < 64) list[from + ZIGZAG[i]] = value;
    }
  };
  for (let n = 0; n < across * down; n++) {
    if (n && n % every === 0) {
      // Find the marker for this row. Any that damage has hidden are passed over, and their row is lost.
      const want = 0xd0 | (n / every - 1 & 7);
      let at = p;
      while (at < file.length - 1 && !(file[at] === 255 && file[at + 1] >= 0xd0 && file[at + 1] <= 0xd9)) at++;
      if (file[at + 1] === want) p = at + 2;
      waiting = 0;
      before.fill(0);
    }
    const x = n % across, y = Math.floor(n / across);
    for (let v = 0; v < each; v++) for (let u = 0; u < each; u++) square(0, ((y * each + v) * planes[0].cols + x * each + u) * 64);
    square(1, n * 64);
    square(2, n * 64);
  }
  return [{ w, h, halved, planes }, { rounded, divide }];
}

/** The picture that comes out. `keep` leaves out all but the first few patterns. */
export function rebuild({ w, h, halved, planes }, { rounded, divide }, keep = 64) {
  const amounts = new Float32Array(64);
  return fromPlanes(w, h, planes.map(({ w: pw, cols }, k) => {
    const list = rounded[k], by = divide[k ? 1 : 0], plane = new Float32Array(list.length);
    for (let n = 0; n < list.length / 64; n++) {
      amounts.fill(0);
      for (let i = 0; i < keep; i++) { const at = ZIGZAG[i]; amounts[at] = list[n * 64 + at] * by[at]; }
      addUp(amounts, plane, pw, Math.floor(n / cols) * 8 * pw + (n % cols) * 8);
    }
    for (let i = 0; i < plane.length; i++) plane[i] = Math.max(0, Math.min(255, plane[i]));  // rounding can overshoot
    return stretch(plane, pw, halved && k ? 2 : 1, w, h);
  }));
}
