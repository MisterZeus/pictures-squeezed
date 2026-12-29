// The header: a small landscape arrives as JPEG's patterns do, broad ones first, so big flat squares turn into
// a picture. It plays once, in about four seconds; Replay runs it again. Readers who ask for reduced motion get
// the finished picture.

import { bitmap, prepare } from "./charts.js";
import { analyse, rebuild, squeeze } from "./jpeg.js";
import { landscape } from "./pictures.js";

const KEEP = [1, 2, 3, 4, 6, 10, 15, 21, 28, 36, 45, 64], EACH = 330;

export function initHero(hero) {
  const canvas = hero.querySelector(".hero-picture");  // in the page already, so that nothing moves when this arrives
  const button = document.createElement("button");
  button.type = "button";
  button.className = "hero-pause";
  button.textContent = "Replay";
  button.setAttribute("aria-label", "Replay the title animation");
  hero.append(button);
  const still = matchMedia("(prefers-reduced-motion: reduce)");
  const analysis = analyse(landscape(160, 120), false), squeezed = squeeze(analysis, 90), frames = [];
  let step, timer;

  function draw() {
    const [ctx, w, h] = prepare(canvas);
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(frames[step] ??= bitmap(rebuild(analysis, squeezed, KEEP[step])), 0, 0, w, h);
  }
  function run() {
    clearInterval(timer);
    button.hidden = still.matches;
    step = still.matches ? KEEP.length - 1 : 0;
    draw();
    if (!still.matches) timer = setInterval(() => { step++; draw(); if (step === KEEP.length - 1) clearInterval(timer); }, EACH);
  }
  button.addEventListener("click", run);
  run();
  new ResizeObserver(draw).observe(canvas);
  still.addEventListener("change", run);
}
