// Draws assets/icon.svg in several sizes into assets/icon.ico.  electron scripts/make-icon.cjs
const { app, BrowserWindow } = require('electron');
const fs = require('node:fs'), path = require('node:path');
app.commandLine.appendSwitch('force-device-scale-factor', '1');
app.whenReady().then(async () => {
  const dir = path.join(__dirname, '..', 'assets'), svg = fs.readFileSync(path.join(dir, 'icon.svg'), 'utf8'), images = [];
  for (const s of [16, 24, 32, 48, 64, 256]) {
    const w = new BrowserWindow({ show: false, width: 300, height: 300, frame: false, transparent: true, webPreferences: { offscreen: true } });
    await w.loadURL(`data:text/html,${encodeURIComponent(`<body style="margin:0;background:transparent">${svg.replace('<svg ', `<svg width="${s}" height="${s}" style="display:block" `)}`)}`);
    await new Promise((r) => setTimeout(r, 200));
    images.push([s, (await w.webContents.capturePage({ x: 0, y: 0, width: s, height: s })).toPNG()]);
    w.destroy();
  }
  const head = Buffer.alloc(6 + 16 * images.length);
  head.writeUInt16LE(1, 2); head.writeUInt16LE(images.length, 4);
  let at = head.length;
  images.forEach(([s, png], i) => { const o = 6 + 16 * i; head[o] = s % 256; head[o + 1] = s % 256; head.writeUInt16LE(1, o + 4); head.writeUInt16LE(32, o + 6); head.writeUInt32LE(png.length, o + 8); head.writeUInt32LE(at, o + 12); at += png.length; });
  fs.writeFileSync(path.join(dir, 'icon.ico'), Buffer.concat([head, ...images.map(([, p]) => p)]));
  fs.writeFileSync(path.join(dir, 'icon.png'), images.at(-1)[1]);
  app.exit(0);
});
app.on('window-all-closed', () => {});
