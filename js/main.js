// What each section starts with and which controls it shows. To add a section:
// write its prose in index.html and add an entry here.

import { initAbbrTips } from "./abbr-tips.js";
import { keepPlace } from "./address.js";
import { initHero } from "./hero.js";
import { AgainstSection, HearSection, OwnSection, ROUGH_NAMES } from "./last-sections.js";
import { AgainSection, BrokenSection, CostSection, PackingSection, WritingSection } from "./more-sections.js";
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
      { controls: [{
        kind: "range", key: "by", label: "Blur", min: 0, max: 4, toSlider: Math.log2, fromSlider: v => 2 ** v,
        format: v => (v > 1 ? `${v} × ${v}` : "None"),
      }] },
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
      {
        chart: "square", type: "square",
        label: "The brightness of the 64 pixels in the marked square",
        caption: "The marked square, with the brightness of each pixel.",
      },
    ],
    readout: [["which", "Square"], ["range", "Brightness"], ["kind", "This one is"]],
    state: square,
  },
  patterns: {
    type: PatternsSection,
    layout: [
      { chart: "picture", label: "The picture, built from the patterns used so far, with one square marked" },
      { spots: true },
      {
        chart: "build", type: "three", names: ["The square", "Adding this", "So far"],
        label: "The original square, the newest pattern in its real amount, and the square built so far",
      },
      { controls: [{ kind: "range", key: "count", label: "Patterns", min: 0, max: 64, format: v => `${v}` }] },
      {
        chart: "patterns", type: "square",
        label: "The 64 patterns, from flat at the top left to very fine at the bottom right. Those not used yet are faded",
        caption: "The 64 patterns. Tap one to add everything up to it.",
      },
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
  packing: {
    type: PackingSection,
    layout: [
      { chart: "picture", label: "The picture, with the chosen square marked" },
      { spots: true },
      { controls: [quality] },
      {
        chart: "amounts", type: "square",
        label: "The 64 rounded amounts, joined by the zigzag path, with the numbers that this piece covers marked",
        caption: "The rounded amounts, and the zigzag path through them.",
      },
      { html: `<div class="canvas-actions steps"></div><div class="bits" role="group" aria-label="The bits of this square"></div>
        <table class="meanings"><tbody><tr><th scope="row"></th><td></td></tr><tr><th scope="row"></th><td></td></tr></tbody></table>` },
    ],
    readout: [["piece", "Piece"], ["packed", "This square takes"]],
    state: { ...square, quality: 30, piece: 0 },
  },
  cost: {
    type: CostSection,
    layout: [
      { chart: "picture", label: "The picture, or how many bytes each square takes" },
      { buttons: { cost: "Bytes used", picture: "The picture" }, key: "view" },
      { controls: [quality] },
      {
        chart: "bars", type: "bars",
        label: "The size after each step",
        caption: "The size after each step, counting a byte for each number until they're packed.",
      },
    ],
    readout: [["light", "Brightness"], ["colour", "Colour"], ["head", "Start of the file"], ["here", "The marked square"]],
    state: { ...square, quality: 30, view: "cost" },
  },
  writing: {
    type: WritingSection,
    layout: [
      { chart: "picture", label: "The picture as a JPEG, with a small part marked" },
      { spots: true },
      { controls: [quality, { kind: "toggle", key: "full", label: "Full colour" }] },
      { chart: "close", type: "two", names: ["Original", "JPEG"], label: "The marked part, much larger, before and after, with one row marked" },
      {
        chart: "row", type: "graph",
        label: "The brightness along the marked row, before and after",
        caption: "Brightness along the marked row. Dashed is the original, and the solid line is the JPEG.",
      },
    ],
    readout: [["raw", "Plain"], ["jpeg", "As a JPEG"], ["ratio", "Smaller by"], ["worst", "Worst miss in the row"]],
    state: { picture: "list", quality: 30, full: false, x: 0.2, y: 0.505 },
  },
  again: {
    type: AgainSection,
    layout: [
      { chart: "picture", label: "The picture, after being saved again and again" },
      { buttons: { same: "Same place", moved: "Moved each time" }, key: "how" },
      { html: `<div class="canvas-actions again"></div>` },
      {
        chart: "graph", type: "graph",
        label: "How far the picture is from the original after each save",
        caption: "Average change after up to 100 saves. Grey is saved in the same place, and pink is moved each time.",
      },
      { controls: [quality] },
      { chart: "close", type: "two", names: ["Original", "Now"], label: "The marked part, much larger, before and now" },
      { spots: true },
    ],
    readout: [["saves", "Times saved"], ["change", "Average change"]],
    state: { picture: "tatty", quality: 75, how: "same", x: 0.582, y: 0.467 },
  },
  broken: {
    type: BrokenSection,
    layout: [
      { chart: "picture", label: "The picture from the damaged file, with the place of the damage marked" },
      { html: `<div class="canvas-actions again"></div>` },
      { controls: [
        { kind: "range", key: "at", label: "Where", min: 0, max: 689, format: v => `${Math.round(v / 6.89)}%` },
        { kind: "toggle", key: "marks", label: "Safety marks" },
      ] },
    ],
    readout: [["bit", "Bit flipped"], ["changed", "Picture changed"], ["file", "File"]],
    state: { picture: "tatty", quality: 50, marks: false, at: 160, bit: 1 },
  },
  against: {
    type: AgainstSection,
    layout: [
      { chart: "picture", label: "The chosen picture" },
      { controls: [quality] },
      {
        chart: "bars", type: "against",
        label: "The size of each picture as a QOI, a PNG and a JPEG",
        caption: "The size of each file. Each picture's bars have their own scale.",
      },
    ],
    readout: [["raw", "Plain"], ["qoi", "As a QOI"], ["png", "As a PNG"], ["jpeg", "As a JPEG"]],
    state: { picture: "tatty", quality: 75 },
  },
  hear: {
    type: HearSection,
    layout: [
      { buttons: { original: "Original", pieces: "In pieces", overlap: "Overlapping" }, key: "how" },
      { html: `<div class="canvas-actions again"></div>` },
      { controls: [
        { kind: "range", key: "rough", label: "Rounding", min: 0, max: 4, format: v => ROUGH_NAMES[v] },
        { kind: "range", key: "join", label: "Join", min: 1, max: 249, format: v => `${v}` }] },
      {
        chart: "wave", type: "graph",
        label: "A close-up of the sound wave around a join, before and after",
        caption: "A close-up of one join, marked by the dotted line. Dashed is the original, and the solid line is what comes out.",
      },
    ],
    readout: [["step", "Step added at joins"], ["pieces", "Zeros, in pieces"], ["overlap", "Zeros, overlapping"]],
    state: { how: "pieces", rough: 2, join: 68 },
  },
  own: {
    type: OwnSection,
    layout: [
      { html: `<div class="canvas-actions again"></div>` },
      { chart: "picture", type: "own", label: "Your picture, with a small part marked" },
      { buttons: { jpeg: "The JPEG", original: "Original", lost: "What was lost" }, key: "view" },
      { controls: [quality, { kind: "toggle", key: "full", label: "Full colour" }] },
      { chart: "close", type: "two", names: ["Original", "JPEG"], label: "The marked part, much larger, before and after" },
    ],
    readout: [["shape", "Pixels"], ["before", "Your file"], ["raw", "Plain"], ["jpeg", "As a JPEG"], ["ratio", "Smaller by"], ["change", "Average change"]],
    state: { picture: "tatty", view: "jpeg", quality: 60, full: false, x: 0.582, y: 0.467 },
  },
};

initHero(document.querySelector(".hero"));
for (const root of document.querySelectorAll(".demo")) {
  const config = SECTIONS[root.dataset.section];
  new config.type(root, config);
}
keepPlace();
initAbbrTips({ focusable: ".text abbr" });
