// Cuts the framed part out of a picture of the screen.
// The screen arrives with its colours stored for blocks of two by two pixels. Whoever draws it on a canvas has the whole picture converted
// each time, about 15 ms for a display of 1920x1200. Copied, only the part that is wanted is converted: 3 ms, and the same values.

let canvas = null, pen = null, refused = 0;
function draw(frame, x, y, w, h) {
  canvas ??= new OffscreenCanvas(w, h);
  pen ??= canvas.getContext('2d', { willReadFrequently: true });
  if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
  pen.drawImage(frame, x, y, w, h, 0, 0, w, h);
  return pen.getImageData(0, 0, w, h);
}

/**
 * @param {VideoFrame} frame
 * @param {{ x, y, w, h }} part  in shares of the picture
 * @returns {Promise<ImageData>} in the screen's own pixels
 */
export async function cut(frame, part) {
  const W = frame.displayWidth, H = frame.displayHeight, seen = frame.visibleRect;
  const w = Math.max(8, Math.round(part.w * W)), h = Math.max(8, Math.round(part.h * H)), x = Math.round(part.x * W), y = Math.round(part.y * H);
  if (refused < 3 && frame.copyTo && seen?.width === W && seen.height === H && x >= 0 && y >= 0 && x + w <= W && y + h <= H) {
    // From an even place to an even place, or the colours would be those of the blocks beside it. What is too much is taken off again.
    const x0 = x - (x % 2), y0 = y - (y % 2), wide = Math.min(W, x + w + ((x + w) % 2)) - x0, high = Math.min(H, y + h + ((y + h) % 2)) - y0;
    try {
      const all = new Uint8ClampedArray(wide * high * 4);
      await frame.copyTo(all, { rect: { x: seen.x + x0, y: seen.y + y0, width: wide, height: high }, format: 'RGBA', colorSpace: 'srgb' });
      refused = 0;
      if (wide === w && high === h) return new ImageData(all, w, h);
      const data = new Uint8ClampedArray(w * h * 4);
      for (let j = 0; j < h; j++) { const from = ((j + y - y0) * wide + x - x0) * 4; data.set(all.subarray(from, from + w * 4), j * w * 4); }
      return new ImageData(data, w, h);
    } catch { refused++; } // a picture of an unusual kind is drawn
  }
  return draw(frame, x, y, w, h);
}
