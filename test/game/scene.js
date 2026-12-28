// The picture behind the test dialogue: a valley at dusk with drifting clouds, a lit inn and fireflies.
// Drawn from scratch, so that screenshots of the program need nobody's permission.
window.scene = (canvas) => {
  const g = canvas.getContext('2d'), W = canvas.width, H = canvas.height;
  let seed = 7;
  const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
  const stars = Array.from({ length: 140 }, () => [rnd() * W, rnd() * H * 0.5, rnd() * 1.4 + 0.3, rnd() * 7]);
  const clouds = Array.from({ length: 7 }, () => ({ x: rnd() * W, y: 60 + rnd() * 190, s: 0.6 + rnd() * 0.9, v: 4 + rnd() * 9 }));
  const flies = Array.from({ length: 46 }, () => ({ x: rnd() * W, y: H * 0.55 + rnd() * H * 0.4, a: rnd() * 7, p: rnd() * 7, v: 10 + rnd() * 22 }));
  const ridge = (base, height, rough) => { const p = []; let y = 0; for (let x = 0; x <= W + 8; x += 8) { y = Math.sin(x / 210 + base) * height + Math.sin(x / 77 + base * 3) * height * 0.4 + (rnd() - 0.5) * rough; p.push([x, H * base + y]); } return p; };
  const hills = [[ridge(0.5, 46, 5), '#3b3560'], [ridge(0.6, 34, 4), '#2b2a4c'], [ridge(0.72, 22, 3), '#1c1f38']];
  const pines = Array.from({ length: 34 }, () => [rnd() * W, H * 0.735 + rnd() * 26, 26 + rnd() * 46]);
  const land = (p, c) => { g.fillStyle = c; g.beginPath(); g.moveTo(0, H); for (const [x, y] of p) g.lineTo(x, y); g.lineTo(W, H); g.fill(); };
  return (ms) => {
    const t = ms / 1000;
    const sky = g.createLinearGradient(0, 0, 0, H * 0.7);
    sky.addColorStop(0, '#141a3a'); sky.addColorStop(0.45, '#4b3b6e'); sky.addColorStop(0.8, '#c96f5d'); sky.addColorStop(1, '#f0a868');
    g.fillStyle = sky; g.fillRect(0, 0, W, H);
    for (const [x, y, r, p] of stars) { g.globalAlpha = 0.35 + 0.45 * Math.sin(t * 1.7 + p) ** 2; g.fillStyle = '#fff'; g.fillRect(x, y, r, r); }
    g.globalAlpha = 1;
    g.fillStyle = '#fdf3d6'; g.shadowColor = '#fdf3d6'; g.shadowBlur = 60; g.beginPath(); g.arc(W * 0.79, H * 0.2, 38, 0, 7); g.fill(); g.shadowBlur = 0;
    for (const c of clouds) {
      const x = ((c.x + t * c.v * 3) % (W + 400)) - 200; g.fillStyle = 'rgba(235,190,190,.2)';
      for (let i = 0; i < 5; i++) { g.beginPath(); g.ellipse(x + i * 38 * c.s, c.y + Math.sin(i * 2) * 9, 58 * c.s, 17 * c.s, 0, 0, 7); g.fill(); }
    }
    land(...hills[0]); land(...hills[1]); land(...hills[2]);
    g.fillStyle = '#121528';
    for (const [x, y, h] of pines) for (let i = 0; i < 3; i++) { g.beginPath(); g.moveTo(x, y - h + i * h * 0.24); g.lineTo(x - h * (0.15 + i * 0.06), y - h * 0.45 + i * h * 0.24); g.lineTo(x + h * (0.15 + i * 0.06), y - h * 0.45 + i * h * 0.24); g.fill(); }
    // The inn
    const x = W * 0.2, y = H * 0.72;
    g.fillStyle = '#231a26'; g.fillRect(x, y - 74, 150, 80); g.fillStyle = '#3d2430'; g.beginPath(); g.moveTo(x - 16, y - 72); g.lineTo(x + 40, y - 122); g.lineTo(x + 118, y - 122); g.lineTo(x + 166, y - 72); g.fill();
    const glow = 0.8 + 0.2 * Math.sin(t * 5) * Math.sin(t * 3.1);
    g.shadowColor = '#ffb347'; g.shadowBlur = 26 * glow; g.fillStyle = `rgba(255,196,96,${glow})`;
    for (const [a, b] of [[20, -54], [62, -54], [104, -54]]) g.fillRect(x + a, y + b, 22, 26);
    g.shadowBlur = 0;
    for (let i = 0; i < 6; i++) { const k = (t * 0.25 + i / 6) % 1; g.fillStyle = `rgba(220,210,230,${0.22 * (1 - k)})`; g.beginPath(); g.arc(x + 104 + Math.sin(k * 5 + i) * 9 + k * 34, y - 126 - k * 90, 6 + k * 16, 0, 7); g.fill(); }
    for (const f of flies) { const fx = (f.x + Math.cos(t * 0.5 + f.a) * f.v * 3 + W) % W, fy = f.y + Math.sin(t * 0.8 + f.p) * f.v; g.globalAlpha = 0.25 + 0.75 * Math.sin(t * 2.2 + f.p) ** 2; g.fillStyle = '#ffe9a0'; g.beginPath(); g.arc(fx, fy, 2.4, 0, 7); g.fill(); }
    g.globalAlpha = 1;
  };
};
