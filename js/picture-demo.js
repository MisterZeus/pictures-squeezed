// PictureDemo: what every section shares. It loads the picture, cuts it into patterns, and lays out the charts,
// buttons, controls and readout. Cut down from Quite OK Formats.
//
// A subclass fills in `show(made, c)`, where `made` is { name, picture, image, analysis }.

import { bitmap, colours } from "./charts.js";
import { Demo } from "./demo.js";
import { analyse } from "./jpeg.js";
import { getPicture, PICTURES } from "./pictures.js";

const GETTING = "Getting the picture…", LOST = "The picture didn't arrive. Check your connection, then choose it again.";
const cache = new Map();

export const size = v => (v < 1e4 ? `${v.toLocaleString("en-GB")} bytes` : `${(v / 1000).toFixed(v < 1e5 ? 1 : 0)} kB`.replace(/^(\d+)(\d{3}) kB$/, (_, a, b) => `${a}.${b[0]} MB`));

/** A picture, ready to use. Each is made ready once, and shared by every section. */
export function getMade(name) {
  if (!cache.has(name)) {
    const job = getPicture(name).then(picture => ({ name, picture, image: bitmap(picture), analysis: analyse(picture) }));
    job.catch(() => cache.delete(name));
    cache.set(name, job);
  }
  return cache.get(name);
}

export class PictureDemo extends Demo {
  build(stage) {
    // `layout` is a list, from top to bottom. An entry with a `chart` is one, `buttons` choose a value for a key of
    // the state, `spots` are places to jump to, `controls` are the sliders and menus, and `html` is anything else.
    const { layout, readout } = this.config;
    stage.innerHTML = layout.map(part => part.chart ? `
      <figure class="chart ${part.type ?? "picture"}">${part.names ? `<div class="names">${part.names.map(n => `<span>${n}</span>`).join("")}</div>` : ""}
        <div class="canvas-wrap"><canvas data-chart="${part.chart}" role="img" aria-label="${part.label}"></canvas></div>
        ${part.caption ? `<figcaption>${part.caption}</figcaption>` : ""}</figure>`
      : part.buttons ? `<div class="versions" role="group" aria-label="Show">${Object.entries(part.buttons).map(([k, v]) => `<button type="button" data-key="${part.key}" data-value="${k}">${v}</button>`).join("")}</div>`
      : part.spots ? `<div class="canvas-actions spots" role="group" aria-label="Places to look"></div>`
      : part.html ?? `<div class="controls"></div>`).join("") + `
      <p class="note" role="status"></p>
      <div class="readout"><dl>${readout.map(([key, label]) => `<dt>${label}</dt><dd data-out="${key}"></dd>`).join("")}</dl><div class="actions"></div></div>`;
    const choose = { kind: "select", key: "picture", label: "Picture", options: Object.entries(PICTURES).map(([k, p]) => [k, p.label]) };
    this.buildControls([...(this.state.picture ? [choose] : []), ...layout.find(part => part.controls).controls]);
    this.buildReset();
    this.choices = [...stage.querySelectorAll("[data-key]")];
    for (const b of this.choices) b.addEventListener("click", () => { this.state[b.dataset.key] = b.dataset.value; this.changed(b.dataset.key); });
    this.ready();
  }

  fetchMade(name) { return getMade(name); }

  /** The page parts are in place: listen for taps and add buttons here. */
  ready() {}

  chart(name) { return this.$(`[data-chart=${name}]`); }

  /** The reader has chosen a place, given as shares of the width and height. */
  go() {}

  /** Tapping or dragging on a chart chooses a place on it. */
  onPoint(name, f = (x, y) => this.go(x, y)) {
    const canvas = this.chart(name);
    canvas.classList.add("touchable");
    const point = e => {
      const box = canvas.getBoundingClientRect(), keep = v => Math.min(0.9999, Math.max(0, v));
      f(keep((e.clientX - box.left) / box.width), keep((e.clientY - box.top) / box.height));
      this.sync();
    };
    canvas.addEventListener("click", point);
    canvas.addEventListener("pointermove", e => { if (e.buttons && e.pointerType === "mouse") point(e); });
  }

  async draw() {
    const name = this.state.picture;
    if (this.made?.name !== name) {
      const note = this.$(".note"), wait = setTimeout(() => (note.textContent = GETTING), 300);
      try {
        const made = await this.fetchMade(name);
        if (this.state.picture !== name) return;  // the reader has moved on
        this.made = made;
        note.textContent = "";
      } catch (e) {
        console.error(e);
        if (this.state.picture === name) note.textContent = LOST;
        return;
      } finally { clearTimeout(wait); }
      const spots = this.$(".spots");
      if (spots) {
        spots.replaceChildren();
        for (const [label, [x, y]] of Object.entries(PICTURES[name].spots)) this.button(spots, label, () => { this.go(x, y); this.sync(); });
      }
    }
    for (const b of this.choices) b.setAttribute("aria-pressed", b.dataset.value === this.state[b.dataset.key]);
    this.show(this.made, colours(this.stage));
  }
}
