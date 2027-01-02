# Helping out

**You play a game in which something goes wrong?** Open an issue with a picture of the dialogue box. That alone is a real help: every box looks different, and the program learns from cases.

**You speak one of the languages well?** The texts of the window are in [`src/shared/texts`](src/shared/texts), one small file per language, about 100 short texts. Most were written by an AI, so a correction from somebody who grew up with the language is worth a lot. For a new language copy `en.js`, translate it, and add it in `src/shared/i18n.js`.

**You want to change the program?** [How it works](README.md#how-it-works) gives the overview.

- `npm test` runs the unit tests; they take a few seconds and need no models.
- `test/game` is a stand-in for a game: `npx electron test/game --style=glass --arrow=yes`. With `--record=FOLDER` it keeps pictures of its dialogue box, and `node scripts/replay.mjs FOLDER` plays them to the text watcher, with the same result every time. Use it for changes to `src/shared/watch.js`, `src/shared/layout.js` or `src/worker/ocr.js`.
- Plain JavaScript, no bundler, no new native modules: Windows' Smart App Control stops programs it does not know, so everything that is not a script has to be an unchanged file of a well-known project.
- By sending a change you agree to publish it under the [GPL-3.0-or-later](LICENSE).
