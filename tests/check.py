#!/usr/bin/env python3
"""Checks the page in a real browser. See README.md for how to run it.

    python3 tests/check.py             every check
    python3 tests/check.py links fits  only checks with these words in their name

Any error in the console fails the check that caused it. Other sites are
blocked, so running this never adds to the visitor count.
"""

import base64
import functools
import http.server
import io
import re
import shutil
import struct
import subprocess
import sys
import tempfile
import threading
import traceback
from pathlib import Path

from PIL import Image
from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parent.parent
SECTIONS = ("damage", "colour", "squares", "patterns", "rounding", "packing", "cost", "writing", "again", "broken", "against", "hear", "own")
CHECKS = []


def check(f):
    CHECKS.append(f)
    return f


class Browser:
    def __init__(self, chrome, base):
        self.chrome, self.base, self.errors, self.contexts = chrome, base, [], []

    def open(self, where="", width=390, height=800, **options):
        context = self.chrome.new_context(viewport={"width": width, "height": height}, device_scale_factor=2, **options)
        context.route(lambda url: not url.startswith((self.base, "data:", "blob:")), lambda route: route.abort())
        self.contexts.append(context)
        page = context.new_page()
        page.on("pageerror", lambda e: self.errors.append(str(e)))
        page.on("console", self.heard)
        page.goto(self.base + where, wait_until="domcontentloaded")
        page.wait_for_timeout(500)
        return page

    def heard(self, message):
        address = message.location.get("url", "")
        ours = not address.startswith("http") or address.startswith(self.base)
        if message.type in ("error", "warning") and ours:
            self.errors.append(message.text)


# --- helpers -------------------------------------------------------------------

def visit(page, section):
    page.eval_on_selector(f"#{section} .stage", "e => e.scrollIntoView()")
    page.wait_for_function("s => { const d = [...document.querySelectorAll(`#${s} dd`)]; return d.length && d.every(e => e.textContent); }", arg=section, timeout=15000)
    page.wait_for_timeout(150)


def out(page, section, name):
    return page.text_content(f"#{section} [data-out={name}]")


def set_range(page, section, key, value):
    page.eval_on_selector(f"#{section} input[id^=ctl-{key}-]", "(e, v) => { e.value = v; e.dispatchEvent(new Event('input')); }", str(value))
    page.wait_for_timeout(150)


def choose(page, section, picture):
    page.select_option(f"#{section} select", picture)
    page.wait_for_timeout(500)


def drawn(page, selector):
    return page.eval_on_selector(selector, "c => c.toDataURL()")


# --- JPEG itself ------------------------------------------------------------------

@check
def other_programs_agree(b):
    """Pillow (libjpeg) and FFmpeg must read our files, and Pillow must get nearly the same pixels as the page shows."""
    got = b.open(bypass_csp=True).evaluate("""async () => {
      const J = await import('./js/jpeg.js'), P = await import('./js/pictures.js'), out = [];
      const text = list => { let t = ''; for (let i = 0; i < list.length; i += 9999) t += String.fromCharCode(...list.subarray(i, i + 9999)); return btoa(t); };
      const make = (w, h, f) => ({ w, h, data: Uint8ClampedArray.from({ length: w * h * 4 }, (_, i) => i % 4 === 3 ? 255 : f(i >> 2, i % 4, w)) });
      const all = [make(37, 21, (i, k) => (i * 4 + k) * 7919 % 251), make(33, 33, (i, k, w) => ((i % w + Math.floor(i / w)) & 1) * 255), make(1, 1, () => 90), make(16, 8, () => 0)];
      for (const name in P.PICTURES) all.push(await P.getPicture(name));
      for (const p of all) for (const halved of [true, false]) { const a = J.analyse(p, halved);
        for (const q of [1, 15, 50, 90, 100]) { const s = J.squeeze(a, q); out.push([p.w, p.h, q, text(s.file), text(J.rebuild(a, s).data)]); } }
      return out; }""")
    for w, h, q, file, ours in got:
        file, ours = base64.b64decode(file), base64.b64decode(ours)
        theirs = Image.open(io.BytesIO(file)).convert("RGBA")
        assert theirs.size == (w, h)
        gaps = [abs(x - y) for x, y in zip(ours, theirs.tobytes())]
        assert max(gaps) <= 6 and sum(gaps) / len(gaps) < 0.6, (w, h, q, max(gaps), sum(gaps) / len(gaps))
        if shutil.which("ffmpeg"):
            done = subprocess.run(["ffmpeg", "-v", "error", "-f", "jpeg_pipe", "-i", "-", "-f", "null", "-"], input=file, capture_output=True)
            assert not done.stderr, (w, h, q, done.stderr)


@check
def sizes_like_libjpeg(b):
    got = b.open(bypass_csp=True).evaluate("""async () => { const J = await import('./js/jpeg.js'), P = await import('./js/pictures.js'), p = await P.getPicture('tatty'), a = J.analyse(p);
      return [Array.from(p.data), [15, 50, 75, 90].map(q => [q, J.squeeze(a, q).file.length])]; }""")
    image = Image.frombytes("RGBA", (480, 360), bytes(got[0])).convert("RGB")
    for q, size in got[1]:
        out_ = io.BytesIO()
        image.save(out_, "JPEG", quality=q, subsampling=2)
        assert abs(size / len(out_.getvalue()) - 1) < 0.02, (q, size, len(out_.getvalue()))


@check
def all_patterns_give_the_square_back(b):
    page = b.open()
    visit(page, "patterns")
    for picture in ("list", "landscape", "tatty"):
        choose(page, "patterns", picture)
        set_range(page, "patterns", "count", 64)
        assert out(page, "patterns", "off") == "0.0 out of 255", (picture, out(page, "patterns", "off"))


# --- what the text says -----------------------------------------------------------

@check
def text_matches_the_numbers(b):
    page = b.open()
    visit(page, "damage")
    assert out(page, "damage", "raw") == "518 kB"
    visit(page, "colour")
    set_range(page, "colour", "by", 1)
    assert out(page, "colour", "kept") == "50%"
    visit(page, "patterns")
    for spot in ("Eye", "Bib"):  # "how early it starts to look right"
        page.click(f"#patterns .spots button:text-is('{spot}')")
        set_range(page, "patterns", "count", 0)
        first = float(out(page, "patterns", "off").split()[0])
        set_range(page, "patterns", "count", 16)
        assert float(out(page, "patterns", "off").split()[0]) < first * 0.3, (spot, first, out(page, "patterns", "off"))
    misses = []
    for spot in ("Sofa", "Eye", "Bib"):  # "the sofa is the exception"
        page.click(f"#patterns .spots button:text-is('{spot}')")
        page.wait_for_timeout(150)
        misses.append(float(out(page, "patterns", "off").split()[0]))
    assert misses[0] > 2 * misses[1] and misses[0] > 2 * misses[2], misses
    visit(page, "rounding")
    zeros = []
    for q in (90, 50, 30, 5):
        set_range(page, "rounding", "quality", q)
        zeros.append(int(out(page, "rounding", "all").strip("over %")))
    assert zeros == sorted(zeros) and zeros[2] > 85, zeros
    loss = page.evaluate("""async () => { const J = await import('./js/jpeg.js'), d = J.divisors(50)[0]; return [d[0], d[1], d[63], d[62], Math.round(37 / 16), Math.round(5 / 16)]; }""")
    assert loss[0] < loss[2] and loss[1] < loss[3] and loss[4:] == [2, 0], loss


@check
def files_open_again(b):
    """Our own decoder must get back exactly the numbers that were packed, and cope with any damage."""
    got = b.open(bypass_csp=True).evaluate("""async () => {
      const J = await import('./js/jpeg.js'), P = await import('./js/pictures.js'), bad = [];
      for (const name in P.PICTURES) for (const halved of [true, false]) for (const restart of [true, false]) for (const q of [1, 50, 100]) {
        const s = J.squeeze(J.analyse(await P.getPicture(name), halved), q, { restart }), [, back] = J.openJpeg(s.file);
        if (s.rounded.some((list, k) => list.some((v, i) => v !== back.rounded[k][i]))) bad.push([name, halved, restart, q]);
      }
      const { file, start } = J.squeeze(J.analyse(await P.getPicture('tatty')), 50, { restart: true });
      for (let i = 0; i < 150; i++) { const f = file.slice(); for (let k = 0; k <= i % 5; k++) f[start + (i * 7919 + k * 104729) % (file.length - start)] ^= 1 << (i % 8); J.openJpeg(f); }
      return bad; }""")
    assert not got, got


@check
def damage_as_the_text_says(b):
    page = b.open()
    visit(page, "broken")
    assert out(page, "broken", "bit").endswith("of 271,896"), out(page, "broken", "bit")
    changed = lambda: float(out(page, "broken", "changed").replace("Under ", "").strip("%"))
    assert changed() > 50, changed()
    small = 0
    for _ in range(12):
        page.click("#broken button:text-is('Next bit')")
        page.wait_for_timeout(120)
        small += changed() <= 1
    assert 2 <= small <= 10, small
    before = float(out(page, "broken", "file").split()[0])
    page.check("#broken input[type=checkbox]")
    page.wait_for_timeout(200)
    assert float(out(page, "broken", "file").split()[0]) < before * 1.01
    for at in range(0, 690, 60):
        set_range(page, "broken", "at", at)
        assert changed() < 6, (at, changed())


@check
def saving_as_the_text_says(b):
    page = b.open()
    visit(page, "again")
    end = {}
    for how in ("Same place", "Moved each time"):
        page.click(f"#again button:text-is('{how}')")
        for n in (10, 100):
            page.wait_for_timeout(100)
            if n == 10:
                while int(out(page, "again", "saves")) < 10:
                    page.click("#again button:text-is('Save once more')")
                    page.wait_for_timeout(80)
            else:
                page.click("#again button:text-is('Save 100 times')")
                page.wait_for_function("() => document.querySelector('#again [data-out=saves]').textContent === '100'", timeout=60000)
            end[how[:5], n] = float(out(page, "again", "change").split()[0])
    assert abs(end["Same ", 100] - end["Same ", 10]) < 0.2 and end["Moved", 100] > 40 and end["Moved", 100] > 3 * end["Moved", 10], end
    assert page.is_disabled("#again button:text-is('Save once more')")
    page.click("#again button:text-is('Save 100 times')")
    page.wait_for_timeout(600)
    page.click("#again button:text-is('Stop')")
    at = out(page, "again", "saves")
    page.wait_for_timeout(300)
    assert 0 < int(at) < 100 and out(page, "again", "saves") == at


@check
def packing_adds_up(b):
    page = b.open()
    visit(page, "packing")
    for spot in ("Eye", "Bib", "Sofa"):
        page.click(f"#packing .spots button:text-is('{spot}')")
        page.wait_for_timeout(200)
        bits = page.eval_on_selector("#packing .bits", "e => e.textContent.length")
        assert out(page, "packing", "packed").startswith(f"{bits} bits"), (spot, bits, out(page, "packing", "packed"))
        seen, last = [], int(out(page, "packing", "piece").split()[-1])
        for i in range(last):
            seen.append(page.text_content("#packing .meanings"))
            if i < last - 1:
                page.click("#packing .steps button:text-is('Next')")
                page.wait_for_timeout(30)
        assert "square before it" in seen[0] and "All the rest are 0" in seen[-1] and page.is_disabled("#packing .steps button:text-is('Next')"), seen
        for s in seen[1:]:
            assert not s.startswith("00") or s.strip()[:2] != "00" or "No zeros, then a number of 1 bit" in s, s
    page.locator("#packing .bits i").nth(2).click()
    page.wait_for_timeout(100)
    assert out(page, "packing", "piece").startswith("3 of")


@check
def costs_as_the_text_says(b):
    page = b.open()
    visit(page, "cost")
    share = lambda name: int(out(page, "cost", name).split("(")[1].strip("%)"))
    assert 88 <= share("light") <= 93, share("light")
    cost = {}
    box = page.locator("#cost canvas[data-chart=picture]").bounding_box()
    for spot, x, y in (("Sofa", 0.13, 0.392), ("Bib", 0.494, 0.806)):
        page.click("#cost canvas[data-chart=picture]", position={"x": x * box["width"], "y": y * box["height"]})
        page.wait_for_timeout(200)
        cost[spot] = float(out(page, "cost", "here").split()[0])
    assert 2.5 < cost["Sofa"] / cost["Bib"] < 3.5, cost
    visit(page, "rounding")
    set_range(page, "rounding", "quality", 30)
    assert 518.4 / 2 / float(out(page, "rounding", "jpeg").split()[0]) > 10
    visit(page, "writing")
    set_range(page, "writing", "quality", 90)
    assert out(page, "writing", "jpeg") == "22.4 kB" and round((ROOT / "photos/list.qoi").stat().st_size / 1000, 1) == 19.9


@check
def png_and_qoi_are_real(b):
    """Pillow must open our PNG files, and our own code our PNG and QOI files, with every pixel as it was. And the text's sizes must hold."""
    got = b.open(bypass_csp=True).evaluate("""async () => {
      const J = await import('./js/jpeg.js'), P = await import('./js/pictures.js'), N = await import('./js/png.js'), Q = await import('./js/qoi.js'), out = {};
      const text = list => { let t = ''; for (let i = 0; i < list.length; i += 9999) t += String.fromCharCode(...list.subarray(i, i + 9999)); return btoa(t); };
      for (const name in P.PICTURES) { const p = { ...await P.getPicture(name), channels: 3 }, png = await N.encode(p), qoi = Q.encode(p).file, a = J.analyse(p);
        const same = [await N.decode(png), Q.decode(qoi)].every(q => q.data.every((v, i) => v === p.data[i]));
        out[name] = { png: text(png), data: text(p.data), same, sizes: [png.length, qoi.length, J.squeeze(a, 75).file.length, J.squeeze(a, 30).file.length] }; }
      return out; }""")
    for name, g in got.items():
        assert g["same"] and Image.open(io.BytesIO(base64.b64decode(g["png"]))).convert("RGBA").tobytes() == base64.b64decode(g["data"]), name
    size = {k: v["sizes"] for k, v in got.items()}
    assert 390e3 < size["tatty"][0] < 4e5 and 51.5e3 < size["tatty"][2] < 52.5e3 and 7.5 < size["tatty"][0] / size["tatty"][2] < 8, size
    assert 0.93 < size["list"][0] / size["list"][2] < 1.07 and size["landscape"][0] < size["landscape"][3], size
    assert all(s[1] > s[0] for s in size.values()), size


@check
def overlap_hides_the_joins(b):
    got = b.open(bypass_csp=True).evaluate("""async () => { const S = await import('./js/sound.js'), x = S.tune(), out = [], N = S.PIECE;
      for (const step of [1e-6, 0.05, 0.2, 0.8]) for (const overlap of [false, true]) { const { sound: y, zeros } = S.squeezeSound(x, step, overlap); let joins = 0, rest = 0, off = 0;
        for (let i = 1; i < x.length; i++) { const d = Math.abs(y[i] - y[i - 1] - x[i] + x[i - 1]); if (i % N) rest += d; else joins += d; off = Math.max(off, Math.abs(y[i] - x[i])); }
        out.push([step, overlap, joins / (x.length / N - 1), rest / (x.length - x.length / N), off, zeros, Math.max(...y.map(Math.abs))]); }
      return [out, S.RATE / N]; }""")
    assert 62 <= got[1] < 63
    for step, overlap, joins, rest, off, zeros, peak in got[0]:
        if step < 1e-5:
            assert off < 1e-4, "rounding to almost nothing must give the sound back"
        else:
            assert joins > 5 * rest if not overlap else joins < 2 * rest, (step, overlap, joins, rest)
            assert peak < 1.2


@check
def sound_plays_and_stops(b):
    page = b.open()
    visit(page, "hear")
    page.click("#hear button:text-is('Play')")
    page.wait_for_timeout(300)
    page.click("#hear button:text-is('Overlapping')")
    set_range(page, "hear", "rough", 4)
    page.wait_for_timeout(200)
    assert page.locator("#hear button:text-is('Stop')").count() == 1
    page.click("#hear button:text-is('Stop')")
    assert page.locator("#hear button:text-is('Play')").count() == 1
    page.click("#hear button:text-is('Play')")
    page.wait_for_function("() => [...document.querySelectorAll('#hear .again button')].some(e => e.textContent === 'Play')", timeout=8000)


def give(page, name, data):
    page.set_input_files("#own input[type=file]", {"name": name, "mimeType": "application/octet-stream", "buffer": data})
    page.wait_for_function("() => !document.querySelector('#own .note').textContent.startsWith('Opening') && ![...document.querySelectorAll('#own dd')].some(e => e.textContent === '\\u2026')", timeout=20000)
    page.wait_for_timeout(200)


def note(page):
    return page.text_content("#own .note")


def picture_file(w, h, kind, mode="RGB"):
    image = Image.frombytes(mode, (w, h), bytes((x * 5 + y * (3 + k)) % 256 for y in range(h) for x in range(w) for k in range(len(mode))))
    file = io.BytesIO()
    image.save(file, kind)
    return file.getvalue()


@check
def own_pictures(b):
    page = b.open()
    visit(page, "own")
    page.wait_for_function("() => document.querySelector('#own [data-out=jpeg]').textContent.length > 3")
    assert note(page) == "Your pictures stay on this device. They're never uploaded or kept."
    give(page, "My <b>cat</b>.png", picture_file(301, 77, "PNG"))
    assert "read exactly" in note(page) and note(page).endswith("They're never uploaded or kept.") and out(page, "own", "shape") == "301 × 77", note(page)
    with page.expect_download() as d:
        page.click("#own button:text-is('Download .jpg')")
    assert d.value.suggested_filename == "My bcatb-quality-60.jpg" and Image.open(d.value.path()).size == (301, 77), d.value.suggested_filename
    give(page, "clear.png", picture_file(60, 200, "PNG", "RGBA"))
    assert out(page, "own", "shape") == "60 × 200"
    give(page, "tiny.png", picture_file(3, 2, "PNG"))
    assert out(page, "own", "shape") == "3 × 2"
    give(page, "photo.jpg", picture_file(640, 480, "JPEG"))
    assert "Your browser opened" in note(page)
    give(page, "big.jpg", picture_file(2400, 1600, "JPEG"))
    assert "shrunk to 2,121 by 1,414" in note(page), note(page)
    for q in (10, 90, 40):  # faster than it can keep up with: the last must win
        page.eval_on_selector("#own input[id^=ctl-quality]", "(e, v) => { e.value = v; e.dispatchEvent(new Event('input')); }", str(q))
    page.wait_for_timeout(4000)
    with page.expect_download() as d:
        page.click("#own button:text-is('Download .jpg')")
    assert d.value.suggested_filename == "big-quality-40.jpg"
    for view in ("Original", "What was lost", "The JPEG"):
        page.click(f"#own button:text-is('{view}')")
        page.wait_for_timeout(200)
    page.set_input_files("#own input[type=file]", {"name": "no.png", "mimeType": "image/png", "buffer": b"\x89PNG" + bytes(50)})
    page.wait_for_timeout(400)
    assert "couldn't be opened" in note(page)
    page.click("#own .actions button:text-is('Reset')")
    page.wait_for_timeout(500)
    assert page.eval_on_selector("#own select", "e => e.value") == "tatty"
    b.errors.clear()  # broken files are meant to be mentioned there


@check
def strips_join_up(b):
    """A picture done in strips must give the very file, and picture, that one thread gives."""
    page = b.open(bypass_csp=True)
    page.evaluate("Object.defineProperty(navigator, 'hardwareConcurrency', { value: 8 })")
    visit(page, "own")
    for w, h in ((700, 1101), (333, 640), (1201, 500), (40, 30)):
        give(page, "a.png", picture_file(w, h, "PNG"))
        for full in (False, True):
            page.set_checked("#own input[type=checkbox]", full)
            page.wait_for_timeout(1500)
            with page.expect_download() as d:
                page.click("#own button:text-is('Download .jpg')")
            file = Path(d.value.path()).read_bytes()
            whole = page.evaluate("""async ([w, h, full]) => { const J = await import('./js/jpeg.js'), data = new Uint8ClampedArray(w * h * 4);
              for (let y = 0, i = 0; y < h; y++) for (let x = 0; x < w; x++, i += 4) { for (let k = 0; k < 3; k++) data[i + k] = (x * 5 + y * (3 + k)) % 256; data[i + 3] = 255; }
              const a = J.analyse({ w, h, data }, !full), s = J.squeeze(a, 60, { restart: true }), after = J.rebuild(a, s).data; let sum = 0;
              for (let i = 0; i < data.length; i++) sum += Math.abs(data[i] - after[i]);
              return [Array.from(s.file), (sum / (w * h * 3)).toFixed(1)]; }""", [w, h, full])
            assert file == bytes(whole[0]), (w, h, full, len(file), len(whole[0]))
            assert out(page, "own", "change").startswith(whole[1] + " "), (out(page, "own", "change"), whole[1])
            assert Image.open(io.BytesIO(file)).convert("RGB").size == (w, h)


@check
def altered_pixels_are_noticed(b):
    page = b.open()
    page.evaluate("""() => { const real = CanvasRenderingContext2D.prototype.getImageData;
      CanvasRenderingContext2D.prototype.getImageData = function (...a) { const d = real.apply(this, a); for (let i = 0; i < d.data.length; i += 404) d.data[i] ^= 1; return d; }; }""")
    visit(page, "own")
    give(page, "a.jpg", picture_file(80, 60, "JPEG"))
    assert "slightly changes the pixels" in note(page), note(page)


# --- the code itself --------------------------------------------------------------

SHARED = {"abbr-tips.js", "address.js", "controls.js", "csp-report.js", "demo.js", "png.js", "qoi.js"}  # kept in step with the sibling projects


@check
def code_is_readable(b):
    """What a machine can check of our own code: files and functions say what they're for, and nothing
    is too long, or has a pile of nameless arguments. The rest, such as good names, needs a person to read it."""
    problems = []
    for path in sorted((ROOT / "js").glob("*.js")):
        if path.name in SHARED:
            continue
        lines = path.read_text().split("\n")
        if not lines[0].startswith("// "):
            problems.append(f"{path.name} doesn't start by saying what it's for")
        for n, line in enumerate(lines, 1):
            where = f"{path.name}:{n}"
            if len(line) > 160 and "hex(" not in line:
                problems.append(f"{where} is {len(line)} characters long")
            found = re.match(r"export (?:async )?function (\w+)\((.*)\) \{", line)
            if found:
                name, arguments = found.groups()
                if not lines[n - 2].rstrip().endswith("*/") and name not in ("initHero", "themeColours", "prepare"):
                    problems.append(f"{where} {name} has no comment")
                if len(re.sub(r"\{.*?\}|\[.*?\]", "", arguments).split(",")) > 7:
                    problems.append(f"{where} {name} has too many arguments")
    assert not problems, "; ".join(problems)


# --- the page ---------------------------------------------------------------------

@check
def every_section_works(b):
    page = b.open()
    for s in SECTIONS:
        visit(page, s)
        for p in ("list", "landscape", "tatty") if s != "hear" else ():
            choose(page, s, p)
            for c in page.query_selector_all(f"#{s} canvas"):
                assert c.evaluate("c => { const e = document.createElement('canvas'); e.width = c.width; e.height = c.height; return c.toDataURL() !== e.toDataURL(); }"), f"{s} drew nothing"
        page.click(f"#{s} .actions button:text-is('Reset')")


@check
def everything_does_something(b):
    """Each button and slider must change a picture."""
    page = b.open()
    look = "s => [...document.querySelectorAll(`#${s} canvas`)].map(c => c.toDataURL()).join()"
    for s in SECTIONS:
        visit(page, s)
        for n in range(page.locator(f"#{s} .versions button, #{s} .spots button").count()):
            button = page.locator(f"#{s} .versions button, #{s} .spots button").nth(n)
            page.click(f"#{s} .actions button:text-is('Reset')")
            page.wait_for_timeout(120)
            if button.get_attribute("aria-pressed") == "true" or button.text_content() in ("Eye", "Red writing") or (s == "again" and button.text_content() == "Moved each time") or button.text_content() == "Choose a picture":
                continue
            before = page.evaluate(look, s)
            button.click()
            page.wait_for_timeout(200)
            assert page.evaluate(look, s) != before, (s, button.text_content())
        for i in range(page.locator(f"#{s} input[type=range]").count()):
            page.click(f"#{s} .actions button:text-is('Reset')")
            before = page.evaluate(look, s)
            page.locator(f"#{s} input[type=range]").nth(i).press("ArrowLeft")
            page.wait_for_timeout(200)
            assert page.evaluate(look, s) != before, (s, "slider", i)


@check
def chosen_square_is_shared(b):
    page = b.open()
    for s in SECTIONS:
        visit(page, s)
    page.click("#squares canvas[data-chart=picture]", position={"x": 5, "y": 5})
    page.wait_for_timeout(200)
    assert out(page, "squares", "which") == "1 of 2,700"
    assert page.eval_on_selector_all("#patterns, #rounding", "l => l.map(s => s.querySelector('select').value).join()") == "tatty,tatty"
    choose(page, "rounding", "list")
    assert page.eval_on_selector_all("#squares select, #patterns select", "l => l.map(s => s.value).join()") == "list,list"
    page.click("#patterns .spots button:text-is('Paper')")
    page.wait_for_timeout(200)
    assert out(page, "squares", "kind") == "Smooth" and out(page, "squares", "range") == "255 to 255", out(page, "squares", "range")


@check
def building_plays_and_stops(b):
    page = b.open()
    visit(page, "patterns")
    page.click("#patterns button:text-is('Build it')")
    page.wait_for_timeout(1200)
    page.click("#patterns button:text-is('Stop')")
    at = out(page, "patterns", "count")
    page.wait_for_timeout(600)
    assert out(page, "patterns", "count") == at and 2 <= int(at.split()[0]) <= 7, at
    page.click("#patterns canvas[data-chart=patterns]", position={"x": 340, "y": 340})
    page.wait_for_timeout(100)
    assert out(page, "patterns", "count") == "64 of 64"


@check
def less_and_more(b):
    """One pattern at a time, stopping at both ends, and stopping Build it."""
    page = b.open(width=320)
    visit(page, "patterns")
    press = lambda name: page.click(f"#patterns button:text-is('{name}')")
    count = lambda: page.wait_for_timeout(100) or int(out(page, "patterns", "count").split()[0])
    tops = page.eval_on_selector_all("#patterns .canvas-actions:has(.main) button", "l => l.map(e => e.getBoundingClientRect().top)")
    assert len(tops) == 3 and len(set(tops)) == 1, tops
    press("More")
    assert count() == 4 and page.input_value("#patterns input[type=range]") == "4"
    for want in (3, 2, 1, 0):
        press("Less")
        assert count() == want
    assert page.is_disabled("#patterns button:text-is('Less')")
    set_range(page, "patterns", "count", 63)
    press("More")
    assert count() == 64 and page.is_disabled("#patterns button:text-is('More')")
    press("Build it")
    page.wait_for_timeout(700)
    press("More")
    at = count()
    page.wait_for_timeout(500)
    assert count() == at < 10 and page.locator("#patterns button:text-is('Build it')").count() == 1


@check
def downloads(b):
    page = b.open()
    visit(page, "damage")
    with page.expect_download() as d:
        page.click("#damage button:text-is('Download .jpg')")
    assert d.value.suggested_filename == "tatty-the-cat-quality-15.jpg" and Image.open(d.value.path()).size == (480, 360)


@check
def fits_the_screen(b):
    for width in (320, 390, 768, 1200):
        page = b.open(width=width)
        for s in SECTIONS:
            visit(page, s)
        wide = page.evaluate("document.documentElement.scrollWidth")
        assert wide <= width, f"{wide} px wide on a {width} px screen"


@check
def nothing_jumps(b):
    """Moving a slider, or stepping, must not change a section's height."""
    page, moved = b.open(), []
    for s, key, values in (("damage", "quality", (1, 50, 100)), ("colour", "by", range(5)), ("squares", "col", (0, 20, 59)), ("patterns", "count", (0, 1, 64)), ("rounding", "quality", (1, 50, 100)), ("packing", "quality", (1, 50, 100)), ("cost", "quality", (1, 50, 100)), ("writing", "quality", (1, 50, 100)), ("again", "quality", (1, 50, 100)), ("broken", "at", (0, 300, 689)), ("against", "quality", (1, 50, 100)), ("hear", "rough", range(5)), ("own", "quality", (1, 50, 100))):
        visit(page, s)
        tall = set()
        for v in values:
            set_range(page, s, key, v)
            tall.add(page.eval_on_selector(f"#{s} .stage", "e => Math.round(e.getBoundingClientRect().height)"))
        if max(tall) - min(tall) > 1:
            moved.append((s, tall))
    assert not moved, moved


@check
def links_and_modules(b):
    page = b.open()
    broken = page.evaluate("[...document.querySelectorAll('a[href^=\"#\"]')].filter(a => !document.querySelector(a.getAttribute('href'))).map(a => a.href)")
    assert not broken, broken
    html = (ROOT / "index.html").read_text()
    missing = [f.name for f in (ROOT / "js").glob("*.js") if f.name not in html and f.name != "own-worker.js"]
    assert not missing, f"no modulepreload for {missing}"


@check
def nothing_moves_while_loading(b):
    page = b.open()
    page.evaluate("self.moved = 0; new PerformanceObserver(l => l.getEntries().forEach(e => { moved += e.value; })).observe({ type: 'layout-shift', buffered: true })")
    page.wait_for_timeout(1500)
    assert page.evaluate("moved") < 0.02, page.evaluate("moved")


@check
def headings_and_names(b):
    """No heading level is skipped, everything that can be pressed has a name, and no id is used twice."""
    page = b.open(width=1200)
    for s in SECTIONS:
        visit(page, s)
    got = page.evaluate("""() => ({ levels: [...document.querySelectorAll('h1, h2, h3')].map(h => +h.tagName[1]), ids: [...document.querySelectorAll('[id]')].map(e => e.id),
      nameless: [...document.querySelectorAll('button, input:not([hidden]), select, a[href], canvas[role=img]')].filter(e => !(e.ariaLabel || e.labels?.[0]?.textContent || e.textContent || '').trim()).map(e => e.outerHTML.slice(0, 90)) })""")
    assert not got["nameless"] and len(got["ids"]) == len(set(got["ids"])), got
    assert all(b - a <= 1 for a, b in zip(got["levels"], got["levels"][1:])), got["levels"]
    numbers = page.eval_on_selector_all(".demo h3", "l => l.map(h => parseInt(h.textContent))")
    assert numbers == list(range(1, len(SECTIONS) + 1)), numbers


@check
def still_when_asked(b):
    page = b.open(reduced_motion="reduce")
    first = drawn(page, ".hero-picture")
    page.wait_for_timeout(700)
    assert drawn(page, ".hero-picture") == first and page.locator(".hero-pause").is_hidden()


def main():
    words = sys.argv[1:]
    http.server.SimpleHTTPRequestHandler.log_message = lambda *a: None
    server = http.server.ThreadingHTTPServer(("127.0.0.1", 0), functools.partial(http.server.SimpleHTTPRequestHandler, directory=ROOT))
    threading.Thread(target=server.serve_forever, daemon=True).start()
    base, failed = f"http://127.0.0.1:{server.server_port}/", 0
    with sync_playwright() as p:
        chrome = p.chromium.launch(channel="chrome", args=["--autoplay-policy=no-user-gesture-required", "--use-fake-device-for-media-stream", "--use-fake-ui-for-media-stream"])
        for f in CHECKS:
            if words and not any(w in f.__name__ for w in words):
                continue
            b = Browser(chrome, base)
            try:
                f(b)
                assert not b.errors, f"errors in the console: {b.errors[:3]}"
                print(f"ok    {f.__name__}")
            except Exception as e:
                failed += 1
                print(f"FAIL  {f.__name__}: {e if isinstance(e, AssertionError) and str(e) else traceback.format_exc()}")
            for c in b.contexts:
                c.close()
        chrome.close()
    print(f"{failed} failed" if failed else "All passed")
    sys.exit(bool(failed))


if __name__ == "__main__":
    main()
