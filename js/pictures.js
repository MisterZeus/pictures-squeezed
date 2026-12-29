// The pictures. The drawn one is worked out pixel by pixel, and the others are QOI files that our own decoder
// opens. Nothing is ever read back from a canvas: some browsers slightly change what a page reads, to stop it
// being used to track people. `spots` are places worth a look, as shares of the width and height.

import { decode } from "./qoi.js";

export const PICTURES = {
  tatty: {
    label: "Tatty the cat", file: "photos/tatty.qoi",
    spots: { Eye: [0.582, 0.467], Whiskers: [0.65, 0.703], Bib: [0.494, 0.806], Sofa: [0.13, 0.392] },
  },
  list: {
    label: "Shopping list", file: "photos/list.qoi",
    spots: { Writing: [0.17, 0.27], Tick: [0.065, 0.26], "Red writing": [0.2, 0.505], Paper: [0.8, 0.4] },
  },
  landscape: {
    label: "Drawn landscape", make: () => landscape(480, 360),
    spots: { Roof: [0.68, 0.53], Sun: [0.19, 0.22], Hills: [0.4, 0.62], Sky: [0.5, 0.09] },
  },
};

const cache = new Map();

/** One of PICTURES, as { w, h, data }. */
export function getPicture(name) {
  if (!cache.has(name)) {
    const { make, file } = PICTURES[name];
    const job = make ? Promise.resolve().then(make) : fetch(file).then(async r => {
      if (!r.ok) throw new Error(`${file}: ${r.status}`);
      return decode(new Uint8Array(await r.arrayBuffer()));
    });
    job.catch(() => cache.delete(name));  // let a failed download be tried again
    cache.set(name, job);
  }
  return cache.get(name);
}

/** Make a picture from a function that gives [red, green, blue] for each pixel. */
function paint(w, h, f) {
  const data = new Uint8ClampedArray(w * h * 4);
  for (let y = 0, i = 0; y < h; y++) {
    for (let x = 0; x < w; x++, i += 4) {
      const [r, g, b] = f(x, y);
      data[i] = r; data[i + 1] = g; data[i + 2] = b; data[i + 3] = 255;
    }
  }
  return { w, h, data };
}

/** Flat sky, a sun, two hills and a house. The near hill's shade changes gently from side to side. */
export function landscape(w, h) {
  const sky = [[112, 176, 222], [146, 196, 228], [188, 217, 230], [240, 222, 190]];
  return paint(w, h, (px, py) => {
    const x = (px + 0.5) / w * 4 / 3, y = (py + 0.5) / h;  // y runs from 0 to 1, and x from 0 to 1.33
    const near = 0.76 + 0.05 * Math.sin(x * 4 + 0.6), far = 0.58 + 0.09 * Math.sin(x * 5.2 + 2);
    if (x > 0.84 && x < 1.1 && y > 0.6 && y < 0.8) {  // the house
      if (x > 0.94 && x < 1 && y > 0.69) return [92, 58, 44];
      if (((x > 0.87 && x < 0.915) || (x > 1.025 && x < 1.07)) && y > 0.65 && y < 0.72) return [255, 226, 130];
      return [236, 228, 214];
    }
    if (y > 0.47 && y <= 0.6 && Math.abs(x - 0.97) < (y - 0.47) * 1.25) return [186, 74, 58];
    if (y > near) {
      const s = Math.round(7 * Math.sin(x * 9) + 26 * (y - near));
      return [92 + s, 148 + s, 74 + s];
    }
    if (y > far) return [70, 122, 104];
    if ((x - 0.36) ** 2 + (y - 0.27) ** 2 < 0.0121) return [255, 206, 84];
    return sky[Math.min(3, Math.floor(y / 0.17))];
  });
}
