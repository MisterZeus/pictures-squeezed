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

/** Where each place in the square comes in that order. */
const ZIGZAG_PLACE = new Uint8Array(64);
ZIGZAG.forEach((at, i) => (ZIGZAG_PLACE[at] = i));

// The standard's example tables, which most programs use. Quality 50 divides by exactly these. In zigzag order.
const STANDARD_DIVISORS = [
  [16, 11, 12, 14, 12, 10, 16, 14, 13, 14, 18, 17, 16, 19, 24, 40, 26, 24, 22, 22, 24, 49, 35, 37, 29, 40, 58, 51, 61, 60, 57, 51,
    56, 55, 64, 72, 92, 78, 64, 68, 87, 69, 55, 56, 80, 109, 81, 87, 95, 98, 103, 104, 103, 62, 77, 113, 121, 112, 100, 120, 92, 101, 103, 99],
  [17, 18, 18, 24, 21, 24, 47, 26, 26, 47, 99, 66, 56, 66, ...Array(50).fill(99)]];

const hex = s => Uint8Array.from(s.match(/../g), v => parseInt(v, 16));
// Huffman tables, also the standard's examples: how many codes have each length from 1 to 16, then what they mean.
const HUFFMAN = [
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

/** Back to red, green and blue. The planes can be wider than the picture. */
export function fromPlanes(w, h, [light, blue, red], wide = w) {
  const data = new Uint8ClampedArray(w * h * 4);
  for (let i = 0, at = 0; at < data.length; i++, at += 4) {
    if (i % wide === w) i += wide - w;
    const shade = light[i], cb = blue[i] - 128, cr = red[i] - 128;
    data[at] = shade + 1.402 * cr;
    data[at + 1] = shade - 0.344136 * cb - 0.714136 * cr;
    data[at + 2] = shade + 1.772 * cb;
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
  const rows = plane.length / cols, out = new Float32Array(w * h), row = new Float32Array(cols);
  const left = new Uint16Array(w), right = new Uint16Array(w), parts = new Float32Array(w);
  for (let x = 0; x < w; x++) {
    const at = Math.max(0, (x + 0.5) / by - 0.5);
    left[x] = at;  // rounded down
    right[x] = Math.min(cols - 1, left[x] + 1);
    parts[x] = at - left[x];
  }
  for (let y = 0, i = 0; y < h; y++) {
    const at = Math.max(0, (y + 0.5) / by - 0.5), k = Math.floor(at), part = at - k, top = k * cols, low = Math.min(rows - 1, k + 1) * cols;
    for (let x = 0; x < cols; x++) row[x] = plane[top + x] * (1 - part) + plane[low + x] * part;
    for (let x = 0; x < w; x++, i++) { const a = row[left[x]]; out[i] = a + (row[right[x]] - a) * parts[x]; }
  }
  return out;
}

const across = new Float32Array(64);  // halfway there: done across, but not yet down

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
      across[y * 8 + u] = (a + s * h) * WAVE[k] + (b + s * g) * WAVE[k + 1] + (c + s * f) * WAVE[k + 2] + (d + s * e) * WAVE[k + 3];
    }
  }
  for (let u = 0; u < 8; u++) {
    const a = across[u], b = across[8 + u], c = across[16 + u], d = across[24 + u];
    const e = across[32 + u], f = across[40 + u], g = across[48 + u], h = across[56 + u];
    for (let v = 0; v < 8; v++) {
      const k = v * 8, s = v & 1 ? -1 : 1;
      out[to + k + u] = (a + s * h) * WAVE[k] + (b + s * g) * WAVE[k + 1] + (c + s * f) * WAVE[k + 2] + (d + s * e) * WAVE[k + 3];
    }
  }
  return out;
}

const even = new Float32Array(4), odd = new Float32Array(4);
/** Add up patterns to get a square of 64 numbers back. Skips the zeros, which are most of them. */
export function addPatterns(amounts, plane = new Float32Array(64), w = 8, to = 0) {
  let used = 0;
  // Half of each wave gives the other half, as in amountsOf. First across...
  for (let v = 0, i = 0; v < 8; v++) {
    even.fill(0); odd.fill(0);
    for (let u = 0; u < 8; u++, i++) {
      const a = amounts[i];
      if (!a) continue;
      used |= 1 << v;
      const sum = u & 1 ? odd : even, k = u * 8;
      sum[0] += a * WAVE[k]; sum[1] += a * WAVE[k + 1]; sum[2] += a * WAVE[k + 2]; sum[3] += a * WAVE[k + 3];
    }
    if (!(used >> v & 1)) continue;
    for (let x = 0; x < 4; x++) { across[v * 8 + x] = even[x] + odd[x]; across[v * 8 + 7 - x] = even[x] - odd[x]; }
  }
  // ...and then down.
  for (let x = 0; x < 8; x++) {
    let e0 = 128, e1 = 128, e2 = 128, e3 = 128, o0 = 0, o1 = 0, o2 = 0, o3 = 0;
    for (let v = 0; used >> v; v++) {
      if (!(used >> v & 1)) continue;
      const a = across[v * 8 + x], k = v * 8;
      if (v & 1) { o0 += a * WAVE[k]; o1 += a * WAVE[k + 1]; o2 += a * WAVE[k + 2]; o3 += a * WAVE[k + 3]; }
      else { e0 += a * WAVE[k]; e1 += a * WAVE[k + 1]; e2 += a * WAVE[k + 2]; e3 += a * WAVE[k + 3]; }
    }
    const at = to + x;
    plane[at] = e0 + o0; plane[at + w] = e1 + o1; plane[at + 2 * w] = e2 + o2; plane[at + 3 * w] = e3 + o3;
    plane[at + 4 * w] = e3 - o3; plane[at + 5 * w] = e2 - o2; plane[at + 6 * w] = e1 - o1; plane[at + 7 * w] = e0 - o0;
  }
  return plane;
}

/** A picture as amounts of patterns. With `halfColour`, colour is kept at half the width and height, as in most JPEGs. */
export function analyse(picture, halfColour = true) {
  const { w, h } = picture, unit = halfColour ? 16 : 8;
  const planes = toPlanes(picture).map((plane, k) => {
    // Whole squares only, so planes can be a little bigger than the picture.
    const by = halfColour && k ? 2 : 1, wide = Math.ceil(w / unit) * unit / by, high = Math.ceil(h / unit) * unit / by;
    const samples = shrink(plane, w, h, by, wide, high), amounts = new Float32Array(wide * high);
    for (let y = 0, to = 0; y < high; y += 8) for (let x = 0; x < wide; x += 8, to += 64) amountsOf(samples, wide, y * wide + x, amounts, to);
    return { w: wide, h: high, cols: wide / 8, amounts };
  });
  return { w, h, halfColour, planes };
}

/** What a quality from 1 to 100 divides each pattern's amount by: for brightness, then for colour. The scale is libjpeg's. */
export function divisors(quality) {
  const scale = quality < 50 ? 5000 / quality : 200 - quality * 2;
  return STANDARD_DIVISORS.map(list => {
    const out = new Uint8Array(64);
    list.forEach((v, i) => { out[ZIGZAG[i]] = Math.min(255, Math.max(1, Math.floor((v * scale + 50) / 100))); });
    return out;
  });
}

/**
 * Round the amounts, and pack them into a file. Returns:
 *   file     the bytes of the .jpg
 *   divide   what the amounts were divided by, for brightness and for colour
 *   rounded  the rounded amounts, with a list for each plane
 *   last     for each plane, and each square in it, the place in the zigzag of its last number that isn't 0
 *   start    where the packed numbers begin in the file
 * Options:
 *   restart  put a marker after each row of squares, so that a damaged file can recover
 *   pack     false to stop after rounding, and make no file
 *   done     the results of stopping there, to carry on from
 *   onPiece  hears about each piece that's packed: { plane, square (where it starts in the plane's list), place (in the
 *            zigzag, of the first number it covers), zeros (skipped), value (null if the rest are all 0), code, codeBits,
 *            valueBits, byte (where it begins in the file) }
 */
export function squeeze({ w, h, halfColour, planes }, quality, { restart = false, pack = true, done, onPiece } = {}) {
  const divide = divisors(quality);
  const last = done?.last ?? planes.map(({ amounts }) => new Uint8Array(amounts.length / 64));
  const rounded = done?.rounded ?? planes.map(({ amounts }, k) => {
    const by = divide[k ? 1 : 0], out = new Int16Array(amounts.length), halfWay = Float32Array.from(by, v => v / 2);
    for (let i = 0; i < out.length; i++) {
      const amount = amounts[i], pattern = i & 63, square = i >> 6;
      if (amount < halfWay[pattern] && amount > -halfWay[pattern]) continue;  // it rounds to 0, as most do, and it's 0 already
      const v = amount / by[pattern];
      // The format has no room for more than 1023, which only quality 100 gets near.
      out[i] = Math.max(-1023, Math.min(1023, v < 0 ? -Math.floor(0.5 - v) : Math.floor(v + 0.5)));
      last[k][square] = Math.max(last[k][square], ZIGZAG_PLACE[pattern]);
    }
    return out;
  });
  if (!pack) return { divide, rounded, last };

  let out = new Uint8Array(4096 + w * h), end = 0;  // `end` is where the next byte goes
  const writeSegment = (marker, bytes) => {
    const length = bytes.length + 2;
    out.set([0xff, marker, length >> 8, length & 255, ...bytes], end);
    end += length + 2;
  };
  out.set([0xff, 0xd8]);  // start of image
  end = 2;
  writeSegment(0xe0, [0x4a, 0x46, 0x49, 0x46, 0, 1, 1, 0, 0, 1, 0, 1, 0, 0]);  // "JFIF"
  divide.forEach((list, k) => writeSegment(0xdb, [k, ...ZIGZAG.map(i => list[i])]));
  writeSegment(0xc0, [8, h >> 8, h & 255, w >> 8, w & 255, 3, 1, halfColour ? 0x22 : 0x11, 0, 2, 0x11, 1, 3, 0x11, 1]);  // the size
  for (const { id, table } of HUFFMAN) writeSegment(0xc4, [id, ...table]);
  if (restart) writeSegment(0xdd, [0, planes[1].cols]);
  writeSegment(0xda, [3, 1, 0, 2, 0x11, 3, 0x11, 0, 63, 0]);  // the packed numbers come next

  const start = end;
  let waiting = 0, waitingBits = 0;  // bits that don't fill a byte yet
  const writeBits = (value, length) => {
    waiting = (waiting << length) | value;  // never more than 7 + 16 bits
    for (waitingBits += length; waitingBits >= 8; waitingBits -= 8) {
      const byte = (waiting >> (waitingBits - 8)) & 255;
      out[end++] = byte;
      if (byte === 255) out[end++] = 0;  // so that it can't be mistaken for a marker
    }
    waiting &= (1 << waitingBits) - 1;
  };
  const fillByte = () => { if (waitingBits) writeBits((1 << (8 - waitingBits)) - 1, 8 - waitingBits); };
  const bitsIn = v => 32 - Math.clz32(Math.abs(v));
  const shadeBefore = [0, 0, 0];  // the first number of the last square, for each plane

  const writeSquare = (plane, square) => {
    const list = rounded[plane], lastPlace = last[plane][square >> 6];
    const firstCodes = HUFFMAN[plane ? 2 : 0], otherCodes = HUFFMAN[plane ? 3 : 1];
    const writePiece = (codes, symbol, place, zeros, value) => {
      const code = codes.code[symbol], codeBits = codes.length[symbol], valueBits = symbol & 15;
      onPiece?.({ plane, square, place, zeros, value, code, codeBits, valueBits, byte: end });
      writeBits(code, codeBits);
      if (valueBits) writeBits(value < 0 ? value + (1 << valueBits) - 1 : value, valueBits);
    };
    const change = list[square] - shadeBefore[plane];
    shadeBefore[plane] = list[square];
    writePiece(firstCodes, bitsIn(change), 0, 0, change);
    let zeros = 0;
    for (let place = 1; place <= lastPlace; place++) {
      const value = list[square + ZIGZAG[place]];
      if (!value) { zeros++; continue; }
      for (; zeros > 15; zeros -= 16) writePiece(otherCodes, 0xf0, place - zeros, 16, 0);
      writePiece(otherCodes, zeros << 4 | bitsIn(value), place - zeros, zeros, value);
      zeros = 0;
    }
    if (lastPlace < 63) writePiece(otherCodes, 0, lastPlace + 1, 63 - lastPlace, null);
  };

  // With colour at half size, each colour square goes with four of brightness: two across, and two down.
  const [light, colour] = planes, each = halfColour ? 2 : 1;
  for (let row = 0; row < colour.h / 8; row++) {
    if (restart && row) {
      fillByte();
      out[end++] = 0xff;
      out[end++] = 0xd0 | (row - 1 & 7);
      shadeBefore.fill(0);
    }
    for (let col = 0; col < colour.cols; col++) {
      if (end + 6000 > out.length) { const more = new Uint8Array(out.length * 2); more.set(out); out = more; }
      for (let v = 0; v < each; v++) for (let u = 0; u < each; u++) writeSquare(0, ((row * each + v) * light.cols + col * each + u) * 64);
      writeSquare(1, (row * colour.cols + col) * 64);
      writeSquare(2, (row * colour.cols + col) * 64);
    }
  }
  fillByte();
  out.set([0xff, 0xd9], end);  // end of image
  return { file: out.slice(0, end + 2), divide, rounded, last, start };
}

/**
 * Open one of our own files, even if it's damaged: [analysis, squeezed], ready for `rebuild`. It only reads what `squeeze`
 * writes, and expects the headers to be intact. Like libjpeg, it takes a code that means nothing as a zero, and carries on.
 */
export function openJpeg(file) {
  const divide = [], codes = {};
  let next = 2, w, h, halfColour, restartEvery = Infinity;  // `next` is the next byte to read
  for (let marker = 0; marker !== 0xda;) {
    marker = file[next + 1];
    const length = file[next + 2] << 8 | file[next + 3], body = file.subarray(next + 4, next + 2 + length);
    if (marker === 0xdb) { divide[body[0]] = new Uint8Array(64); ZIGZAG.forEach((at, i) => (divide[body[0]][at] = body[i + 1])); }
    if (marker === 0xc0) { h = body[1] << 8 | body[2]; w = body[3] << 8 | body[4]; halfColour = body[7] === 0x22; }
    if (marker === 0xdd) restartEvery = body[0] << 8 | body[1];
    if (marker === 0xc4) {
      const meanings = codes[body[0]] = new Int16Array(1 << 17).fill(-1);  // a 1, then the code, gives what it means
      for (let bits = 1, code = 0, at = 17; bits <= 16; bits++, code <<= 1) {
        for (let k = 0; k < body[bits]; k++) meanings[1 << bits | code++] = body[at++];
      }
    }
    next += 2 + length;
  }
  const unit = halfColour ? 16 : 8, across = Math.ceil(w / unit), down = Math.ceil(h / unit), each = halfColour ? 2 : 1;
  const planes = [each, 1, 1].map(n => ({ w: across * n * 8, h: down * n * 8, cols: across * n }));
  const rounded = planes.map(plane => new Int16Array(plane.w * plane.h));

  let byte = 0, bitsLeft = 0;
  const readBit = () => {
    if (!bitsLeft) {
      if (next >= file.length || (file[next] === 255 && file[next + 1])) return 0;  // a marker: nothing more to read
      byte = file[next];
      next += byte === 255 ? 2 : 1;
      bitsLeft = 8;
    }
    return byte >> --bitsLeft & 1;
  };
  const readSymbol = meanings => {
    for (let code = 1, n = 0; n < 16; n++) { code = code << 1 | readBit(); if (meanings[code] >= 0) return meanings[code]; }
    return 0;
  };
  const readNumber = bits => {
    let v = 0;
    for (let i = 0; i < bits; i++) v = v << 1 | readBit();
    return bits && v < 1 << (bits - 1) ? v - (1 << bits) + 1 : v;
  };
  const shadeBefore = [0, 0, 0];
  const readSquare = (plane, square) => {
    const list = rounded[plane], table = plane ? 1 : 0;
    shadeBefore[plane] += readNumber(readSymbol(codes[table]) & 15);
    list[square] = shadeBefore[plane];
    for (let place = 1; place < 64; place++) {
      const symbol = readSymbol(codes[16 | table]), bits = symbol & 15;
      if (!bits && symbol !== 0xf0) break;
      place += symbol >> 4;
      const value = readNumber(bits);
      if (place < 64) list[square + ZIGZAG[place]] = value;
    }
  };
  for (let n = 0; n < across * down; n++) {
    if (n && n % restartEvery === 0) {
      // Find the marker for this row. Any that damage has hidden are passed over, and their row is lost.
      const wanted = 0xd0 | (n / restartEvery - 1 & 7);
      let at = next;
      while (at < file.length - 1 && !(file[at] === 255 && file[at + 1] >= 0xd0 && file[at + 1] <= 0xd9)) at++;
      if (file[at + 1] === wanted) next = at + 2;
      bitsLeft = 0;
      shadeBefore.fill(0);
    }
    const col = n % across, row = Math.floor(n / across);
    for (let v = 0; v < each; v++) for (let u = 0; u < each; u++) readSquare(0, ((row * each + v) * planes[0].cols + col * each + u) * 64);
    readSquare(1, n * 64);
    readSquare(2, n * 64);
  }
  return [{ w, h, halfColour, planes }, { rounded, divide }];
}

const spare = [];  // memory for the planes, kept for next time, as making it afresh takes longer than filling it
/** The picture that comes out. `keep` leaves out all but the first few patterns. `last` is only there to save time. */
export function rebuild({ w, h, halfColour, planes }, { rounded, divide, last }, keep = 64) {
  const amounts = new Float32Array(64);
  const [light, blue, red] = planes.map(({ w: wide, cols }, k) => {
    const list = rounded[k], by = divide[k ? 1 : 0];
    if (spare[k]?.length !== list.length) spare[k] = new Float32Array(list.length);
    const plane = spare[k];
    for (let n = 0; n < list.length / 64; n++) {
      const count = Math.min(keep, (last?.[k][n] ?? 63) + 1), square = n * 64, corner = Math.floor(n / cols) * 8 * wide + (n % cols) * 8;
      if (count === 1) {  // one flat shade, rounded as libjpeg does
        const shade = Math.max(0, Math.min(255, Math.floor(128.5 + list[square] * by[0] / 8)));
        for (let y = 0, at = corner; y < 8; y++, at += wide) for (let x = at; x < at + 8; x++) plane[x] = shade;
        continue;
      }
      for (let place = 0; place < count; place++) { const at = ZIGZAG[place]; amounts[at] = list[square + at] * by[at]; }
      addPatterns(amounts, plane, wide, corner);
      for (let place = 0; place < count; place++) amounts[ZIGZAG[place]] = 0;
      // Rounding can overshoot.
      for (let y = 0, at = corner; y < 8; y++, at += wide) {
        for (let x = at; x < at + 8; x++) if (plane[x] < 0) plane[x] = 0; else if (plane[x] > 255) plane[x] = 255;
      }
    }
    return plane;
  });
  if (!halfColour) return fromPlanes(w, h, [light, blue, red], planes[0].w);

  // Colour at half size is blended, a row at a time: each pixel is three parts the nearest colour and one part the next.
  const data = new Uint8ClampedArray(w * h * 4), { w: wide } = planes[0], { w: cols, h: rows } = planes[1];
  const blueRow = new Float32Array(cols), redRow = new Float32Array(cols);
  for (let y = 0, at = 0; y < h; y++) {
    const near = (y >> 1) * cols, next = Math.max(0, Math.min(rows - 1, (y >> 1) + (y & 1 ? 1 : -1))) * cols;
    for (let x = 0; x < cols; x++) {
      blueRow[x] = blue[near + x] * 0.75 + blue[next + x] * 0.25 - 128;
      redRow[x] = red[near + x] * 0.75 + red[next + x] * 0.25 - 128;
    }
    for (let x = 0, i = y * wide; x < w; x++, i++, at += 4) {
      const col = x >> 1, beside = Math.max(0, Math.min(cols - 1, col + (x & 1 ? 1 : -1)));
      const shade = light[i], cb = blueRow[col] * 0.75 + blueRow[beside] * 0.25, cr = redRow[col] * 0.75 + redRow[beside] * 0.25;
      data[at] = shade + 1.402 * cr;
      data[at + 1] = shade - 0.344136 * cb - 0.714136 * cr;
      data[at + 2] = shade + 1.772 * cb;
      data[at + 3] = 255;
    }
  }
  return { w, h, data };
}
