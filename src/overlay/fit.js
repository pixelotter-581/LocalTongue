// Works out where a translation goes and how large it may be. Pure arithmetic, tested on its own.
import { EVEN } from '../shared/image.js';

/** Relative luminance contrast of two colours, 1..21, as in the WCAG guidelines. */
export function contrast(a, b) {
  const l = (c) => { const [r, g, bl] = c.map((v) => { const s = v / 255; return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4; }); return 0.2126 * r + 0.7152 * g + 0.0722 * bl; };
  const [x, y] = [l(a), l(b)].sort((p, q) => q - p);
  return (x + 0.05) / (y + 0.05);
}

/**
 * Colours for the patch: the game's own if they are even and readable, otherwise a dark plate.
 * @param {boolean} [bare]  the game's own picture lies behind the text, so no plate is needed
 */
export function colours(color, style, bare = false) {
  if (style === 'plate' || !color || (color.spread > EVEN && !bare)) return { bg: [14, 15, 20], fg: [255, 255, 255], alpha: 0.95, plate: true };
  let { fg } = color;
  if (contrast(fg, color.bg) < 3.2) fg = contrast([255, 255, 255], color.bg) > contrast([18, 18, 22], color.bg) ? [255, 255, 255] : [18, 18, 22];
  // A soft edge in the opposite tone keeps the letters apart from an uneven picture.
  const edge = !bare || color.spread < 4 ? '' : contrast(fg, [0, 0, 0]) > 4.5 ? '0 0 .08em #000a, 0 .03em .22em #000b' : '0 0 .08em #fffa, 0 0 .22em #fffb';
  return { bg: color.bg, fg, alpha: bare ? 0 : 1, plate: false, edge };
}

/** Largest font size between min and start at which measure(size) still fits into the height. */
export function fitSize(start, min, height, measure) {
  if (measure(start) <= height) return start;
  let lo = min, hi = start;
  while (hi - lo > 0.5) {
    const mid = (lo + hi) / 2;
    if (measure(mid) <= height) lo = mid; else hi = mid;
  }
  return lo;
}

/** How long a subtitle stays: reading time at the usual speed for the script, within limits. */
export function readingTime(text) {
  const wide = (text.match(/[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}]/gu) ?? []).length;
  const rest = [...text].length - wide;
  return Math.min(9000, Math.max(1600, 500 + (wide / 9) * 1000 + (rest / 17) * 1000));
}
