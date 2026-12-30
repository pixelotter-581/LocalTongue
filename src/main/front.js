// Whoever switches to the browser does not want the browser translated, and what stands there must not become part of the
// game's conversation.
//
// Two things give it away, and only both together count. The text looks different from the game's: another size or colour.
// And it stands on another window. Which one that is only Windows knows (system.js), and it is asked only if the game is not
// the first in the list of open windows. The list alone proves nothing: a browser on a second display or beside the game is
// in front as well, and a clock or a notification may be. So nothing is held back unless Windows has named the window over
// which the frame was drawn, right then, and now names another one. A web page translated by mistake is a nuisance, a line
// of the game that never comes is worse.
import { colorDistance } from '../shared/layout.js';

const LOOKS = 12, WINDOWS = 1000;
const latest = (set, value, limit) => { set.delete(value); set.add(value); if (set.size > limit) set.delete(set.values().next().value); };

/** The number Windows knows a window by. */
export const numberOf = ({ id }) => id.split(':')[1];
/** Titles often tell the pictures per second, the version or the chapter. */
const plain = (name) => name.replace(/[\d.,]+/g, '#');

export class Front {
  /**
   * The window with the game. After a restart of the program only its title is known.
   * @param {boolean} sure  Windows has said that the frame was drawn over this window. Otherwise it is a guess that is good enough to keep the names of characters apart.
   */
  constructor({ name = '', id = null } = {}, sure = false) { Object.assign(this, { name, id, sure, missing: false, behind: new Set(), looks: [] }); } // missing: it was not in the last list

  /** Does this text look like others of the game? @param {{ size: number, color?: { fg: number[] } }} text */
  usual(text) { return this.looks.some((l) => Math.abs(text.size / l.size - 1) < 0.12 && colorDistance(text.color?.fg, l.fg) < 40); }

  learn(text) {
    if (!(text.size > 0) || !text.color?.fg || this.usual(text)) return;
    this.looks = [...this.looks, { size: text.size, fg: text.color.fg }].slice(-LOOKS);
  }

  #titled(window) { return this.name !== '' && plain(window.name) === plain(this.name); }

  /**
   * @param {{ id: string, name: string }[] | null} windows  the one in front first
   * @param {{ id: string, name: string } | null} under  the window on which the text stands, if Windows has said so
   * @returns {'game' | 'elsewhere' | 'unsure'}
   */
  where(windows, under = null) {
    if (!windows || !this.sure) return 'unsure';
    let at = windows.findIndex((w) => w.id === this.id);
    if (at < 0 && this.name) { // not seen since the program started, or the game has been started again
      at = windows.findIndex((w) => w.name === this.name);
      if (at < 0) at = windows.findIndex((w) => this.#titled(w));
      if (at >= 0) this.id = windows[at].id;
    }
    this.missing = at < 0;
    if (at >= 0) for (const w of windows.slice(at + 1)) latest(this.behind, w.id, WINDOWS);
    if (at === 0) return 'game';
    const here = under && (windows.find((w) => numberOf(w) === numberOf(under)) ?? under);
    // The game is not in the list while it is too busy to answer. Or it goes on in another window of the same name.
    if (here && (here.id === this.id || this.#titled(here))) { this.id = here.id; return 'game'; }
    // Minimised, closed, or started again under another title. A window that has never been seen behind it may be the game.
    if (!here || (at < 0 && !this.behind.has(here.id))) return 'unsure';
    latest(this.behind, here.id, WINDOWS);
    return 'elsewhere';
  }
}
