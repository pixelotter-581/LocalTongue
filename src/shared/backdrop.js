// Takes the original letters out of a picture, so that a translation can stand in front of the game itself
// instead of on a plate. What is behind the letters is worked out from the picture around them, a little blurred:
// that hides what is left of the old letters and makes the new ones easy to read.

/** Average over 2 r + 1 neighbours along one axis, for four values per cell. */
function smear(from, to, lines, length, lineStep, step, r) {
  const share = 1 / (2 * r + 1), s = step * 4;
  for (let line = 0; line < lines; line++) {
    const start = line * lineStep * 4, last = start + (length - 1) * s;
    let a = 0, b = 0, c = 0, d = 0;
    for (let i = start, k = 0; k < r && i <= last; k++, i += s) { a += from[i]; b += from[i + 1]; c += from[i + 2]; d += from[i + 3]; }
    for (let o = start, add = start + r * s, drop = start - (r + 1) * s; o <= last; o += s, add += s, drop += s) {
      if (add <= last) { a += from[add]; b += from[add + 1]; c += from[add + 2]; d += from[add + 3]; }
      if (drop >= start) { a -= from[drop]; b -= from[drop + 1]; c -= from[drop + 2]; d -= from[drop + 3]; }
      to[o] = a * share; to[o + 1] = b * share; to[o + 2] = c * share; to[o + 3] = d * share;
    }
  }
}

/** Weighted averages (colour times weight, weight) at several reaches; the closer one counts more wherever it has seen enough. */
function fill(cells, w, h, reaches) {
  const out = new Float32Array(cells.length);
  let a = Float32Array.from(cells), b = new Float32Array(cells.length);
  for (const [n, r] of reaches.entries()) {
    // Each level goes on from the one before.
    for (let pass = 0; pass < 2; pass++) { smear(a, b, h, w, w, 1, r); smear(b, a, w, h, 1, w, r); }
    const k = 0.02 ** n;
    for (let i = 0; i < out.length; i++) out[i] += k * a[i];
  }
  for (let i = 0; i < out.length; i += 4) { const s = out[i + 3]; if (s > 0) { out[i] /= s; out[i + 1] /= s; out[i + 2] /= s; } }
  return out;
}

/** How far apart two colours are: the sum over red, green and blue. */
const apart = (a, b, i) => Math.abs(a[i] - b[i]) + Math.abs(a[i + 1] - b[i + 1]) + Math.abs(a[i + 2] - b[i + 2]);

/**
 * @param {{ data, width, height }} img
 * @param {{ x, y, w, h, color }[]} texts  boxes around pieces of text, each with the colour of its letters
 * @param {number} tall  height of one row of letters
 * @param {number} [coarse]  2 makes half as many cells in each direction, in a third of the time
 * @returns {{ x, y, w, h, width, height, data }}  a coarser picture (width by height) for the place x, y, w, h: solid behind the text, clear at its edge
 */
export function withoutLetters(img, texts, tall, coarse = 1) {
  // The sign for "go on" often stands right behind the last letter; it would blink in the middle of a longer translation.
  const boxes = texts.map((t) => ({ l: t.x - 0.15 * tall, t: t.y - 0.05 * tall, r: t.x + t.w + 0.9 * tall, b: t.y + t.h + 0.05 * tall, own: t, fg: t.color.fg, reach: Math.min(110, Math.max(Math.min(30, t.color.contrast), t.color.contrast * 0.6)) })); // never so far that the ground itself counts as letters
  const cell = Math.max(1, Math.min(4, Math.round(tall / 16))), margin = 0.5 * tall;
  const x0 = Math.max(0, Math.floor(Math.min(...boxes.map((b) => b.l)) - margin)), y0 = Math.max(0, Math.floor(Math.min(...boxes.map((b) => b.t)) - margin));
  const x1 = Math.min(img.width, Math.ceil(Math.max(...boxes.map((b) => b.r)) + margin)), y1 = Math.min(img.height, Math.ceil(Math.max(...boxes.map((b) => b.b)) + margin));
  let w = Math.max(1, Math.floor((x1 - x0) / cell)), h = Math.max(1, Math.floor((y1 - y0) / cell)), size = cell;

  // Each cell: the average of what does not have the colour of the letters.
  const LETTER = 1, FRAME = 2;
  let plain = new Float32Array(w * h * 4), away = new Float32Array(w * h);
  const kind = new Uint8Array(w * h), own = new Uint8Array(w * h);
  for (let cy = 0; cy < h; cy++) for (let cx = 0; cx < w; cx++) {
    const px = x0 + cx * cell, py = y0 + cy * cell, mx = px + cell / 2, my = py + cell / 2, o = cy * w + cx;
    let r = 0, g = 0, bl = 0, n = 0, near = Infinity, box = boxes[0];
    for (const b of boxes) {
      const dx = Math.max(b.l - mx, 0, mx - b.r), dy = Math.max(b.t - my, 0, my - b.b), d = Math.sqrt(dx * dx + dy * dy);
      if (d < near) { near = d; box = b; }
      if (mx > b.own.x && mx < b.own.x + b.own.w && my > b.own.y && my < b.own.y + b.own.h) own[o] = 1;
    }
    away[o] = Math.min(near, margin);
    const { fg, reach } = box;
    for (let y = py; y < py + cell; y++) for (let i = (y * img.width + px) * 4, end = i + cell * 4; i < end; i += 4) {
      const p = img.data[i], q = img.data[i + 1], s = img.data[i + 2];
      if (Math.abs(p - fg[0]) < reach && Math.abs(q - fg[1]) < reach && Math.abs(s - fg[2]) < reach) kind[o] = LETTER;
      else { r += p; g += q; bl += s; n++; }
    }
    if (n) { plain[o * 4] = r / n; plain[o * 4 + 1] = g / n; plain[o * 4 + 2] = bl / n; plain[o * 4 + 3] = 1; }
  }
  // Many windows have a border in the colour of the letters. It goes on well beyond the text: follow it from there up to the text.
  const border = [];
  for (let o = 0; o < kind.length; o++) if (kind[o] === LETTER && away[o] > 0.3 * tall) { kind[o] = FRAME; border.push(o); }
  for (let o; (o = border.pop()) !== undefined;) {
    const cx = o % w, cy = (o - cx) / w;
    for (let y = Math.max(0, cy - 1); y <= Math.min(h - 1, cy + 1); y++) for (let x = Math.max(0, cx - 1); x <= Math.min(w - 1, cx + 1); x++) {
      const p = y * w + x;
      if (kind[p] === LETTER && !own[p]) { kind[p] = FRAME; border.push(p); }
    }
  }
  // Right beside a letter its soft edge is mixed in: leave those cells out as well.
  const beside = Math.max(1, Math.round((0.07 * tall) / cell));
  let keep = new Uint8Array(w * h);
  for (let cy = 0; cy < h; cy++) for (let cx = 0; cx < w; cx++) {
    const k = kind[cy * w + cx];
    if (!k) continue;
    for (let y = Math.max(0, cy - beside); y <= Math.min(h - 1, cy + beside); y++) {
      const from = y * w + Math.max(0, cx - beside), to = y * w + Math.min(w, cx + beside + 1);
      plain.fill(0, from * 4, to * 4);
      if (k === FRAME) keep.fill(1, from, to);
    }
  }
  // The letters are known exactly by now. What follows is a blur, and that can do with larger cells.
  if (coarse > 1) { ({ plain, away, keep, w, h } = larger({ plain, away, keep, w, h }, coarse)); size *= coarse; }
  // Words in a second colour, outlines and shadows are still there. They stand out from what is around them, so they count for little.
  // On an even ground a little is enough to stand out, in front of a lively scene it takes more.
  const steps = (list) => list.map((r) => Math.max(1, Math.round((r * tall) / size)));
  const inside = Float32Array.from(plain);
  for (let o = 0; o < away.length; o++) if (away[o] > 0) inside.fill(0, o * 4, o * 4 + 4);
  // First everything that stands out clearly, measured against all of it; then the rest, measured against what was left.
  let around = fill(inside, w, h, steps([0.6])), limit = 90;
  for (const strict of [false, true]) {
    if (strict) {
      const off = new Float32Array(Math.ceil(away.length / 5));
      let n = 0;
      for (let o = 0, i = 0; o < away.length; o += 5, i += 20) if (away[o] === 0 && plain[i + 3]) off[n++] = apart(plain, around, i);
      limit = Math.max(24, Math.min(90, 4 * (n ? off.subarray(0, n).sort()[n >> 1] : 0)));
    }
    for (let o = 0, i = 0; o < away.length; o++, i += 4) {
      if (away[o] > 0 || !plain[i + 3]) continue;
      const weight = Math.max(0.002, 1 - (apart(plain, around, i) / limit) ** 2);
      inside[i] = plain[i] * weight; inside[i + 1] = plain[i + 1] * weight; inside[i + 2] = plain[i + 2] * weight; inside[i + 3] = weight;
    }
    if (!strict) around = fill(inside, w, h, steps([0.35, 0.9]));
  }
  // Around the text: in front of a lively scene the patch fades away softly. In a plain box whatever looks different stays as it is.
  const agree = new Float32Array(w * h).fill(1), loose = 60 * (limit / 24) ** 2;
  for (let o = 0, i = 0; o < away.length; o++, i += 4) {
    if (keep[o]) { agree[o] = 0; continue; }
    if (away[o] === 0 || !plain[i + 3]) continue;
    agree[o] = Math.max(0, Math.min(1, 1.5 - apart(plain, around, i) / loose));
    const weight = Math.max(0.002, agree[o]);
    inside[i] = plain[i] * weight; inside[i + 1] = plain[i + 1] * weight; inside[i + 2] = plain[i + 2] * weight; inside[i + 3] = weight;
  }
  const smooth = fill(inside, w, h, steps([0.1, 0.3, 0.9])), data = new Uint8ClampedArray(w * h * 4);
  for (let o = 0, i = 0; o < away.length; o++, i += 4) {
    data[i] = smooth[i]; data[i + 1] = smooth[i + 1]; data[i + 2] = smooth[i + 2];
    data[i + 3] = smooth[i + 3] > 0 ? 255 * agree[o] * (1 - away[o] / margin) : 0;
  }
  return { x: x0, y: y0, w: w * size, h: h * size, width: w, height: h, data };
}

/** Puts n by n cells together: the average of what is known, the distance from the text of the closest one, and kept free if one of them is. */
function larger({ plain, away, keep, w, h }, n) {
  const W = Math.ceil(w / n), H = Math.ceil(h / n), out = { plain: new Float32Array(W * H * 4), away: new Float32Array(W * H).fill(Infinity), keep: new Uint8Array(W * H), w: W, h: H };
  for (let y = 0, o = 0; y < h; y++) for (let x = 0; x < w; x++, o++) {
    const p = Math.floor(y / n) * W + Math.floor(x / n), i = o * 4, k = p * 4;
    if (away[o] < out.away[p]) out.away[p] = away[o];
    if (keep[o]) out.keep[p] = 1;
    if (plain[i + 3]) { out.plain[k] += plain[i]; out.plain[k + 1] += plain[i + 1]; out.plain[k + 2] += plain[i + 2]; out.plain[k + 3]++; }
  }
  for (let k = 0; k < out.plain.length; k += 4) { const s = out.plain[k + 3]; if (s) { out.plain[k] /= s; out.plain[k + 1] /= s; out.plain[k + 2] /= s; out.plain[k + 3] = 1; } }
  return out;
}

/** Mean distance in colour between the letters and what lies around the text right now. */
function standsOut({ data }, { color: { fg, contrast }, rim }) {
  if (!rim.length) return contrast;
  return fg.reduce((sum, v, k) => sum + Math.abs(v - rim.map((i) => data[i + k]).sort((a, b) => a - b)[rim.length >> 1]), 0) / 3;
}

/** Bright or dark: what the eye notices first when the scene behind a text changes. */
const light = (d, i) => (d[i] + 2 * d[i + 1] + d[i + 2]) / 4;

/**
 * What lies behind the texts on display, made afresh whenever the scene goes on behind them. A picture of one moment
 * would soon stand out from a cutscene like a sticker.
 */
export class Ground {
  constructor({ clock = () => performance.now(), every = 90 } = {}) { Object.assign(this, { clock, every, groups: null }); }

  /**
   * @param {{ texts, tall, plain }[]} groups  each gets a picture of its own, see withoutLetters; plain: it stands on an even ground of one colour and needs none before that changes; texts null: never
   * @param {boolean} moving  the scene is moving already
   * @returns {(object|null)[]} one picture per group
   */
  begin(image, groups, moving = false) {
    groups = groups.map((g) => ({ ...g, texts: g.texts?.map((t) => ({ ...t, rim: [] })) }));
    Object.assign(this, { groups, width: image.width, height: image.height, drawnAt: moving ? -Infinity : this.clock(), rough: moving, points: [] }); // reading takes a while, and a moving scene has gone on since
    // A few hundred points between and around the letters tell whether anything has changed there.
    for (const { texts, tall } of groups) for (const text of texts ?? []) {
      const { x, y, w, h, rim } = text, step = Math.max(4, Math.round(0.22 * tall)), m = 0.4 * tall;
      for (let py = Math.max(0, Math.round(y - m)); py < Math.min(image.height, y + h + m); py += step) for (let px = Math.max(0, Math.round(x - m)); px < Math.min(image.width, x + w + m); px += step) {
        const i = (py * image.width + px) * 4;
        this.points.push({ i, text });
        if (px < x || px > x + w || py < y || py > y + h) rim.push(i);
      }
    }
    this.#remember(image);
    return this.#draw(image, (g) => g.plain && !moving, moving ? 2 : 1);
  }

  /** Nothing stands there any more. */
  end() { this.groups = null; }

  /** image: the newest picture of the same place. Returns new pictures, or null as long as the old ones will do. */
  next(image) {
    if (!this.groups || image.width !== this.width || image.height !== this.height) return null;
    const now = this.clock();
    if (now - this.drawnAt < this.every) return null;
    if (!this.#changed(image)) {
      // The scene has come to rest: once more in full.
      if (!this.rough || now - this.drawnAt < 400) return null;
      this.rough = false;
    } else this.rough = true;
    this.drawnAt = now;
    this.#remember(image);
    // White letters may have been read in front of a wood and stand in front of snow by now: how much they stand out has to be measured anew.
    for (const { texts } of this.groups) for (const t of texts ?? []) t.color = { ...t.color, contrast: standsOut(image, t) };
    return this.#draw(image, () => false, this.rough ? 2 : 1);
  }

  #draw(image, spare, coarse) { return this.groups.map((g) => (g.texts && !spare(g) ? withoutLetters(image, g.texts, g.tall, coarse) : null)); }
  #remember({ data }) { for (const p of this.points) p.was = light(data, p.i); }

  /** Where a letter stands, nothing can be seen of the scene. */
  #changed({ data }) {
    let sum = 0, n = 0;
    for (const { i, was, text: { color: { fg, contrast } } } of this.points) {
      const now = light(data, i), ink = light(fg, 0), near = Math.min(40, 0.6 * contrast);
      if (Math.abs(now - ink) < near && Math.abs(was - ink) < near) continue;
      sum += Math.min(40, Math.abs(now - was)); n++;
    }
    return n > 0 && sum / n > 2.5;
  }
}
