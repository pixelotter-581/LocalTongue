// Where the player wants the bubbles: { x, y, side, edge }, x and y as shares of the screen. side: which edge of the bubbles stands at x ('left', 'right',
// or 'centre' for their middle); edge: whether y is where the lowest one ends ('bottom') or where the first one begins ('top').

/** What is remembered of a stack of bubbles that has been dropped here. They keep to the side on which they stand, and grow upwards wherever there is room for that. */
export function placeOf({ x, y, width, height }, screen) {
  const middle = (x + width / 2) / screen.width, foot = (y + height) / screen.height;
  const side = middle < 0.4 ? 'left' : middle > 0.6 ? 'right' : 'centre', edge = foot < 0.36 ? 'top' : 'bottom';
  return { x: side === 'left' ? x / screen.width : side === 'right' ? (x + width) / screen.width : middle, y: edge === 'top' ? y / screen.height : foot, side, edge };
}

/** The other way round: the upper left corner of a stack of this size. It always stays on the screen. */
export function cornerOf({ x, y, side, edge }, { width, height }, screen) {
  const left = x * screen.width - (side === 'left' ? 0 : side === 'right' ? width : width / 2), top = y * screen.height - (edge === 'top' ? 0 : height);
  return { x: Math.max(0, Math.min(screen.width - width, left)), y: Math.max(0, Math.min(screen.height - height, top)) };
}

/** The area that is kept free for them on the display d. */
export function areaAt({ x, y, side, edge }, d) {
  const at = x * d.width, width = side === 'centre' ? 2 * Math.min(0.36 * d.width, at, d.width - at) : Math.min(0.5 * d.width, side === 'left' ? d.width - at : at);
  const foot = y * d.height, height = Math.min(0.7 * d.height, edge === 'top' ? d.height - foot : foot);
  return { x: d.x + at - (side === 'left' ? 0 : side === 'right' ? width : width / 2), y: d.y + foot - (edge === 'top' ? 0 : height), width, height };
}

/** What is left of this area below or above the frame r if nothing may reach into it; null if that is not enough. */
export function outside(area, edge, r, least) {
  if (area.x >= r.x + r.width || area.x + area.width <= r.x || area.y >= r.y + r.height || area.y + area.height <= r.y) return area;
  const y = edge === 'top' ? area.y : r.y + r.height, height = (edge === 'top' ? r.y : area.y + area.height) - y;
  return height < least ? null : { ...area, y, height };
}
