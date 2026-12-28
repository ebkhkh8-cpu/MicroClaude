"use strict";
// Snow that falls on the composer, piles into drifts, slides off when tilted and can be wiped by finger.
const winter = (d = new Date()) => { const m = d.getMonth() + 1, day = d.getDate(); return (m === 11 && day >= 29) || m === 12 || (m === 1 && day <= 30); };
const sky = $("snow"), pileC = $("pile"), COLS = 60, MAXH = 26;
const pile = new Array(COLS).fill(3);
let flakes = [], fallen = [], tilt = 0, last = 0, running = false;
const allowed = () => winter() && cfg.snow !== false && tab === "chat" && !page;
const flake = y => ({ x: Math.random(), y, r: 1 + Math.random() * 1.8, v: 35 + Math.random() * 45, p: Math.random() * 6 });

function settle(tiltNow, dt) {
  // neighbouring columns even out; a tilted phone pushes the snow sideways and off the edge
  for (let i = 0; i < COLS - 1; i++) {
    const diff = pile[i] - pile[i + 1];
    if (Math.abs(diff) > 2.5) { pile[i] -= diff / 4; pile[i + 1] += diff / 4; }
  }
  if (Math.abs(tiltNow) < 2.5) return;
  const right = tiltNow < 0, amount = Math.min(1, (Math.abs(tiltNow) - 2.5) / 5) * Math.min(1, dt * 14);
  for (let k = 0; k < COLS; k++) {
    const i = right ? COLS - 1 - k : k, to = right ? i + 1 : i - 1, moved = pile[i] * amount;
    pile[i] -= moved;
    if (to >= 0 && to < COLS) pile[to] += moved;
    else if (moved > 0.3) fallen.push({ x: right ? 1 : 0, y: 0, vx: (right ? 1 : -1) * (30 + Math.random() * 60), vy: 0, r: 1 + moved });
  }
}
function fit(c) {
  const w = c.clientWidth, h = c.clientHeight;
  if (c.width !== w || c.height !== h) { c.width = w; c.height = h; }
  const x = c.getContext("2d"); x.clearRect(0, 0, w, h); return x;
}
function frame(t) {
  if (!allowed()) { running = false; return; }
  requestAnimationFrame(frame);
  if (t - last < 33 || document.hidden) return;
  const dt = Math.min(0.1, (t - last) / 1000); last = t;
  const a = fit(sky), b = fit(pileC), W = sky.width, H = sky.height;
  if (!W || !pileC.width) return;
  const dark = document.documentElement.classList.contains("dark");
  const top = pileC.getBoundingClientRect(), s = sky.getBoundingClientRect(), floor = top.bottom - s.top - 2;
  a.fillStyle = dark ? "#ffffffcc" : "#8fadc8aa";
  for (const f of flakes) {
    f.y += f.v * dt; f.x += -tilt * 0.004 * dt;
    const px = f.x * W + Math.sin(t / 1400 + f.p) * 8, col = Math.floor((px + s.left - top.left) / top.width * COLS);
    if (col >= 0 && col < COLS && f.y >= floor - pile[col]) {
      // a flake builds up a small heap, not one thin needle
      for (const [d, k] of [[0, 2], [-1, 1], [1, 1], [-2, 0.4], [2, 0.4]]) if (col + d >= 0 && col + d < COLS) pile[col + d] = Math.min(MAXH, pile[col + d] + f.r * k);
      Object.assign(f, flake(-5));
    } else if (f.y > H || f.x < -0.05 || f.x > 1.05) Object.assign(f, flake(-5));
    a.beginPath(); a.arc(px, f.y, f.r, 0, 7); a.fill();
  }
  settle(tilt, dt);
  const w = pileC.width, h = pileC.height;
  b.fillStyle = dark ? "#eef0f2" : "#dbe6f0";
  b.beginPath(); b.moveTo(0, h);
  for (let i = 0; i < COLS; i++) b.lineTo((i + 0.5) / COLS * w, h - pile[i]);
  b.lineTo(w, h); b.closePath(); b.fill();
  fallen = fallen.filter(f => f.y < H);
  for (const f of fallen) {
    f.vy += 600 * dt; f.y += f.vy * dt;
    const x = (f.x ? top.right - s.left : top.left - s.left) + (f.vx * f.vy) / 600;
    a.beginPath(); a.arc(x, floor + f.y, f.r, 0, 7); a.fill();
  }
}
function season() {
  const on = allowed();
  $("snowBtn").hidden = !(winter() && tab === "chat" && !page);
  sky.hidden = pileC.hidden = !on;
  if (on && !running) { running = true; if (!flakes.length) flakes = Array.from({ length: 90 }, () => flake(Math.random() * 600)); requestAnimationFrame(frame); }
}
function wipe(e) {
  const r = pileC.getBoundingClientRect(), col = (e.clientX - r.left) / r.width * COLS;
  for (let i = 0; i < COLS; i++) if (Math.abs(i + 0.5 - col) < 4) pile[i] = Math.max(0, pile[i] - 9);
}
pileC.onpointerdown = e => { pileC.setPointerCapture(e.pointerId); wipe(e); };
pileC.onpointermove = e => { if (e.buttons || e.pressure > 0) wipe(e); };
addEventListener("devicemotion", e => { tilt = e.accelerationIncludingGravity?.x || 0; });
