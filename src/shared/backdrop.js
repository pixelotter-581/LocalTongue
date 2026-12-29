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
 * @returns {{ x, y, w, h, width, height, data }}  a coarser picture (width by height) for the place x, y, w, h: solid behind the text, clear at its edge
 */
export function withoutLetters(img, texts, tall) {
  // The sign for "go on" often stands right behind the last letter; it would blink in the middle of a longer translation.
  const boxes = texts.map((t) => ({ l: t.x - 0.15 * tall, t: t.y - 0.05 * tall, r: t.x + t.w + 0.9 * tall, b: t.y + t.h + 0.05 * tall, own: t, fg: t.color.fg, reach: Math.max(30, Math.min(110, t.color.contrast * 0.6)) }));
  const cell = Math.max(1, Math.min(4, Math.round(tall / 16))), margin = 0.5 * tall;
  const x0 = Math.max(0, Math.floor(Math.min(...boxes.map((b) => b.l)) - margin)), y0 = Math.max(0, Math.floor(Math.min(...boxes.map((b) => b.t)) - margin));
  const x1 = Math.min(img.width, Math.ceil(Math.max(...boxes.map((b) => b.r)) + margin)), y1 = Math.min(img.height, Math.ceil(Math.max(...boxes.map((b) => b.b)) + margin));
  const w = Math.max(1, Math.floor((x1 - x0) / cell)), h = Math.max(1, Math.floor((y1 - y0) / cell));

  // Each cell: the average of what does not have the colour of the letters.
  const LETTER = 1, FRAME = 2;
  const plain = new Float32Array(w * h * 4), away = new Float32Array(w * h), kind = new Uint8Array(w * h), own = new Uint8Array(w * h);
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
  const beside = Math.max(1, Math.round((0.07 * tall) / cell)), keep = new Uint8Array(w * h);
  for (let cy = 0; cy < h; cy++) for (let cx = 0; cx < w; cx++) {
    const k = kind[cy * w + cx];
    if (!k) continue;
    for (let y = Math.max(0, cy - beside); y <= Math.min(h - 1, cy + beside); y++) {
      const from = y * w + Math.max(0, cx - beside), to = y * w + Math.min(w, cx + beside + 1);
      plain.fill(0, from * 4, to * 4);
      if (k === FRAME) keep.fill(1, from, to);
    }
  }
  // Words in a second colour, outlines and shadows are still there. They stand out from what is around them, so they count for little.
  // On an even ground a little is enough to stand out, in front of a lively scene it takes more.
  const steps = (list) => list.map((r) => Math.max(1, Math.round((r * tall) / cell)));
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
  return { x: x0, y: y0, w: w * cell, h: h * cell, width: w, height: h, data };
}
