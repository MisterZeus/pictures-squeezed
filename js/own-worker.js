// Makes a JPEG of one strip of the reader's picture. Several of these work side by side, so that a big picture is
// quicker, and doesn't freeze the page. A strip comes with some of its neighbours above and below, because colour at
// half size is blended across the edge.

import { analyse, rebuild, squeeze } from "./jpeg.js";

let strip, analysis, was;
self.onmessage = ({ data: job }) => {
  if (job.strip) { strip = job.strip; was = null; }
  if (was !== job.full) { analysis = analyse(strip.picture, !job.full); was = job.full; }
  const { picture, above, h } = strip, { w } = picture;
  const all = squeeze(analysis, job.quality, { pack: false }), { data } = rebuild(analysis, all);
  // Only this strip's own rows go in the file. The numbers are kept row by row, so they're all together.
  const planes = [], ready = { rounded: [], last: [] };
  analysis.planes.forEach((p, k) => {
    const by = k && !job.full ? 2 : 1, unit = job.full ? 8 : 16, high = Math.ceil(h / unit) * unit / by, from = above / by * p.w, to = from + high * p.w;
    planes.push({ ...p, h: high });
    ready.rounded.push(all.rounded[k].subarray(from, to));
    ready.last.push(all.last[k].subarray(from / 64, to / 64));
  });
  const { file, start } = squeeze({ ...analysis, h, planes }, job.quality, { restart: true, ready });
  const after = data.slice(above * w * 4, (above + h) * w * 4), before = picture.data.subarray(above * w * 4), lost = job.lost ? new Uint8ClampedArray(after.length).fill(255) : null;
  let change = 0;
  for (let i = 0; i < after.length; i += 4) change += Math.abs(before[i] - after[i]) + Math.abs(before[i + 1] - after[i + 1]) + Math.abs(before[i + 2] - after[i + 2]);
  if (lost) for (let i = 0; i < after.length; i++) if ((i & 3) < 3) lost[i] = 128 + (before[i] - after[i]) * 4;
  self.postMessage({ file, start, after, lost, change }, [file.buffer, after.buffer, ...(lost ? [lost.buffer] : [])]);
};
