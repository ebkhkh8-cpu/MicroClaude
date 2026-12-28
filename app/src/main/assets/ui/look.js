"use strict";
// Winter decorations (29 November – 30 January), bottom tabs and the composer buttons.
const winter = (d = new Date()) => { const m = d.getMonth() + 1, day = d.getDate(); return (m === 11 && day >= 29) || m === 12 || (m === 1 && day <= 30); };
const snowCanvas = $("snow"), flakes = Array.from({ length: 45 }, () => ({ x: Math.random(), y: Math.random(), r: 0.7 + Math.random() * 1.8, v: 0.015 + Math.random() * 0.03, p: Math.random() * 6 }));
let lastFrame = 0;
function snowing() { return winter() && cfg.snow !== false; }
function drawSnow(t) {
  if (!snowing()) return;
  requestAnimationFrame(drawSnow);
  if (t - lastFrame < 40 || document.hidden) return;  // 25 fps is enough and saves battery
  const dt = Math.min(0.1, (t - lastFrame) / 1000); lastFrame = t;
  const c = snowCanvas, w = c.clientWidth, h = c.clientHeight, ctx = c.getContext("2d");
  if (c.width !== w || c.height !== h) { c.width = w; c.height = h; }
  ctx.clearRect(0, 0, w, h);
  ctx.fillStyle = document.documentElement.classList.contains("dark") ? "#ffffffaa" : "#9bb4c988";
  for (const f of flakes) {
    f.y = (f.y + f.v * dt * 2) % 1;
    ctx.beginPath(); ctx.arc(f.x * w + Math.sin(t / 1400 + f.p) * 9, f.y * h, f.r, 0, 7); ctx.fill();
  }
}
function season() {
  $("snowBtn").hidden = !winter();
  $("cap").hidden = !snowing();
  snowCanvas.hidden = !snowing();
  if (snowing()) requestAnimationFrame(drawSnow);
}
$("snowBtn").onclick = () => { cfg.snow = cfg.snow === false; applyCfg(); season(); };
$("searchBtn").onclick = () => { drawer(true); refresh(); $("search").focus(); };
$("search").oninput = () => refresh();
$("ghostBtn").onclick = () => { newChat(); ghost = !ghost; render(); toast(ghost ? "Временный чат: не сохранится" : "Обычный чат"); };
$("projectsBtn").onclick = () => {
  const names = Object.keys(files);
  sheet("Файлы", ...names.map(n => btn(n, () => editFile(n), "opt")), btn("＋ Новый файл", newFile, "opt"));
};
$("plus").onclick = () => {
  const deep = btn("", () => { cfg.deep = !cfg.deep; applyCfg(); closeSheet(); chrome(); }, "opt");
  const t = el("div", "", "Думать глубже"); t.append(el("small", "", "5 вариантов, выбирается лучший")); deep.append(t, el("span", "", cfg.deep ? "✓" : ""));
  sheet("Добавить", deep,
    btn("Прикрепить текстовый файл", () => { closeSheet(); native ? native.attach() : toast("Только в приложении"); }, "opt"),
    btn("Открыть терминал", terminal, "opt"));
};
$("mic").onclick = () => native ? native.listen() : toast("Только в приложении");
const addText = t => { const i = $("input"); i.value = (i.value ? i.value + " " : "") + t; grow(); };
window.onVoice = addText;
window.onAttach = text => { addText("\n```\n" + text.slice(0, 700) + "\n```"); if (text.length > 700) toast("Файл длинный, взято только начало"); };
// Hide the tabs while the keyboard is open (the window gets noticeably shorter).
let tallest = innerHeight, widest = innerWidth;
addEventListener("resize", () => {
  if (innerWidth !== widest) { widest = innerWidth; tallest = innerHeight; }
  tallest = Math.max(tallest, innerHeight);
  document.body.classList.toggle("typing", innerHeight < tallest * 0.75);
});
season();
setInterval(season, 3600000);
