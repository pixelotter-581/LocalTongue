import assert from 'node:assert/strict';
import { test } from 'node:test';
import { areaAt, cornerOf, outside, placeOf } from '../src/shared/place.js';

let seed = 7;
const any = (from, to) => { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return from + (seed / 0x7fffffff) * (to - from); };
const SCREENS = [{ width: 1280, height: 720 }, { width: 1920, height: 1080 }, { width: 1536, height: 960 }, { width: 3440, height: 1440 }, { width: 1080, height: 1920 }];
/** Somewhere on a screen. */
function dropped() {
  const screen = SCREENS[Math.floor(any(0, SCREENS.length - 0.01))], width = any(120, 0.45 * screen.width), height = any(40, 0.3 * screen.height);
  return { screen, box: { x: any(0, screen.width - width), y: any(0, screen.height - height), width, height } };
}

test('bubbles that have been dropped somewhere stand in the same place afterwards', () => {
  for (let n = 0; n < 5000; n++) {
    const { screen, box } = dropped(), place = placeOf(box, screen), corner = cornerOf(place, box, screen);
    assert.ok(Math.abs(corner.x - box.x) < 0.01 && Math.abs(corner.y - box.y) < 0.01, JSON.stringify({ screen, box, place, corner }));
    // The same edge in the window of the real bubbles, on a display that lies elsewhere on the desktop.
    const d = { x: -1920, y: 300, ...screen }, area = areaAt(place, d), x = box.x + d.x, y = box.y + d.y;
    const edges = { left: [area.x, x], right: [area.x + area.width, x + box.width], centre: [area.x + area.width / 2, x + box.width / 2], top: [area.y, y], bottom: [area.y + area.height, y + box.height] };
    for (const side of [place.side, place.edge]) assert.ok(Math.abs(edges[side][0] - edges[side][1]) < 0.01, `${side} ${JSON.stringify({ place, area, box })}`);
  }
});

test('wherever they stand there is room for several, and never outside the screen', () => {
  for (let n = 0; n < 5000; n++) {
    const { screen, box } = dropped(), d = { x: 0, y: 0, ...screen }, area = areaAt(placeOf(box, screen), d);
    assert.ok(area.x > -0.01 && area.y > -0.01 && area.x + area.width < d.width + 0.01 && area.y + area.height < d.height + 0.01, JSON.stringify({ d, box, area }));
    assert.ok(area.height > 0.34 * d.height && area.width > 0.39 * d.width, JSON.stringify({ d, box, area }));
  }
  assert.equal(placeOf({ x: 100, y: 500, width: 300, height: 100 }, SCREENS[1]).edge, 'bottom', 'upwards wherever there is room for it');
  assert.equal(placeOf({ x: 100, y: 10, width: 300, height: 100 }, SCREENS[1]).edge, 'top');
  assert.deepEqual(cornerOf({ x: 1, y: 1, side: 'left', edge: 'top' }, { width: 300, height: 100 }, SCREENS[1]), { x: 1620, y: 980 }, 'longer texts than before do not stick out');
});

test('what has to keep out of the frame does, or there is no room', () => {
  const d = { x: 0, y: 0, width: 1920, height: 1080 }, least = 0.12 * d.height;
  let free = 0, none = 0;
  for (let n = 0; n < 5000; n++) {
    const r = { x: any(0, 1400), y: any(0, 900), width: any(100, 500), height: any(40, 170) }, { box } = dropped(), place = placeOf(box, d), area = areaAt(place, d), left = outside(area, place.edge, r, least);
    if (!left) { none++; continue; }
    free++;
    assert.ok(left.x >= r.x + r.width || left.x + left.width <= r.x || left.y >= r.y + r.height - 0.01 || left.y + left.height <= r.y + 0.01, JSON.stringify({ r, left }));
    assert.ok(left.height >= least && left.y >= area.y && left.y + left.height <= area.y + area.height + 0.01);
    if (place.edge === 'top') assert.equal(left.y, area.y); else assert.ok(Math.abs(left.y + left.height - area.y - area.height) < 0.01, 'the newest stays in its place');
  }
  assert.ok(free > 3000 && none > 50, `${free} ${none}`);
});
