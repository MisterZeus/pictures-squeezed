// Makes JPEGs of the reader's picture on another thread, so that a big one doesn't freeze the page.

import { analyse, rebuild, squeeze } from "./jpeg.js";

let picture, analysis, was;
self.onmessage = ({ data: job }) => {
  if (job.picture) { picture = job.picture; was = null; }
  if (was !== job.full) { analysis = analyse(picture, !job.full); was = job.full; }
  const squeezed = squeeze(analysis, job.quality), after = rebuild(analysis, squeezed);
  let sum = 0;
  for (let i = 0; i < after.data.length; i++) sum += Math.abs(after.data[i] - picture.data[i]);
  self.postMessage({ file: squeezed.file, after, change: sum / (picture.w * picture.h * 3) }, [squeezed.file.buffer, after.data.buffer]);
};
