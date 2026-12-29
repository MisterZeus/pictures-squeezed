// Opens QOI files, which is how the photos are stored: nothing lost, and no need to read a canvas.
// From Quite OK Formats, which explains the format.

const HEADER = 14, END = 8, MAGIC = [0x71, 0x6f, 0x69, 0x66];  // "qoif"
const MOST_PIXELS = 4e8;  // the official code's limit

/** Open a QOI file. Throws if it isn't one, or if it stops early. */
export function decode(file) {
  const view = new DataView(file.buffer, file.byteOffset, file.byteLength);
  if (file.length < HEADER + END || MAGIC.some((v, i) => file[i] !== v)) throw new Error("Not a QOI file");
  const w = view.getUint32(4), h = view.getUint32(8), channels = file[12], n = w * h;
  if (!n || n > MOST_PIXELS || (channels !== 3 && channels !== 4) || file[13] > 1) throw new Error("Not a proper QOI file");
  const end = file.length - END;
  if (n > (end - HEADER) * 62) throw new Error("The file stops early");  // before making room for it
  const data = new Uint8ClampedArray(n * 4), seen = new Uint8Array(64 * 4);
  let p = HEADER, run = 0, r = 0, g = 0, b = 0, a = 255;
  for (let at = 0; at < data.length; at += 4) {
    if (run) run--;
    else if (p >= end) throw new Error("The file stops early");
    else {
      const v = file[p++], tag = v >> 6;
      if (v === 0xfe || v === 0xff) {
        r = file[p++]; g = file[p++]; b = file[p++];
        if (v === 0xff) a = file[p++];
      } else if (tag === 0) {
        const s = v * 4;
        r = seen[s]; g = seen[s + 1]; b = seen[s + 2]; a = seen[s + 3];
      } else if (tag === 1) {
        r = (r + (v >> 4 & 3) - 2) & 255; g = (g + (v >> 2 & 3) - 2) & 255; b = (b + (v & 3) - 2) & 255;
      } else if (tag === 2) {
        const dg = (v & 63) - 32, more = file[p++];
        r = (r + dg + (more >> 4) - 8) & 255; g = (g + dg) & 255; b = (b + dg + (more & 15) - 8) & 255;
      } else run = v & 63;
      const s = ((r * 3 + g * 5 + b * 7 + a * 11) % 64) * 4;
      seen[s] = r; seen[s + 1] = g; seen[s + 2] = b; seen[s + 3] = a;
    }
    data[at] = r; data[at + 1] = g; data[at + 2] = b; data[at + 3] = a;
  }
  return { w, h, channels, data };
}
