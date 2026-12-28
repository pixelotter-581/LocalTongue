// Lets the player frame the dialogue box with the mouse. The game keeps the keyboard.
const hint = document.getElementById('hint'), frame = document.getElementById('frame');
let from = null;

window.lt.call('picker-text').then(({ title, note }) => {
  hint.textContent = title;
  const small = document.createElement('small');
  small.textContent = note;
  hint.append(small);
});

const rect = (e) => ({ x: Math.min(from.x, e.clientX), y: Math.min(from.y, e.clientY), w: Math.abs(e.clientX - from.x), h: Math.abs(e.clientY - from.y) });

addEventListener('pointerdown', (e) => {
  if (e.button !== 0) { window.lt.call('picked', null); return; }
  from = { x: e.clientX, y: e.clientY };
  document.body.setPointerCapture(e.pointerId);
});
addEventListener('pointermove', (e) => {
  if (!from) return;
  const r = rect(e);
  frame.hidden = false;
  document.body.classList.add('drawing');
  hint.hidden = r.h > 20;
  Object.assign(frame.style, { left: `${r.x}px`, top: `${r.y}px`, width: `${r.w}px`, height: `${r.h}px` });
});
addEventListener('pointerup', (e) => {
  if (!from) return;
  const r = rect(e);
  from = null;
  // A click without dragging is a slip, not a choice.
  if (r.w < 40 || r.h < 16) { frame.hidden = true; hint.hidden = false; document.body.classList.remove('drawing'); return; }
  window.lt.call('picked', { x: r.x / innerWidth, y: r.y / innerHeight, w: r.w / innerWidth, h: r.h / innerHeight });
});
