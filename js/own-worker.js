// Makes a JPEG of one strip of the reader's picture. Several of these work side by side, so that a big picture is
// quicker, and doesn't freeze the page. A strip comes with some of its neighbours above and below, because colour at
// half size is blended across the edge.

import { analyse, rebuild, squeeze } from "./jpeg.js";

let strip, analysis, analysedInFull;
self.onmessage = ({ data: job }) => {
  if (job.strip) { strip = job.strip; analysis = null; }
  if (!analysis || analysedInFull !== job.full) { analysis = analyse(strip.picture, !job.full); analysedInFull = job.full; }
  const { picture, above, h } = strip, { w } = picture;
  const everything = squeeze(analysis, job.quality, { pack: false }), { data } = rebuild(analysis, everything);

  // Only this strip's own rows go in the file. The numbers are kept row by row, so they're all together.
  const planes = [], done = { rounded: [], last: [] }, unit = job.full ? 8 : 16;
  analysis.planes.forEach((plane, k) => {
    const by = k && !job.full ? 2 : 1, high = Math.ceil(h / unit) * unit / by, from = above / by * plane.w, to = from + high * plane.w;
    planes.push({ ...plane, h: high });
    done.rounded.push(everything.rounded[k].subarray(from, to));
    done.last.push(everything.last[k].subarray(from / 64, to / 64));
  });
  const { file, start } = squeeze({ ...analysis, h, planes }, job.quality, { restart: true, done });

  const before = picture.data.subarray(above * w * 4), after = data.slice(above * w * 4, (above + h) * w * 4);
  let change = 0;
  for (let i = 0; i < after.length; i += 4) {
    change += Math.abs(before[i] - after[i]) + Math.abs(before[i + 1] - after[i + 1]) + Math.abs(before[i + 2] - after[i + 2]);
  }
  let lost = null;
  if (job.lost) {
    lost = new Uint8ClampedArray(after.length).fill(255);
    for (let i = 0; i < after.length; i++) if ((i & 3) < 3) lost[i] = 128 + (before[i] - after[i]) * 4;
  }
  self.postMessage({ file, start, after, lost, change }, [file.buffer, after.buffer, ...(lost ? [lost.buffer] : [])]);
};
