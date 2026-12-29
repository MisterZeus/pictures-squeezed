// What each section starts with and which controls it shows. To add a section:
// write its prose in index.html and add an entry here.

import { initAbbrTips } from "./abbr-tips.js";
import { keepPlace } from "./address.js";
import { initHero } from "./hero.js";
import { ColourSection, DamageSection, PatternsSection, RoundingSection, SquaresSection } from "./sections.js";

const quality = { kind: "range", key: "quality", label: "Quality", min: 1, max: 100, format: v => `${v}` };
const place = [
  { kind: "range", key: "col", label: "Across", min: 0, max: 59, format: v => `${v + 1}` },
  { kind: "range", key: "row", label: "Down", min: 0, max: 44, format: v => `${v + 1}` },
];
const square = { picture: "tatty", col: 34, row: 21 };

const SECTIONS = {
  damage: {
    type: DamageSection,
    layout: [
      { chart: "picture", label: "The picture as a JPEG, with a small part marked" },
      { spots: true },
      { controls: [quality] },
      { chart: "close", type: "two", names: ["Original", "JPEG"], label: "The marked part, much larger, before and after" },
    ],
    readout: [["raw", "Plain"], ["jpeg", "As a JPEG"], ["ratio", "Smaller by"]],
    state: { picture: "tatty", quality: 15, x: 0.582, y: 0.467 },
  },
  colour: {
    type: ColourSection,
    layout: [
      { chart: "picture", label: "The picture, with its colour or its brightness blurred" },
      { buttons: { colour: "Blur the colour", light: "Blur the brightness" }, key: "what" },
      { controls: [{ kind: "range", key: "by", label: "Blur", min: 0, max: 4, toSlider: Math.log2, fromSlider: v => 2 ** v, format: v => (v > 1 ? `${v} × ${v}` : "None") }] },
      { chart: "planes", type: "small", names: ["Brightness", "Blueness", "Redness"], label: "The three parts that make up the picture" },
    ],
    readout: [["light", "Brightness"], ["colour", "Colour"], ["kept", "Numbers left to store"]],
    state: { picture: "tatty", by: 4, what: "colour" },
  },
  squares: {
    type: SquaresSection,
    layout: [
      { chart: "picture", label: "The picture, with one little square marked" },
      { spots: true },
      { controls: place },
      { chart: "square", type: "square", label: "The brightness of the 64 pixels in the marked square", caption: "The marked square, with the brightness of each pixel." },
    ],
    readout: [["which", "Square"], ["range", "Brightness"], ["kind", "This one is"]],
    state: square,
  },
  patterns: {
    type: PatternsSection,
    layout: [
      { chart: "picture", label: "The picture, built from the patterns used so far, with one square marked" },
      { spots: true },
      { chart: "build", type: "three", names: ["The square", "Adding this", "So far"], label: "The original square, the newest pattern in its real amount, and the square built so far" },
      { controls: [{ kind: "range", key: "count", label: "Patterns", min: 0, max: 64, format: v => `${v}` }] },
      { chart: "patterns", type: "square", label: "The 64 patterns, from flat at the top left to very fine at the bottom right. Those not used yet are faded", caption: "The 64 patterns. Tap one to add everything up to it." },
      { buttons: { plain: "The patterns", amount: "This square's amounts" }, key: "look" },
    ],
    readout: [["count", "Patterns used"], ["amount", "Amount of the newest"], ["off", "Average miss"]],
    state: { ...square, count: 3, look: "plain" },
  },
  rounding: {
    type: RoundingSection,
    layout: [
      { chart: "picture", label: "The picture as a JPEG, or what was lost" },
      { buttons: { jpeg: "The JPEG", lost: "What was lost" }, key: "view" },
      { controls: [quality] },
      { chart: "trio", type: "three", names: ["Before", "After", "Lost"], label: "The marked square before and after rounding, and the difference" },
      { chart: "amounts", type: "square", label: "The 64 amounts in the marked square: exact, what they're divided by, or rounded" },
      { buttons: { exact: "Exact", divide: "Divide by", rounded: "Rounded" }, key: "list" },
    ],
    readout: [["here", "Zeros in this square"], ["all", "Zeros in the picture"], ["jpeg", "File"]],
    state: { ...square, quality: 30, view: "jpeg", list: "rounded" },
  },
};

initHero(document.querySelector(".hero"));
for (const root of document.querySelectorAll(".demo")) {
  const config = SECTIONS[root.dataset.section];
  new config.type(root, config);
}
keepPlace();
initAbbrTips({ focusable: ".text abbr" });
