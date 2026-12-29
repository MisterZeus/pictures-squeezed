// Drawing helpers. Every chart asks `prepare` for a cleared canvas at the
// screen's own resolution, measured in CSS pixels. From Quite OK Formats.

export function themeColours(element) {
  const style = getComputedStyle(element);
  const get = name => style.getPropertyValue(`--${name}`).trim();
  return { fg: get("fg"), bg: get("bg"), muted: get("muted"), line: get("line"), faint: get("faint"), accent: get("accent"), font: style.fontFamily };
}

export function prepare(canvas) {
  const dpr = window.devicePixelRatio || 1;
  const w = canvas.clientWidth, h = canvas.clientHeight;
  const cw = Math.max(1, Math.round(w * dpr)), ch = Math.max(1, Math.round(h * dpr));
  if (canvas.width !== cw || canvas.height !== ch) { canvas.width = cw; canvas.height = ch; }
  const ctx = canvas.getContext("2d");
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, w, h);
  return [ctx, w, h];
}

/** A number as text, with commas and a proper minus sign. */
export const numberText = v => v.toLocaleString("en-GB", { maximumFractionDigits: 1 }).replace("-", "\u2212");

/** Pixels as a canvas of their own, ready to be drawn at any size. */
export function bitmap({ w, h, data }) {
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  canvas.getContext("2d").putImageData(new ImageData(data, w, h), 0, 0);
  return canvas;
}

/** Numbers from 0 to 255 as a grey picture. */
export function greyImage(list, w = 8) {
  const data = new Uint8ClampedArray(list.length * 4);
  list.forEach((v, i) => { data[i * 4] = data[i * 4 + 1] = data[i * 4 + 2] = v; data[i * 4 + 3] = 255; });
  return bitmap({ w, h: list.length / w, data });
}

/** Several pictures side by side with a gap between. Each is [image, x, y, w, h], and the last four choose a part of it. */
export function drawSideBySide(canvas, tiles) {
  const [ctx, w, h] = prepare(canvas), gap = 6, wide = (w - gap * (tiles.length - 1)) / tiles.length;
  tiles.forEach(([image, x = 0, y = 0, iw = image.width, ih = image.height], i) => {
    ctx.imageSmoothingEnabled = image.width / tiles.length > 100 && iw === image.width;  // close-ups keep their square pixels
    ctx.drawImage(image, x, y, iw, ih, i * (wide + gap), 0, wide, h);
  });
}

/** An outline that shows on any colour. */
export function drawOutline(ctx, x, y, w, h) {
  ctx.lineWidth = 4;
  ctx.strokeStyle = "#000";
  ctx.strokeRect(x, y, w, h);
  ctx.lineWidth = 2;
  ctx.strokeStyle = "#fff";
  ctx.strokeRect(x, y, w, h);
}

/** Lines on a chart, each { list, colour, dash }, with numbers from low to high up the side. With `markEnd`, a dot shows how far each has got. */
export function drawLines(canvas, theme, sets, count, low, high, markEnd) {
  const [ctx, w, h] = prepare(canvas), left = 34, top = 10, tall = h - 20;
  const x = i => left + 4 + i / (count - 1) * (w - left - 8), y = v => top + (high - v) / (high - low) * tall;
  ctx.font = `12px ${theme.font}`;
  ctx.textAlign = "right";
  ctx.textBaseline = "middle";
  ctx.fillStyle = theme.muted;
  ctx.strokeStyle = theme.line;
  for (const v of [low, (low + high) / 2, high]) {
    ctx.fillText(numberText(Math.round(v)), left - 6, y(v));
    ctx.beginPath(); ctx.moveTo(left, y(v)); ctx.lineTo(w, y(v)); ctx.stroke();
  }
  ctx.lineWidth = 2;
  for (const { list, colour, dash = [] } of sets) {
    ctx.strokeStyle = ctx.fillStyle = colour;
    ctx.setLineDash(dash);
    ctx.beginPath();
    list.forEach((v, i) => ctx.lineTo(x(i), y(v)));
    ctx.stroke();
    if (!markEnd || !list.length) continue;
    ctx.beginPath();
    ctx.arc(x(list.length - 1), y(list.at(-1)), 4, 0, 7);
    ctx.fill();
  }
  ctx.setLineDash([]);
}

/** 64 numbers in a square. shade(v, i) gives the [background, text] of each. A `path` is a line through them, as a list of places. */
export function drawNumbers(canvas, list, font, shade, path) {
  const [ctx, w] = prepare(canvas), cell = w / 8;
  ctx.font = `${Math.min(15, cell * 0.36)}px ${font}`;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  Array.from(list).forEach((v, i) => {
    const x = (i & 7) * cell, y = (i >> 3) * cell, [back] = shade(v, i);
    ctx.fillStyle = back;
    ctx.fillRect(x, y, cell + 0.5, cell + 0.5);
  });
  if (path) {
    ctx.strokeStyle = "#888";
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    for (const i of path) ctx.lineTo(((i & 7) + 0.5) * cell, ((i >> 3) + 0.5) * cell);
    ctx.stroke();
  }
  ctx.lineWidth = 7;
  Array.from(list).forEach((v, i) => {
    const x = ((i & 7) + 0.5) * cell, y = ((i >> 3) + 0.5) * cell, [back, front] = shade(v, i);
    if (path) { ctx.strokeStyle = back; ctx.strokeText(numberText(v), x, y); }  // a gap in the line
    ctx.fillStyle = front;
    ctx.fillText(numberText(v), x, y);
  });
}
