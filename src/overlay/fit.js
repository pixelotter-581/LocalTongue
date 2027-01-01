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
 * @param {boolean} [moving]  that picture changes all the time
 */
export function colours(color, style, bare = false, moving = false) {
  if (style === 'plate' || !color || (color.spread > EVEN && !bare)) return { bg: [14, 15, 20], fg: [255, 255, 255], alpha: 0.95, plate: true };
  const { bg, spread } = color, apart = contrast(color.fg, bg);
  // In front of a picture the letters keep their colour, for the ground may be another a moment later. An edge sets them off, as in the game: a firm one where it draws one, or where the ground is as bright as they are.
  if (bare && (color.edge || moving || spread >= 4)) return { bg, fg: color.fg, alpha: 0, plate: false, edge: edge(color, Boolean(color.edge) || moving || spread > EVEN || apart < 4.5) };
  const fg = apart >= 3.2 ? color.fg : contrast([255, 255, 255], bg) > contrast([18, 18, 22], bg) ? [255, 255, 255] : [18, 18, 22];
  return { bg, fg, alpha: bare ? 0 : 1, plate: false, edge: '' };
}

/** A soft or a firm edge around the letters: in the game's own colour, otherwise dark around light ones and light around dark ones. */
export function edge({ fg, edge: own }, firm = true) {
  const c = own ?? (contrast(fg, [0, 0, 0]) > 4.5 ? [0, 0, 0] : [255, 255, 255]), of = (alpha) => `rgba(${c},${alpha})`;
  return firm ? `0 0 .06em ${of(1)}, 0 0 .06em ${of(1)}, 0 0 .12em ${of(1)}, 0 .03em .3em ${of(0.75)}` : `0 0 .08em ${of(0.65)}, 0 .03em .22em ${of(0.7)}`;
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

/** How many seconds this takes to read, at so many characters a second. */
function seconds(text, wide, narrow) {
  const n = (text.match(/[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}]/gu) ?? []).length;
  return n / wide + ([...text].length - n) / narrow;
}

/** How long a subtitle stays: reading time at the usual speed for the script, within limits. */
export const readingTime = (text) => Math.min(9000, Math.max(1600, 500 + 1000 * seconds(text, 9, 17)));

/**
 * The same for a bubble in a game. Subtitles of films come as fast as 9 Chinese or 17 Latin characters a second (Netflix, for adults). Here the eye also
 * has to find the bubble, and it has the scene and the original to look at, so there is clearly more time.
 */
export const timeToRead = (text) => Math.min(14_000, Math.max(2200, 1000 + 1000 * seconds(text, 6, 12)));
