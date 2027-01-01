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

/** The background along the edge of a box that is larger than the text by pad on every side. What lies inside one of the others does not count; kept: how much of the edge is left then. */
function around({ data, width, height }, box, pad, others = []) {
  const x0 = Math.max(0, Math.floor(box.x - pad)), x1 = Math.min(width - 1, Math.ceil(box.x + box.w + pad));
  const y0 = Math.max(0, Math.floor(box.y - pad)), y1 = Math.min(height - 1, Math.ceil(box.y + box.h + pad));
  const edge = [[], [], []];
  let all = 0;
  const push = (x, y) => {
    all++;
    if (others.some((o) => x >= o.x && x <= o.x + o.w && y >= o.y && y <= o.y + o.h)) return;
    const i = (y * width + x) * 4; edge[0].push(data[i]); edge[1].push(data[i + 1]); edge[2].push(data[i + 2]);
  };
  const step = Math.max(1, Math.floor((x1 - x0) / 80));
  for (let x = x0; x <= x1; x += step) { push(x, y0); push(x, y1); }
  for (let y = y0; y <= y1; y++) { push(x0, y); push(x1, y); }
  const bg = edge.map((v) => median(v.slice()));
  let spread = 0;
  for (let i = 0; i < edge[0].length; i++) {
    spread += Math.abs(edge[0][i] - bg[0]) + Math.abs(edge[1][i] - bg[1]) + Math.abs(edge[2][i] - bg[2]);
  }
  const same = edge[0].reduce((n, _, i) => n + edge.every((v, k) => Math.abs(v[i] - bg[k]) < 30), 0) / edge[0].length;
  return { x0, x1, y0, y1, bg, same, spread: spread / (edge[0].length * 3), kept: edge[0].length / all };
}

/** That edge, drawn in above and below the text as far as another row of text reaches into it. */
function between(r, box, others) {
  let { y0, y1 } = r;
  for (const o of others) {
    if (o.x >= r.x1 || o.x + o.w <= r.x0) continue;
    if (o.y + o.h / 2 < box.y) y0 = Math.max(y0, Math.min(Math.floor(box.y), Math.ceil(o.y + o.h)));
    if (o.y + o.h / 2 > box.y + box.h) y1 = Math.min(y1, Math.max(Math.ceil(box.y + box.h), Math.floor(o.y)));
  }
  return { ...r, y0, y1 };
}

/** Characters with a stroke along all four sides. Between U+56D7 and U+571E stand all those with a frame around them. */
const CLOSED = /^[ロ口日曰目田四西酉面画函冒昌晶吕呂留\u56d7-\u571e]$/u;
/**
 * Does something begin between this edge and the letters: a bar that is hardly larger than they are, or a frame? r: the edge, and its colour; closer: colours seen most a little further in.
 * Returns { bg, bar, x0, x1, y0, y1, size }: the ground right behind the letters, whether it is another one than outside, where it is, and on how many pixels it can be seen; or null.
 */
function behind({ data, width }, r, closer = [], text = '') {
  const w = r.x1 - r.x0 + 1, h = r.y1 - r.y0 + 1, at = (x, y) => ((r.y0 + y) * width + r.x0 + x) * 4;
  const near = (x, y, c, by) => { const i = at(x, y); return Math.abs(data[i] - c[0]) <= by && Math.abs(data[i + 1] - c[1]) <= by && Math.abs(data[i + 2] - c[2]) <= by; };
  const same = (a, b) => a.every((v, k) => Math.abs(v - b[k]) <= 35), result = (bg, bar, size, x0, x1, y0, y1) => ({ bg, bar, size, x0: r.x0 + x0, x1: r.x0 + x1, y0: r.y0 + y0, y1: r.y0 + y1 });
  /** The first and the last row and column with more than one pixel of this colour, or of any other, and more than this share of their length. */
  const extent = ([a, c, d], by, other, high, wide) => {
    const rows = new Uint16Array(h), columns = new Uint16Array(w);
    for (let y = 0; y < h; y++) {
      for (let x = 0, i = at(0, y); x < w; x++, i += 4) if ((Math.abs(data[i] - a) <= by && Math.abs(data[i + 1] - c) <= by && Math.abs(data[i + 2] - d) <= by) !== other) { rows[y]++; columns[x]++; }
    }
    const ends = (list, least) => [list.findIndex((n) => n > Math.max(1, least)), list.findLastIndex((n) => n > Math.max(1, least))];
    return { rows, columns, y: ends(rows, high * w), x: ends(columns, wide * h) };
  };
  /** The colour that two rows show most, between two columns. */
  const typical = (rows, from, to) => [0, 1, 2].map((k) => { const v = []; for (const y of rows) for (let x = from; x <= to; x++) v.push(data[at(x, y) + k]); return median(v); });
  const { y: [top, bottom], x: [left, right] } = extent(r.bg, 35, true, 0.1, 0.1);
  if (top < 0 || left < 0 || bottom - top < 6 || right - left < 6) return null;

  /** A bar runs along its upper and lower side without a gap, and shows above or below every letter. Bold type covers as much, but between the letters there is the ground. */
  const look = (colour) => {
    if (same(colour, r.bg)) return null;
    // Narrow enough to leave the ground out.
    const by = Math.min(40, 0.6 * Math.max(...colour.map((v, k) => Math.abs(v - r.bg[k])))), own = extent(colour, by, false, 0.25, 0), [t, b] = own.y, [l, q] = own.x, wide = q - l + 1, high = b - t + 1;
    if (t < 0 || l < 0 || high < 0.7 * (bottom - top + 1)) return null;
    const least = (list, i, j) => Math.min(Math.max(list[i], list[i + 1]), Math.max(list[j], list[j - 1])), single = wide <= 1.6 * high;
    let gaps = 0, all = 0;
    for (let x = l; x <= q; x++) { all += own.columns[x]; if (!own.columns[x] && near(x, t, r.bg, 60) && near(x, b, r.bg, 60)) gaps++; }
    // Letters that reach one of its sides cover some of it there.
    if (gaps > 0.01 * wide || Math.max(own.rows[t], own.rows[t + 1], own.rows[b], own.rows[b - 1]) <= 0.8 * wide || least(own.rows, t, b) <= (single ? 0.8 : 0.5) * wide) return null;
    // Right inside of a frame, or of a line above and one below, nothing of its colour is left on any of the four sides.
    const m = Math.max(3, Math.round(0.2 * high)), share = (row, k, c = colour, off = by) => { let n = 0, z = 0; for (let i = (row ? l : t) + m; i <= (row ? q : b) - m; i++, z++) n += row ? near(i, k, c, off) : near(k, i, c, off); return z ? n / z : 1; };
    const [y0, y1, x0, x1] = [[true, t, 1], [true, b, -1], [false, l, 1], [false, q, -1]].map(([row, k, step]) => { for (let n = 0; n < 0.3 * high && share(row, k) > 0.8; n++) k += step; return [k, k + step].find((i) => share(row, i) <= 0.01) ?? -1; });
    const letter = CLOSED.test(text);
    if (y0 >= 0 && y1 > y0 + 4 && x0 >= 0 && x1 > x0 + 4) {
      const right = (k) => typical([y0 + k, y1 - k], l + m, q - m), far = (c) => c.reduce((sum, v, k) => sum + Math.abs(v - r.bg[k]), 0);
      let bg = right(1);
      const further = far(bg) > far(colour), mixed = alike(r.bg, bg, colour);
      // Next to a soft edge there is a mixture of both.
      if (mixed && further && !same(bg, colour)) return look(bg);
      if (mixed && !further && same(right(2), r.bg)) bg = r.bg;
      let some = 0;
      for (let y = y0 + 2; y <= y1 - 2; y++) for (let x = x0 + 2; x <= x1 - 2; x++) some += !near(x, y, bg, 60);
      const size = (y1 - y0 + 1) * (x1 - x0 + 1) - some;
      if (some < 0.02 * (y1 - y0) * (x1 - x0)) return null; // empty: the strokes of "口" or "二"
      // The strokes of "国" are such a frame, too. In a bar they stand out more than it does.
      if (letter && further && !same(bg, colour)) return result(colour, true, all, l, q, t, b);
      if (letter && (mixed || same(bg, colour))) return result(r.bg, false, size, x0, x1, y0, y1);
      if (!same(bg, colour)) return result(bg, !same(bg, r.bg), size, x0, x1, y0, y1);
    }
    // Between underlined letters and the line there is an empty row. In a bar letters with their shadows may fill one, but they are never missing in it.
    if (!single) for (let y = t + 1; y < b; y++) if (share(true, y) <= 0.01 && share(true, y, r.bg, 60) > 0.85) return null;
    // A single letter has no gaps, but only few run along all four sides, as "日" does.
    return !single || (least(own.columns, l, q) > 0.8 * high && (text ? !letter : all > 0.6 * wide * high)) ? result(colour, true, all, l, q, t, b) : null;
  };
  // Its outermost rows may be mixed with the ground or belong to something else, and further in the letters may cover it.
  return [typical([top, bottom], left, right), typical([top + 1, bottom - 1], left + 1, right - 1), ...closer].map(look).reduce((best, one) => (one && one.size > (best?.size ?? 0) ? one : best), null);
}

/**
 * Letters with an edge or a shadow have two colours, and in front of a bright scene the dark edge stands out more than white letters do.
 * Which of the two are the letters? Those that lie inside the other, or at its left: shadows fall to the right.
 * Only for more than one character: a single one may be a frame itself. fg: the colour that stands out. Returns the other one and whether it is that of the letters, or null if there are no two.
 */
function secondColour({ data, width }, { x0, x1, y0, y1 }, h, fg, bg) {
  const off = (i, c) => Math.max(Math.abs(data[i] - c[0]), Math.abs(data[i + 1] - c[1]), Math.abs(data[i + 2] - c[2]));
  const wide = Math.max(3, Math.round(0.22 * h)), found = [];
  let gaps = 0;
  // In every narrow gap between two pieces of the first colour: the point that is farthest from it.
  for (let y = y0; y <= y1; y++) for (let x = x0, i = (y * width + x0) * 4, last = -1; x <= x1; x++, i += 4) {
    if (off(i, fg) >= 60) continue;
    if (last >= 0 && x - last > 1 && x - last - 1 <= wide) {
      let far = 0, at = 0;
      for (let j = (y * width + last + 1) * 4; j < i; j += 4) if (off(j, fg) > far) { far = off(j, fg); at = j; }
      gaps++;
      if (off(at, bg) > 30) found.push([far, data[at], data[at + 1], data[at + 2]]);
    }
    last = x;
  }
  if (found.length < Math.max(8, 0.45 * gaps)) return null;
  found.sort((a, b) => b[0] - a[0]);
  const colour = [1, 2, 3].map((k) => median(found.slice(0, Math.ceil(found.length / 3)).map((p) => p[k])));
  if (found.filter((p) => colour.every((v, k) => Math.abs(p[k + 1] - v) < 40)).length < 0.45 * gaps) return null; // only the scene, now this and now that
  // Pieces of the first and of the second colour along every row of pixels: how many there are, how many lie between two of the other, how many have one at the left.
  const all = [0, 0], inside = [0, 0], follows = [0, 0];
  for (let y = y0; y <= y1; y++) for (let x = x0, i = (y * width + x0) * 4, kind = -1, end = -9, joined = false; x <= x1; x++, i += 4) {
    const now = off(i, fg) < 60 ? 0 : off(i, colour) < 45 ? 1 : -1;
    if (now < 0) continue;
    if (now !== kind || x > end + 1) {
      const meets = now === 1 - kind && x - end < 4;
      if (meets) { follows[now]++; if (joined) inside[kind]++; }
      all[now]++; kind = now; joined = meets;
    }
    end = x;
  }
  const [a, b] = inside.map((n, k) => n / Math.max(1, all[k])), shadow = Math.max(a, b) < 0.4;
  if (b - a > 0.5 || (shadow && follows[0] > 2.5 * follows[1])) return { colour, letters: true };
  return a - b > 0.5 || (shadow && follows[1] > 2.5 * follows[0]) ? { colour, letters: false } : null;
}

/**
 * Colours of a piece of text: the background around it, the letters, and how even the
 * background is. The overlay uses them to look as if the game itself had drawn the translation.
 * box.text: what stands there, if that is known already. tight: there is no more room around the letters; calm: right at the letters the ground is even, though a little further out something else may begin;
 * edge: the colour the game draws around the letters or as their shadow, if that shows
 * @param {{x, y, w, h}[]} [others]  where the other rows stand
 */
export function textColors(img, box, others = []) {
  const { data, width } = img;
  // If that edge runs over something else, such as the border of a button, go closer to the letters.
  const pads = [Math.max(2, Math.round(box.h * 0.12)), 0, -Math.round(box.h * 0.1)], tries = [around(img, box, pads[0])];
  // Where rows stand close together, the edge runs through the letters of the next one. They say nothing about the ground of this one.
  const near = tries[0].spread > EVEN ? others.filter((o) => o.x < tries[0].x1 && o.x + o.w > tries[0].x0 && o.y < tries[0].y1 && o.y + o.h > tries[0].y0) : [], own = near.length ? around(img, box, pads[0], near) : null;
  // Of a row between two others only the edge at the left and at the right is left. That is enough if it shows one colour.
  if (own?.kept > 0.5 ? own.spread <= EVEN : own?.kept > 0.25 && own.spread <= 5) tries[0] = own;
  while (tries.at(-1).spread > EVEN && tries.length < pads.length) tries.push(around(img, box, pads[tries.length]));
  // It may also run along a frame or beside the end of a bar for the most part.
  if (tries.length === 1 && tries[0].spread > 11) { const closer = around(img, box, 0); if (closer.spread <= 5 && closer.bg.some((v, k) => Math.abs(v - tries[0].bg[k]) > 35)) tries.push(closer); }
  // A bar behind a selected entry may be hardly larger than the letters. Then that edge lies outside of it, and only further in the colour of the bar appears.
  const closer = () => [0.1, 0.16, 0.22].map((k) => around(img, box, -Math.round(box.h * k))).filter((r) => r.same > 0.5).map((r) => r.bg);
  const inner = (tries.length === 1 || tries.at(-1).spread > EVEN) && tries[0].spread < 45 && box.w > 0.8 * box.h ? behind(img, between(tries[0], box, others), closer(), box.text) : null;
  if (inner?.bar) tries.push({ ...around(img, box, -Math.round(box.h * 0.1)), bg: inner.bg, spread: Math.min(tries[0].spread, 11) });
  const tight = tries.length > 1 && tries.at(-1).spread <= EVEN; // there is no more room around the letters
  const { bg, spread, ...edge } = tight ? tries.at(-1) : tries[0];
  const x0 = Math.max(edge.x0, inner?.x0 ?? 0), y0 = Math.max(edge.y0, inner?.y0 ?? 0), x1 = Math.min(edge.x1, inner?.x1 ?? Infinity), y1 = Math.min(edge.y1, inner?.y1 ?? Infinity);
  // The edge may run half over the end of the bar, or over the bar behind the next row. That says nothing about the ground of this one.
  const calm = spread <= 11 || pads.slice(1).map((pad) => around(img, box, pad)).some((r) => r.spread <= 5 && r.bg.every((v, k) => Math.abs(v - bg[k]) < 20));
  // Letters: the pixels farthest from the background; take the median of the top 12 percent.
  const px = [];
  // Not at the very top and bottom, where the bar behind the next row may reach into the box. In a short word it would cover more than the letters.
  const first = Math.max(y0, Math.ceil(box.y + 0.08 * box.h)), end = Math.min(y1, Math.floor(box.y + 0.92 * box.h));
  const sx = Math.max(1, Math.floor((x1 - x0) / 160)), sy = Math.max(1, Math.floor((end - first) / 40));
  for (let y = first; y <= end; y += sy) {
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
  const fg = middle(top), contrast = Math.round(top.length ? median(top.map((p) => p[0])) / 3 : 0), second = contrast > 40 && box.w > 1.4 * box.h ? secondColour(img, { x0, x1, y0: first, y1: end }, box.h, fg, bg) : null;
  if (second?.letters) return { bg, fg: second.colour, edge: fg, tight, calm, spread: Math.round(spread), contrast: Math.max(26, Math.round(second.colour.reduce((s, v, k) => s + Math.abs(v - bg[k]), 0) / 3)) };
  return { bg, fg, ...(second && { edge: second.colour }), tight, calm, spread: Math.round(spread), contrast };
}

/**
 * Single Chinese characters that stand one below the other, "是" above "否", are found as one tall box, like a text that is written downwards.
 * Returns the place of each, or null if there are no even gaps between them.
 */
export function stacked(img, box) {
  if (box.h < 1.6 * box.w) return null;
  const { data, width, height } = img, { bg, fg } = textColors(img, box), least = Math.max(48, 0.35 * Math.max(...fg.map((v, k) => Math.abs(v - bg[k]))));
  const x0 = Math.max(0, Math.round(box.x)), x1 = Math.min(width, Math.round(box.x + box.w)), y0 = Math.max(0, Math.round(box.y)), y1 = Math.min(height, Math.round(box.y + box.h)), inked = [];
  for (let y = y0; y < y1; y++) {
    let some = false;
    for (let x = x0, i = (y * width + x0) * 4; x < x1 && !some; x++, i += 4) some = Math.abs(data[i] - bg[0]) > least || Math.abs(data[i + 1] - bg[1]) > least || Math.abs(data[i + 2] - bg[2]) > least;
    inked.push(some);
  }
  for (let n = 2; inked.length / n > 0.8 * box.w; n++) {
    const pitch = inked.length / n, ends = [0];
    for (let k = 1; k < n; k++) {
      const near = Array.from({ length: Math.ceil(0.5 * pitch) }, (_, i) => Math.round(k * pitch + (i % 2 ? 1 : -1) * Math.ceil(i / 2))); // the nearest first
      ends.push(near.find((y) => inked[y] === false));
    }
    ends.push(inked.length);
    if (ends.includes(undefined)) continue;
    // Each fills about a square. Two of them, or one and a half, are higher.
    const high = ends.slice(1).map((end, k) => { const part = inked.slice(ends[k], end); return part.lastIndexOf(true) - part.indexOf(true) + 1; });
    if (high.every((h, k) => h < 0.92 * box.w && inked.slice(ends[k], ends[k + 1]).includes(true))) return high.map((_, k) => { const h = Math.min(pitch, box.w); return { ...box, y: box.y + (k + 0.5) * pitch - h / 2, h }; });
  }
  return null;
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

const ACROSS = 2, DOWN = 3, STEP = 60; // pixels between samples; step in one of the three colours, 0..255, that makes an edge
/**
 * Letters of any colour have many strong edges that stay where they are. Those of a scene that moves wander, and where it is even there are none.
 * Follows the edges from picture to picture.
 */
export class Edges {
  /** @param {{ data, width, height }} image  the next picture of the same place */
  look(image) {
    const now = Edges.#of(image);
    if (this.sign?.length !== now.length) Object.assign(this, { sign: now, age: new Uint8Array(now.length), width: image.width, height: image.height });
    else {
      const { sign, age } = this;
      for (let i = 0; i < now.length; i++) age[i] = now[i] && now[i] === sign[i] ? Math.min(255, age[i] + 1) : 0;
      this.sign = now;
    }
  }

  /** For each sample: does the colour that changes most get brighter (1) or darker (-1) here from left to right, or does none change much (0)? */
  static #of({ data, width, height }) {
    const w = Math.max(1, Math.floor(width / ACROSS) - 1), h = Math.ceil(height / DOWN), out = new Int8Array(w * h);
    for (let y = 0; y < h; y++) {
      let i = y * DOWN * width * 4;
      for (let x = 0, o = y * w; x < w; x++, o++, i += ACROSS * 4) {
        const r = data[i + ACROSS * 4] - data[i], g = data[i + ACROSS * 4 + 1] - data[i + 1], b = data[i + ACROSS * 4 + 2] - data[i + 2];
        const up = Math.max(r, g, b), down = -Math.min(r, g, b);
        if (up > STEP || down > STEP) out[o] = up > down ? 1 : -1;
      }
    }
    return out;
  }

  /** How many edges are there in each square of this size: those that have been there for so many pictures, or all of an earlier picture (its `sign`)?  Returns { count, full }; full: samples in a square. */
  squares(size, since, sign = this.sign) {
    const sw = Math.max(1, Math.floor(this.width / ACROSS) - 1), sh = Math.ceil(this.height / DOWN), a = Math.max(1, Math.round(size / ACROSS)), b = Math.max(1, Math.round(size / 2 / DOWN)), w = Math.ceil(sw / a), count = new Uint16Array(w * Math.ceil(sh / b));
    for (let y = 0; y < sh; y++) for (let x = 0, row = Math.floor(y / b) * w; x < sw; x++) if (sign[y * sw + x] && (!since || this.age[y * sw + x] >= since)) count[row + Math.floor(x / a)]++;
    return { count, full: a * b };
  }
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
  if (other.some((n, c) => n > all[c] * 0.09)) return false;
  // A full stop that has joined them is far too small for that. Is there more behind the last letter than before?
  const right = Math.min(a.width, Math.ceil(x1 + 0.3 * box.h)), inked = (p, x) => { let n = 0; for (let y = y0; y < y1; y++) if (is(p.data, (y * a.width + x) * 4)) n++; return n; };
  let end = right, more = 0;
  while (end > x0 && inked(a, end - 1) < 2) end--;
  for (let x = end + 1; x < right; x++) more += inked(b, x) - inked(a, x);
  return more < 2;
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
