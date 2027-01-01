// Lines of dialogue in bubbles, the newest at the bottom. A new one pushes the others up a little, and each fades away once there was time to read it.
// The original stays free, and a translation may come when its line has gone already.
import { timeToRead } from './fit.js';

const MOST = 4; // bubbles at once; fewer if they are long
const FADE = 700, HURRY = 200; // ms: how long one takes to go, and if another one needs its place
const LATE = 12_000; // ms after which even the last of many has been read
const LINGER = 1500; // ms that one stays at least when its original has gone, so that the next one pushes it up instead of finding an empty place

const stack = document.getElementById('bubbles');
const staying = () => [...stack.children].filter((e) => !e.leaving);
let read = 0; // when everything that stands there will have been read, one after the other
const past = new Set(); // those that have gone
/**
 * Do several need more height than they may have? If the oldest has not been read yet, it may push a little higher: nobody can read it again.
 * (What sticks out at the top does not count as scrollable, so the height is measured here.)
 */
function crowded(list, limit) {
  const [first] = list, last = list.at(-1), height = last.offsetTop + last.offsetHeight - first.offsetTop, read = first.until && performance.now() > first.until;
  return list.length > MOST || height > Math.min(read ? limit : 1.5 * limit, stack.clientHeight);
}

/** Changes the stack and lets everything glide from where it was to where it belongs now. */
function glide(change) {
  const was = new Map([...stack.children].map((e) => [e, e.getBoundingClientRect().top]));
  change();
  for (const e of stack.children) {
    const from = was.get(e);
    if (from === undefined) { e.animate({ opacity: [0, 1], transform: ['translateY(.7em)', 'none'] }, { duration: 200, easing: 'ease-out' }); continue; }
    if (e.leaving) continue;
    e.gliding?.cancel();
    const by = from - e.getBoundingClientRect().top;
    if (Math.abs(by) > 0.5) e.gliding = e.animate({ transform: [`translateY(${by}px)`, 'none'] }, { duration: 260, easing: 'cubic-bezier(.2,.7,.2,1)' });
  }
}

/** It drifts up a little further while it fades. */
function leave(e, empty, ms = FADE) {
  if (e.leaving) return;
  clearTimeout(e.timer);
  past.add(e.dataset.id);
  const { opacity } = getComputedStyle(e);
  e.leaving = e.animate({ opacity: [opacity, 0], transform: ['none', 'translateY(-.5em)'] }, { duration: ms, easing: 'ease-in', fill: 'forwards' });
  e.leaving.onfinish = () => { glide(() => e.remove()); if (!stack.children.length) empty(); };
}

/** For one that has to go because there is no room: the others do not wait for it. */
function giveWay(e, empty) {
  const { offsetLeft: left, offsetTop: top, offsetWidth: width } = e;
  Object.assign(e.style, { position: 'absolute', left: `${left}px`, top: `${top}px`, width: `${width}px` });
  leave(e, empty, HURRY);
}

/** When does this one go? Not before it is complete, and not while its original still stands there: whoever reads slowly has not finished. It only becomes fainter then, and answers to choose from not even that. */
function plan(e, empty) {
  clearTimeout(e.timer);
  if (!e.until) return;
  const left = Math.max(0, e.until - performance.now());
  e.timer = setTimeout(() => { if (!e.standing) leave(e, empty); else if (!e.keeps) e.classList.add('read'); }, left);
}

/**
 * @param {{ id, name, text, done, standing, again, keeps, size, limit, background, pace, below, centred, right, lang }|null} d  null: all of them go at once. Without a text this
 *   one goes. again: the player comes back to this line after a while, so it is shown once more
 * @param {(e: HTMLElement, lang: string) => void} inLanguage
 * @param {() => void} empty  the last one has gone
 */
export function bubble(d, inLanguage, empty) {
  if (!d) { for (const e of stack.children) clearTimeout(e.timer); stack.replaceChildren(); past.clear(); read = 0; return; }
  stack.className = `${d.below ? 'below' : ''} ${d.centred ? 'centred' : ''} ${d.right ? 'right' : ''}`;
  stack.style.fontSize = `${d.size}px`;
  stack.style.setProperty('--ground', `rgba(12,14,20,${d.background})`);
  let e = staying().find((x) => x.dataset.id === String(d.id));
  if (!d.text && e) leave(e, empty);
  if (!d.text || (!e && past.has(String(d.id)) && !d.again)) { if (!stack.children.length) empty(); return; }
  glide(() => {
    if (!e) {
      e = document.createElement('div');
      e.className = 'bubble';
      e.dataset.id = d.id;
      e.append(document.createElement('b'), document.createElement('span'));
    }
    if (!e.parentNode || d.again) stack.append(e); // those of a text that is there again come one after the other, in its order
    const [name, text] = e.children;
    if (name.textContent !== d.name) name.textContent = d.name;
    if (text.textContent !== d.text) { text.textContent = d.text; e.classList.remove('read'); }
    inLanguage(e, d.lang);
    for (const x of staying()) x.classList.toggle('older', x !== staying().at(-1));
    for (let list; (list = staying()).length > 1 && crowded(list, d.limit);) giveWay(list[0], empty);
    // Smaller writing is better than a text without its beginning.
    e.style.fontSize = '';
    for (let size = 0.94; size > 0.5 && e.offsetHeight > stack.clientHeight; size -= 0.06) e.style.fontSize = `${size}em`;
  });
  const now = performance.now(), back = d.standing && !e.standing && e.until;
  if (e.standing && !d.standing && e.until) e.until = Math.max(e.until, now + LINGER);
  Object.assign(e, { standing: d.standing, keeps: d.keeps });
  if (!d.done) e.until = 0;
  else if (e.said !== d.text) {
    // Nobody reads two at once.
    const needs = timeToRead(d.text) * d.pace;
    read = Math.max(read, now) + (e.until ? needs / 2 : needs);
    e.until = e.due = Math.max(e.until || 0, Math.min(read, now + Math.max(needs, LATE)));
    e.said = d.text;
  } else {
    e.until ||= Math.max(e.due, now + LINGER); // it waited for more, and nothing has come
    if (back) e.classList.remove('read');
  }
  plan(e, empty);
}
