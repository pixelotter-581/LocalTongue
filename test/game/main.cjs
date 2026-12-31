// A stand-in for a game, to test LocalTongue against: moving picture, typed-out dialogue, voices.
//   electron test/game [--lines=file.json] [--log=file.jsonl] [--style=box] [--pause=2500] [--limit=20] [--voice=file.wav] [--loop=seconds] [--delay=milliseconds] [--screen=menu|title] [--language=ja] [--backdrop=yes] [--still=yes] [--arrow=yes] [--rows=3] [--choice=arrow|heart|colour|bar|number] [--record=folder] [--margin=8] [--x=100] [--y=60]
const { app, BrowserWindow, ipcMain, screen } = require('electron');
const fs = require('node:fs'), path = require('node:path');
const opt = Object.fromEntries(process.argv.filter((a) => /^--\w+=/.test(a)).map((a) => [a.slice(2, a.indexOf('=')), a.slice(a.indexOf('=') + 1)]));
app.setPath('userData', path.join(app.getPath('temp'), 'localtongue-test-game'));
app.commandLine.appendSwitch('autoplay-policy', 'no-user-gesture-required');
ipcMain.on('log', (_e, name, data) => { if (opt.log) fs.appendFileSync(opt.log, `${JSON.stringify({ at: Date.now(), name, ...data })}\n`); });
ipcMain.on('end', () => app.quit());
/** Keep pictures of the dialogue box, about 16 a second, for scripts/replay.mjs. A frame drawn by hand takes in a little of what is around the box: --margin=8 */
async function record(w, dir, tall, margin) {
  const rect = { x: 110 - margin, y: 684 - tall - margin, width: 1060 + 2 * margin, height: tall + 2 * margin }, { deflateRaw } = require('node:zlib');
  fs.mkdirSync(dir, { recursive: true });
  for (let n = 0; !w.isDestroyed(); n++) {
    const at = Date.now(), picture = await w.webContents.capturePage(rect).catch(() => null);
    if (!picture) break;
    const { width, height } = picture.getSize(), data = picture.toBitmap();
    for (let i = 0; i < data.length; i += 4) { const b = data[i]; data[i] = data[i + 2]; data[i + 2] = b; }
    deflateRaw(data, { level: 1 }, (_e, out) => fs.writeFileSync(path.join(dir, `${String(n).padStart(5, '0')}_${at}_${width}x${height}.z`), out));
    await new Promise((r) => setTimeout(r, Math.max(1, 60 - (Date.now() - at))));
  }
}
app.whenReady().then(async () => {
  if (opt.backdrop) await new BrowserWindow({ ...screen.getPrimaryDisplay().bounds, frame: false, focusable: false, backgroundColor: '#000' }).loadURL('about:blank');
  const w = new BrowserWindow({ x: Number(opt.x ?? 100), y: Number(opt.y ?? 60), width: 1280, height: 720, useContentSize: true, frame: false, title: 'Test Game', backgroundColor: '#000', webPreferences: { nodeIntegration: true, contextIsolation: false, backgroundThrottling: false } });
  const lines = JSON.parse(fs.readFileSync(opt.lines ?? path.join(__dirname, 'lines.json'), 'utf8'));
  // Answers to choose from need a higher box. They are in choices.json: --lines=test/game/choices.json --choice=arrow
  const tall = lines.some((l) => l.answers) ? 226 : 170, voices = (opt.voice ?? '').split(',').filter(Boolean).map((f) => ({ name: path.basename(f), data: fs.readFileSync(f).toString('base64') }));
  if (opt.screen) { await w.loadFile(path.join(__dirname, `${opt.screen}.html`), { search: opt.language ?? '' }); return; }
  await w.loadFile(path.join(__dirname, 'index.html'), { search: opt.still ? 'still' : '' });
  if (opt.record) record(w, opt.record, tall, Number(opt.margin ?? 0));
  w.webContents.send('play', { lines: lines.slice(Number(opt.from ?? 0)).slice(0, Number(opt.limit ?? 1000)), style: opt.style ?? 'box', pause: Number(opt.pause ?? 2500), speed: Number(opt.speed ?? 45), volume: Number(opt.volume ?? 0.1), music: Number(opt.music ?? 0), arrow: opt.arrow === 'yes', loop: Number(opt.loop ?? 0), delay: Number(opt.delay ?? 0), voices, bounds: w.getContentBounds(), choice: opt.choice ?? 'arrow', tall, keep: Number(opt.rows ?? 0) });
});
