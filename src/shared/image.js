// Small image helpers on plain RGBA buffers: { data, width, height }.

/**
 * Cut out a rectangle and scale it to w x h, written as planar float channels (for a model).
 * Uses bilinear sampling when enlarging and box averaging when shrinking, so that thin
 * strokes survive. Channels come out in B, G, R order, as PaddleOCR expects.
 */
export function cropToTensor(img, x0, y0, cw, ch, w, h, mean, std, out = new Float32Array(3 * w * h), stride = w) {
  const { data, width, height } = img;
  const plane = stride * h;
  const sx = cw / w;
  const sy = ch / h;
  const kx = Math.max(1, Math.min(4, Math.round(sx)));
  const ky = Math.max(1, Math.min(4, Math.round(sy)));
  const n = kx * ky;
  const scale = 1 / 255 / n;
  // Precompute the horizontal sampling positions once per call.
  const xs = new Int32Array(w * kx * 2);
  const xf = new Float32Array(w * kx);
  for (let x = 0, i = 0; x < w; x++) {
    for (let k = 0; k < kx; k++, i++) {
      const p = Math.min(Math.max(x0 + (x + (k + 0.5) / kx) * sx - 0.5, 0), width - 1);
      const a = Math.floor(p);
      xs[i * 2] = a * 4;
      xs[i * 2 + 1] = Math.min(a + 1, width - 1) * 4;
      xf[i] = p - a;
    }
  }
  for (let y = 0; y < h; y++) {
    const row = y * stride;
    for (let x = 0; x < w; x++) {
      let r = 0, g = 0, b = 0;
      for (let j = 0; j < ky; j++) {
        const q = Math.min(Math.max(y0 + (y + (j + 0.5) / ky) * sy - 0.5, 0), height - 1);
        const ya = Math.floor(q);
        const fy = q - ya;
        const ra = ya * width * 4;
        const rb = Math.min(ya + 1, height - 1) * width * 4;
        for (let k = 0; k < kx; k++) {
          const i = x * kx + k;
          const xa = xs[i * 2], xb = xs[i * 2 + 1], fx = xf[i];
          const w00 = (1 - fx) * (1 - fy), w10 = fx * (1 - fy), w01 = (1 - fx) * fy, w11 = fx * fy;
          r += data[ra + xa] * w00 + data[ra + xb] * w10 + data[rb + xa] * w01 + data[rb + xb] * w11;
          g += data[ra + xa + 1] * w00 + data[ra + xb + 1] * w10 + data[rb + xa + 1] * w01 + data[rb + xb + 1] * w11;
          b += data[ra + xa + 2] * w00 + data[ra + xb + 2] * w10 + data[rb + xa + 2] * w01 + data[rb + xb + 2] * w11;
        }
      }
      out[row + x] = (b * scale - mean[0]) / std[0];
      out[plane + row + x] = (g * scale - mean[1]) / std[1];
      out[2 * plane + row + x] = (r * scale - mean[2]) / std[2];
    }
  }
  return out;
}

/** Brightness thumbnail used to notice cheaply whether anything has changed. */
export function thumbnail(img, w = 96, h = 24) {
  const { data, width, height } = img;
  const out = new Uint8Array(w * h);
  for (let y = 0; y < h; y++) {
    const y0 = Math.floor((y * height) / h), y1 = Math.max(y0 + 1, Math.floor(((y + 1) * height) / h));
    for (let x = 0; x < w; x++) {
      const x0 = Math.floor((x * width) / w), x1 = Math.max(x0 + 1, Math.floor(((x + 1) * width) / w));
      let s = 0, n = 0;
      const dy = Math.max(1, (y1 - y0) >> 2), dx = Math.max(1, (x1 - x0) >> 2);
      for (let yy = y0; yy < y1; yy += dy) {
        for (let xx = x0; xx < x1; xx += dx, n++) {
          const i = (yy * width + xx) * 4;
          s += data[i] * 3 + data[i + 1] * 6 + data[i + 2];
        }
      }
      out[y * w + x] = s / (n * 10);
    }
  }
  return out;
}

/** Largest local change between two thumbnails, 0..255. A single new letter moves one cell. Cells marked in skip do not count. */
export function change(a, b, skip) {
  if (!a || !b || a.length !== b.length) return 255;
  let max = 0;
  for (let i = 0; i < a.length; i++) {
    const d = Math.abs(a[i] - b[i]);
    if (d > max && !skip?.[i]) max = d;
  }
  return max;
}

const median = (v) => { v.sort((p, q) => p - q); return v[v.length >> 1] ?? 0; };

const light = (d, i) => d[i] * 2 + d[i + 1] * 5 + d[i + 2];
/**
 * Adds a picture to a collection in which only what stands still stays: of every pixel the darkest version is kept
 * behind light letters, the lightest behind dark ones. Lights that pass behind or over the letters disappear.
 */
export function keepStill(mix, image, darkest) {
  const a = mix.data, b = image.data;
  for (let i = 0; i < a.length; i += 4) {
    if (darkest ? light(b, i) < light(a, i) : light(b, i) > light(a, i)) { a[i] = b[i]; a[i + 1] = b[i + 1]; a[i + 2] = b[i + 2]; }
  }
}

/** Do two colours differ from a third in the same way, only more or less strongly? */
function alike(from, a, b) {
  const u = a.map((v, k) => v - from[k]), v = b.map((w, k) => w - from[k]);
  const dot = (p, q) => p[0] * q[0] + p[1] * q[1] + p[2] * q[2];
  return dot(u, v) > 0.97 * Math.sqrt(dot(u, u) * dot(v, v));
}

/** Up to this mean deviation a background counts as even, 0..255. */
export const EVEN = 26;

/** The background along the edge of a box that is larger than the text by pad on every side. */
function around({ data, width, height }, box, pad) {
  const x0 = Math.max(0, Math.floor(box.x - pad)), x1 = Math.min(width - 1, Math.ceil(box.x + box.w + pad));
  const y0 = Math.max(0, Math.floor(box.y - pad)), y1 = Math.min(height - 1, Math.ceil(box.y + box.h + pad));
  const edge = [[], [], []];
  const push = (x, y) => { const i = (y * width + x) * 4; edge[0].push(data[i]); edge[1].push(data[i + 1]); edge[2].push(data[i + 2]); };
  const step = Math.max(1, Math.floor((x1 - x0) / 80));
  for (let x = x0; x <= x1; x += step) { push(x, y0); push(x, y1); }
  for (let y = y0; y <= y1; y++) { push(x0, y); push(x1, y); }
  const bg = edge.map((v) => median(v.slice()));
  let spread = 0;
  for (let i = 0; i < edge[0].length; i++) {
    spread += Math.abs(edge[0][i] - bg[0]) + Math.abs(edge[1][i] - bg[1]) + Math.abs(edge[2][i] - bg[2]);
  }
  const same = edge[0].reduce((n, _, i) => n + edge.every((v, k) => Math.abs(v[i] - bg[k]) < 30), 0) / edge[0].length;
  return { x0, x1, y0, y1, bg, same, spread: spread / (edge[0].length * 3) };
}

/**
 * Colours of a piece of text: the background around it, the letters, and how even the
 * background is. The overlay uses them to look as if the game itself had drawn the translation.
 */
export function textColors(img, box) {
  const { data, width } = img;
  // If that edge runs over something else, such as the border of a button, go closer to the letters.
  const pads = [Math.max(2, Math.round(box.h * 0.12)), 0, -Math.round(box.h * 0.1)], tries = [around(img, box, pads[0])];
  while (tries.at(-1).spread > EVEN && tries.length < pads.length) tries.push(around(img, box, pads[tries.length]));
  // A bar behind a selected entry may be hardly larger than the letters. Then that edge lies outside of it, and only further in the colour of the bar appears.
  if (!(tries.length > 1 && tries.at(-1).spread <= EVEN) && tries[0].spread < 45 && box.w > 1.3 * box.h) {
    // That far in, the edge runs through some of the letters. The bar is what most of it shows, on all four sides.
    const bar = [0.1, 0.16, 0.22].map((k) => around(img, box, -Math.round(box.h * k))).find((r) => r.same > 0.6 && r.bg.some((v, k) => Math.abs(v - tries[0].bg[k]) > 35));
    if (bar) tries.push({ ...bar, spread: Math.min(bar.spread, 11) });
  }
  const tight = tries.length > 1 && tries.at(-1).spread <= EVEN; // there is no more room around the letters
  const { x0, x1, y0, y1, bg, spread } = tight ? tries.at(-1) : tries[0];
  // Letters: the pixels farthest from the background; take the median of the top 12 percent.
  const px = [];
  const sx = Math.max(1, Math.floor((x1 - x0) / 160)), sy = Math.max(1, Math.floor((y1 - y0) / 40));
  for (let y = y0; y <= y1; y += sy) {
    for (let x = x0; x <= x1; x += sx) {
      const i = (y * width + x) * 4;
      const d = Math.abs(data[i] - bg[0]) + Math.abs(data[i + 1] - bg[1]) + Math.abs(data[i + 2] - bg[2]);
      px.push([d, data[i], data[i + 1], data[i + 2]]);
    }
  }
  px.sort((a, b) => b[0] - a[0]);
  const middle = (list) => [1, 2, 3].map((k) => median(list.map((p) => p[k])));
  let top = px.slice(0, Math.max(6, Math.floor(px.length * 0.12)));
  // The letters of a thin pixel font cover less than that, and the ground would be taken for their colour.
  const far = px[Math.floor(px.length * 0.004)]?.[0] ?? 0;
  if (median(top.map((p) => p[0])) < 36 && far > 72) top = px.filter((p) => p[0] > 0.5 * far);
  // Thin strokes are mostly soft edge, a mixture of letter and background. Where the strongest third lies on the
  // same line from the background colour, only farther out, it is the true colour; else it is something else, such as a light.
  const core = top.slice(0, Math.max(4, Math.floor(top.length / 3)));
  if (alike(bg, middle(top), middle(core))) top = core;
  const fg = middle(top);
  return { bg, fg, tight, spread: Math.round(spread), contrast: Math.round(top.length ? median(top.map((p) => p[0])) / 3 : 0) };
}

/** Share of the pixels in this box that have about this colour. Quick, to notice that a row has taken on another look. */
export function share({ data, width, height }, { x, y, w, h }, [r, g, b]) {
  const x0 = Math.max(0, Math.round(x)), x1 = Math.min(width, Math.round(x + w)), y0 = Math.max(0, Math.round(y)), y1 = Math.min(height, Math.round(y + h));
  let n = 0, all = 0;
  for (let j = y0; j < y1; j += 2) for (let i = (j * width + x0) * 4, end = (j * width + x1) * 4; i < end; i += 8, all++) if (Math.abs(data[i] - r) < 40 && Math.abs(data[i + 1] - g) < 40 && Math.abs(data[i + 2] - b) < 40) n++;
  return all ? n / all : 0;
}

const TALL = /[\p{Lu}\p{Nd}bdfhkltбёйф!?|/([]/u, DEEP = /[gjpqyQçşрудцщф()[\]|]/u, HAN = /\p{Script=Han}/u, KANA = /[\p{Script=Hiragana}\p{Script=Katakana}]/u, HANGUL = /\p{Script=Hangul}/u;
/**
 * The size of the type in pixels, as a stylesheet would give it, measured on the letters themselves; 0 if that fails.
 * The boxes found around a row differ by a third from one reading to the next, the letters in them do not.
 */
export function typeSize(img, box, { fg, bg }, text) {
  const { data, width, height } = img, way = fg.map((v, i) => v - bg[i]), length = way.reduce((s, v) => s + v * v, 0);
  if (!length) return 0;
  const x0 = Math.max(0, Math.floor(box.x)), x1 = Math.min(width, Math.ceil(box.x + box.w)), y0 = Math.max(0, Math.floor(box.y - 0.1 * box.h)), y1 = Math.min(height, Math.ceil(box.y + 1.1 * box.h));
  const rows = [];
  for (let y = y0; y < y1; y++) {
    let n = 0;
    for (let x = x0, i = (y * width + x0) * 4; x < x1; x++, i += 4) {
      const t = ((data[i] - bg[0]) * way[0] + (data[i + 1] - bg[1]) * way[1] + (data[i + 2] - bg[2]) * way[2]) / length;
      if (t > 0.5 && t < 1.6) n++;
    }
    rows.push(n);
  }
  const most = [...rows].sort((a, b) => b - a)[2] ?? 0;
  const letters = text.replace(/[^\p{L}\p{N}]/gu, ''), small = letters.match(/\p{Ll}/gu)?.length ?? 0;
  // From the fullest row outwards until there is nothing for a while: what comes then is an accent, a line, or something else in that colour.
  const peak = rows.indexOf(Math.max(...rows)), apart = (HAN.test(letters) || KANA.test(letters) || HANGUL.test(letters) ? 0.2 : /[\p{Lu}\p{N}bdfhklt]/u.test(letters) ? 0.07 : 0.15) * box.h;
  const reach = (step) => { let last = peak; for (let i = peak + step, gap = 0; i in rows && gap <= apart; i += step) if (rows[i] && rows[i] >= 0.03 * most) { last = i; gap = 0; } else gap++; return last; };
  const from = reach(-1), body = rows.slice(from, reach(1) + 1);
  const span = (share) => body.findLastIndex((n) => n >= share * most) - body.findIndex((n) => n >= share * most) + 1;
  // Chinese characters and Korean letters fill nearly the whole height, kana four fifths of it. Others are measured from top to bottom, and where
  // there are many small letters, by the clear band as high as an x, unless capitals or something behind the text widen it.
  const whole = HAN.test(letters) ? span(0.08) / 0.9 : KANA.test(letters) ? span(0.08) / 0.8 : HANGUL.test(letters) ? span(0.08) / 0.96 : span(0.03) / ((TALL.test(letters) ? 0.72 : 0.52) + (DEEP.test(text) ? 0.21 : 0) + (/\p{Lu}[\u0300-\u030c]/u.test(letters.normalize('NFD')) ? 0.2 : 0)); // Č, É
  const band = small >= 10 ? span(0.5) / 0.52 : 0;
  const size = band && band < 1.33 * whole ? band : whole;
  return size > 0.45 * box.h && size < 1.15 * box.h ? size : 0;
}

/**
 * Where the letters are: for every cell of a grid, how much of it has one of the given colours (0..255).
 * Whatever moves behind the text hardly shows up here, so it tells whether the text itself has changed.
 * @param {{ fg: number[], contrast: number }[]} colours
 */
export function ink(img, colours, w, h) {
  const { data, width, height } = img;
  const hits = new Uint16Array(w * h), all = new Uint16Array(w * h);
  const column = new Uint16Array(width);
  for (let x = 0; x < width; x++) column[x] = Math.min(w - 1, Math.floor((x * w) / width));
  const cs = colours.map(({ fg, contrast }) => [...fg, Math.max(18, Math.min(60, contrast * 0.35))]);
  for (let y = 0; y < height; y += 2) {
    const row = Math.min(h - 1, Math.floor((y * h) / height)) * w;
    for (let x = (y >> 1) & 1; x < width; x += 2) {
      const i = (y * width + x) * 4, c = row + column[x];
      all[c]++;
      for (const [r, g, b, tolerance] of cs) {
        if (Math.abs(data[i] - r) < tolerance && Math.abs(data[i + 1] - g) < tolerance && Math.abs(data[i + 2] - b) < tolerance) { hits[c]++; break; }
      }
    }
  }
  const out = new Uint8Array(w * h);
  for (let c = 0; c < out.length; c++) out[c] = all[c] ? (hits[c] * 255) / all[c] : 0;
  return out;
}

/** The picture with nothing in it but what has the colour of the text: light letters on an even dark ground. */
export function onlyInk({ data, width, height }, colours) {
  const out = new Uint8ClampedArray(data.length).fill(255);
  const cs = colours.map(({ fg, contrast }) => [...fg, Math.max(30, Math.min(110, contrast * 0.6))]);
  for (let i = 0; i < data.length; i += 4) {
    let v = 0;
    for (const [r, g, b, reach] of cs) v = Math.max(v, 1 - Math.max(Math.abs(data[i] - r), Math.abs(data[i + 1] - g), Math.abs(data[i + 2] - b)) / reach);
    out[i] = out[i + 1] = out[i + 2] = 30 + 225 * v;
  }
  return { data: out, width, height };
}

/**
 * Do two pictures show the same letters inside this box? Every second pixel is compared: has it the colour
 * of the text in both, or in neither? The differences are counted in cells half a line wide, so that a
 * single other letter in a long line is noticed.
 */
export function sameLetters(a, b, box, color) {
  if (a.width !== b.width || a.height !== b.height || !color) return false;
  const x0 = Math.max(0, Math.floor(box.x)), y0 = Math.max(0, Math.floor(box.y));
  const x1 = Math.min(a.width, Math.ceil(box.x + box.w)), y1 = Math.min(a.height, Math.ceil(box.y + box.h));
  const size = Math.max(4, box.h / 2), cells = Math.ceil((x1 - x0) / size);
  const other = new Uint16Array(cells), all = new Uint16Array(cells);
  const [r, g, b_] = color.fg, t = Math.max(18, Math.min(60, color.contrast * 0.35));
  const is = (d, i) => Math.abs(d[i] - r) < t && Math.abs(d[i + 1] - g) < t && Math.abs(d[i + 2] - b_) < t;
  for (let y = y0; y < y1; y++) {
    for (let x = x0 + (y & 1); x < x1; x += 2) {
      const i = (y * a.width + x) * 4, c = Math.floor((x - x0) / size);
      all[c]++;
      if (is(a.data, i) !== is(b.data, i)) other[c]++;
    }
  }
  return other.every((n, c) => n <= all[c] * 0.09);
}

/** Stricter, and without knowing the colour of the text, which is hard to measure on two thin letters: has hardly a pixel changed? */
export function stillThere(a, b, box) {
  if (a.width !== b.width || a.height !== b.height) return false;
  const x0 = Math.max(0, Math.floor(box.x)), x1 = Math.min(a.width, Math.ceil(box.x + box.w)), y0 = Math.max(0, Math.floor(box.y)), y1 = Math.min(a.height, Math.ceil(box.y + box.h));
  let other = 0;
  for (let y = y0; y < y1; y++) for (let x = x0, i = (y * a.width + x0) * 4; x < x1; x++, i += 4) if (Math.abs(a.data[i] - b.data[i]) > 40 || Math.abs(a.data[i + 1] - b.data[i + 1]) > 40 || Math.abs(a.data[i + 2] - b.data[i + 2]) > 40) other++;
  return other < 0.01 * (x1 - x0) * (y1 - y0);
}

/**
 * Is there another letter right beside the box, in the colour of the text? Then returns the box with that letter, else null.
 * @param {number} side  -1 looks to the left, 1 to the right  @param {number} room  pixels up to the next box
 */
export function widen(img, box, { fg, contrast }, side, room = Infinity) {
  const { data, width, height } = img, t = Math.max(18, Math.min(60, contrast * 0.35)), { h } = box;
  const y0 = Math.max(0, Math.round(box.y + 0.08 * h)), y1 = Math.min(height, Math.round(box.y + 0.92 * h));
  const from = side < 0 ? Math.round(box.x) - 1 : Math.round(box.x + box.w), span = Math.round(Math.min(1.2 * h, room));
  const above = Math.max(0, Math.round(box.y - 0.3 * h)), below = Math.min(height, Math.round(box.y + 1.3 * h));
  const inked = (x, from, to) => { let n = 0; for (let y = from, i = (from * width + x) * 4; y < to; y++, i += width * 4) n += Math.abs(data[i] - fg[0]) <= t && Math.abs(data[i + 1] - fg[1]) <= t && Math.abs(data[i + 2] - fg[2]) <= t; return n; };
  let first = -1, last = -1, count = 0, top = y1, bottom = y0;
  for (let k = 0; k < span; k++) {
    const x = from + side * k;
    if (x < 0 || x >= width) break;
    if (inked(x, above, below) === below - above) break; // runs on above and below the row: the border of the window
    let n = 0;
    for (let y = y0, i = (y0 * width + x) * 4; y < y1; y++, i += width * 4) {
      if (Math.abs(data[i] - fg[0]) > t || Math.abs(data[i + 1] - fg[1]) > t || Math.abs(data[i + 2] - fg[2]) > t) continue;
      n++; top = Math.min(top, y); bottom = Math.max(bottom, y);
    }
    if (n) { if (first < 0) first = k; last = k; count += n; } else if (last >= 0 && k - last > 0.32 * h) break; // in pixel fonts a narrow letter has wide gaps on both sides
  }
  // The sign for the next page is smaller than a letter, and what runs on without an end is a frame.
  if (first < 0 || last >= 1.15 * h || Math.max(last - first, bottom - top) < 0.35 * h || count < 0.015 * h * h) return null;
  const more = Math.min(last + 1 + 0.12 * h, room), x = side < 0 ? Math.max(0, box.x - more) : box.x;
  return { ...box, x, w: side < 0 ? box.x + box.w - x : Math.min(width - x, box.w + more) };
}
