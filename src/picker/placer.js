// Lets the player move the bubbles to another place. This page opens from the settings only and goes as soon as another window comes to the front:
// during a game the bubbles stay where they are and let every click through.
import { cornerOf, placeOf } from '../shared/place.js';

const $ = (id) => document.getElementById(id), stack = $('stack');
const { title, note, done, older, newest, lang, frame, size, background, place: first } = await window.lt.call('placer');
let place = first, moved = false, grip = null;

document.documentElement.lang = lang;
for (const [id, text] of Object.entries({ title, note, done })) $(id).textContent = text;
if (frame) Object.assign($('framed').style, { left: `${frame.x * 100}%`, top: `${frame.y * 100}%`, width: `${frame.w * 100}%`, height: `${frame.h * 100}%` });
$('framed').hidden = !frame;
Object.assign(stack.style, { fontSize: `${size}px` });
stack.style.setProperty('--ground', `rgba(12,14,20,${background})`);
for (const text of [older, newest]) stack.append(Object.assign(document.createElement('div'), { className: text === older ? 'bubble older' : 'bubble', textContent: text, lang }));

const screenSize = () => ({ width: innerWidth, height: innerHeight }), own = () => ({ width: stack.offsetWidth, height: stack.offsetHeight });
function draw() {
  const { x, y } = cornerOf(place, own(), screenSize());
  for (const side of ['left', 'centre', 'right']) stack.classList.toggle(side, side === place.side);
  Object.assign(stack.style, { left: `${x}px`, top: `${y}px` });
  document.body.classList.toggle('high', y + stack.offsetHeight / 2 < innerHeight / 2); // the explanation stands in the other half
  return { x, y };
}
function move(x, y) {
  const box = own(), to = { x: Math.max(0, Math.min(innerWidth - box.width, x)), y: Math.max(0, Math.min(innerHeight - box.height, y)) };
  place = placeOf({ ...to, ...box }, screenSize());
  moved = true;
  draw();
}
/** The program hears of every new place at once: whoever goes back to the game without a word wants to keep the last one. */
const tell = (finished = false) => window.lt.call('placed', moved ? place : null, finished);

stack.addEventListener('pointerdown', (e) => {
  if (e.button !== 0) return;
  const { x, y } = draw();
  grip = { x: e.clientX - x, y: e.clientY - y };
  stack.setPointerCapture(e.pointerId);
  stack.classList.add('held');
});
stack.addEventListener('pointermove', (e) => { if (grip) move(e.clientX - grip.x, e.clientY - grip.y); });
for (const end of ['pointerup', 'pointercancel']) stack.addEventListener(end, () => { if (!grip) return; grip = null; stack.classList.remove('held'); tell(); });

const STEPS = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };
addEventListener('keydown', (e) => {
  if (e.key === 'Enter') { e.preventDefault(); tell(true); return; }
  const step = STEPS[e.key];
  if (!step || grip) return;
  e.preventDefault();
  const { x, y } = draw(), by = e.shiftKey ? 1 : 12;
  move(x + step[0] * by, y + step[1] * by);
  tell();
});
$('done').onclick = () => tell(true);
addEventListener('resize', draw); // the window gets its final size only after this page has loaded
draw();
