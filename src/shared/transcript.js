// What has been translated so far, for the list in the window.
import { similarity } from './layout.js';

export class Transcript {
  constructor(limit = 1000) { this.limit = limit; this.clear(); }

  clear() { this.entries = []; }

  latest(n) { return this.entries.slice(-n); }

  /**
   * Add a line and return it with its number. A line that takes the place of the one before keeps that one's number:
   * the rest of a line that paused halfway, the same line once more (after a look at a menu, say), or (with corrects) a
   * better reading of the same line.
   */
  add(entry, corrects = false) {
    const last = this.entries.at(-1);
    let instead = false;
    if (last && last.kind === entry.kind) {
      const grown = entry.kind === 'text' && last.speaker === entry.speaker && entry.original.startsWith(last.original);
      instead = grown || (corrects && similarity(last.original, entry.original) > 0.6);
    }
    const added = { id: instead ? last.id : (last?.id ?? 0) + 1, time: Date.now(), ...entry };
    if (instead) this.entries.pop();
    this.entries.push(added);
    if (this.entries.length > this.limit) this.entries.shift();
    return added;
  }
}
