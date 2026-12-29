// A short tune, worked out in code, and two ways to squeeze it with cosine waves: in separate pieces, as JPEG does
// with its squares, and in overlapping ones, as Opus does with music. No DOM, no dependencies.

export const RATE = 16000, SECONDS = 4, PIECE = 256;  // a piece is 16 thousandths of a second

/** Soft plucked notes over a slow bass, from -1 to 1. */
export function tune() {
  const x = new Float32Array(RATE * SECONDS), notes = [392, 494, 587, 784, 659, 587, 494, 440, 392, 440, 494, 587, 494, 440, 392, 392];
  const add = (from, pitch, long, loud, fade) => {
    for (let i = 0; i < long * RATE && from + i < x.length; i++) {
      const t = i / RATE, turn = 2 * Math.PI * pitch * t;
      const level = loud * Math.min(1, t * 100) * Math.min(1, (long - t) * 50) * Math.exp(-t * fade);  // no clicks at either end
      x[from + i] += level * (Math.sin(turn) + 0.35 * Math.sin(2 * turn) + 0.12 * Math.sin(3 * turn));
    }
  };
  notes.forEach((pitch, i) => add(Math.round(i * RATE / 4), pitch, Math.min(1, (notes.length - i) / 4), 0.3, 4));
  [196, 147, 131, 196].forEach((pitch, i) => add(i * RATE, pitch, 1, 0.22, 0.7));
  return x;
}

const waveTables = {};
/**
 * Cut a sound into pieces, turn each into amounts of 256 cosine waves, round those to multiples of `step`, and put it all
 * back together: { sound, zeros }. With `overlap`, each piece is twice as long, and fades in over the end of the last one.
 * Then the amounts are no more than before, but the joins are gone (the MDCT, with the usual sine-shaped fade).
 */
export function squeezeSound(x, step, overlap) {
  const n = PIECE, long = overlap ? n * 2 : n, out = new Float32Array(x.length + n * 2);
  const waves = waveTables[long] ??= Float32Array.from({ length: n * long }, (_, i) => {
    const k = Math.floor(i / long), t = i % long;
    return overlap ? Math.sqrt(2 / n) * Math.sin(Math.PI * (t + 0.5) / long) * Math.cos(Math.PI / n * (t + 0.5 + n / 2) * (k + 0.5))
      : Math.sqrt((k ? 2 : 1) / n) * Math.cos(Math.PI / n * (t + 0.5) * k);
  });
  let zeros = 0, all = 0;
  // Overlapping pieces start one early, so that every sample is in two of them.
  for (let from = overlap ? -n : 0; from < x.length; from += n) {
    for (let k = 0; k < n; k++) {
      let sum = 0;
      for (let t = Math.max(0, -from), end = Math.min(long, x.length - from); t < end; t++) sum += x[from + t] * waves[k * long + t];
      const amount = Math.round(sum / step) * step;
      all++;
      if (!amount) { zeros++; continue; }
      for (let t = Math.max(0, -from); t < long; t++) out[from + t] += amount * waves[k * long + t];
    }
  }
  return { sound: out.slice(0, x.length), zeros: zeros / all };
}
