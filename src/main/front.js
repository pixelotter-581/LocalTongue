// Whoever switches to the browser does not want the browser translated, and what stands there must not become part of the
// game's conversation.
//
// Two things give it away, and only both together count. The text looks different from the game's: another size or colour.
// And another window is in front of the game. For that there is the list of open windows, the one in front first, with a
// number for each that stays the same while its title changes. It does not say where the windows are on the screen: a browser
// on a second display, or beside the game, is in front as well. So if the game is not the first in the list, Windows is asked
// on which window the text stands (system.js). Should it not answer, the order of the windows has to do.
import { colorDistance } from '../shared/layout.js';

const LOOKS = 12, WINDOWS = 1000;
const latest = (set, value, limit) => { set.delete(value); set.add(value); if (set.size > limit) set.delete(set.values().next().value); };

/** The number Windows knows a window by. */
export const numberOf = ({ id }) => id.split(':')[1];

export class Front {
  /** The window that was in front when the frame was drawn. After a restart of the program only its title is known. */
  constructor({ name = '', id = null } = {}) { Object.assign(this, { name, id, behind: new Set(), above: new Set(), looks: [] }); }

  /** Another window has turned out to be the game. */
  is({ name, id }) { Object.assign(this, { name, id }); this.behind.delete(id); this.above.delete(id); }

  /** Does this text look like others of the game? @param {{ size: number, color?: { fg: number[] } }} text */
  usual(text) { return this.looks.some((l) => Math.abs(text.size / l.size - 1) < 0.12 && colorDistance(text.color?.fg, l.fg) < 40); }

  learn(text) {
    if (!(text.size > 0) || !text.color?.fg || this.usual(text)) return;
    this.looks = [...this.looks, { size: text.size, fg: text.color.fg }].slice(-LOOKS);
  }

  /**
   * @param {{ id: string, name: string }[] | null} windows  the one in front first
   * @param {string | null} under  the number of the window on which the text stands, if Windows has said so
   * @returns {'game' | 'elsewhere' | 'unsure'} without that number "elsewhere" only if a window that has been seen behind the
   *   game is now in front of it. A clock or a meter that always stays on top is never behind the game and never in the way.
   */
  where(windows, under = null) {
    if (!windows) return 'unsure';
    let at = windows.findIndex((w) => w.id === this.id);
    if (at < 0 && this.name) { // not seen since the program started, or the game has been started again
      at = windows.findIndex((w) => w.name === this.name);
      if (at >= 0) this.id = windows[at].id;
    }
    const here = under && windows.find((w) => numberOf(w) === under);
    if (at >= 0) {
      for (const w of windows.slice(at + 1)) latest(this.behind, w.id, WINDOWS);
      const over = windows.slice(0, at);
      if (here && here.id !== this.id) { this.above.delete(here.id); latest(this.behind, here.id, WINDOWS); return 'elsewhere'; }
      if (!here && over.some((w) => this.behind.has(w.id))) return 'elsewhere';
      const strangers = over.filter((w) => !this.above.has(w.id));
      for (const w of over) latest(this.above, w.id, WINDOWS);
      return strangers.length && !here ? 'unsure' : 'game';
    }
    if (this.id === null) return 'unsure';
    if (here) return this.behind.has(here.id) ? 'elsewhere' : 'unsure';
    // Minimised, closed, or started again under another title. Something new in front of all others may be the game.
    const known = windows.findIndex((w) => this.behind.has(w.id));
    return windows.slice(0, known < 0 ? undefined : known).some((w) => !this.above.has(w.id)) ? 'unsure' : 'elsewhere';
  }
}
