"use strict";
// No ready games or pictures here: the model writes the code and the drawing commands, the app only runs them.
const KIND = { game: "Игра", page: "Страница", picture: "Картинка", slides: "Презентация" };
const PAINT = { красный: "#e5484d", синий: "#1d2b4a", зеленый: "#3f9f55", желтый: "#ffd23f", белый: "#f5f5f5", черный: "#1a1a1a",
  оранжевый: "#d97757", розовый: "#f27ab0", фиолетовый: "#8e5cd9", серый: "#7d8799", коричневый: "#7a4a2b", голубой: "#a9d8ff" };
// command -> how many numbers it takes and the SVG it becomes
const DRAW = {
  фон: [0, (n, c) => `<rect width="400" height="300" fill="${c}"/>`],
  круг: [3, ([x, y, r], c) => `<circle cx="${x}" cy="${y}" r="${Math.abs(r)}" fill="${c}"/>`],
  рект: [4, ([x, y, w, h], c) => `<rect x="${x}" y="${y}" width="${Math.abs(w)}" height="${Math.abs(h)}" fill="${c}"/>`],
  треуг: [6, ([a, b, d, e, f, g], c) => `<path d="M${a} ${b}L${d} ${e} ${f} ${g}Z" fill="${c}"/>`],
  линия: [4, ([a, b, d, e], c) => `<line x1="${a}" y1="${b}" x2="${d}" y2="${e}" stroke="${c}" stroke-width="5" stroke-linecap="round"/>`]
};
function drawSvg(commands) {
  let shapes = "";
  for (const line of commands.split("\n")) {
    const [name, ...args] = line.trim().toLowerCase().replace(/ё/g, "е").split(/\s+/), rule = DRAW[name];
    if (!rule || args.length !== rule[0] + 1) continue;  // a broken command is skipped, not guessed
    const numbers = args.slice(0, -1).map(Number), colour = PAINT[args.at(-1)];
    if (colour && numbers.every(Number.isFinite)) shapes += rule[1](numbers, colour);
  }
  return shapes && '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 400 300">' + shapes + "</svg>";
}
// Finished blocks in a model answer that can be kept: a drawing or an HTML program.
function fromAnswer(ask, answer) {
  const out = [], name = ask.replace(/^\s*(пожалуйста\s+)?(сделай|напиши|создай|нарисуй|запили|хочу)\s*/i, "").slice(0, 30) || "Без названия";
  for (const [, lang, code] of answer.matchAll(/```(draw|html)\n([\s\S]*?)```/g)) {
    if (lang === "draw") { const svg = drawSvg(code); if (svg) out.push({ type: "picture", name, files: { "picture.svg": svg } }); }
    else out.push({ type: /игр|змейк|game/i.test(ask) ? "game" : "page", name, files: { "index.html": code } });
  }
  return out;
}
function addArtifact(made) {
  const a = { id: "a" + Date.now(), type: made.type, name: made.name, files: made.files, date: Date.now() };
  artifacts.unshift(a); artifacts = artifacts.slice(0, 40); save("mc.artifacts", artifacts);
  return a;
}
const exportZip = a => native ? native.saveZip(a.name + ".zip", JSON.stringify(a.files)) : toast("Только в приложении");
const buildApk = a => native ? native.buildApk(a.name, a.files["index.html"]) : toast("Только в приложении");
function openArtifact(a) {
  const row = el("div", "btns"), view = el("div");
  if (a.type === "picture") { const img = el("img", "pic"); img.src = "data:image/svg+xml," + encodeURIComponent(a.files["picture.svg"]); view.append(img); }
  else row.append(btn("▶ Открыть", () => preview(a.files["index.html"])), btn("👁 Код", () => sheet(a.name, el("pre", "view", a.files["index.html"]), btn("Копировать", () => copy(a.files["index.html"]), "opt"))));
  row.append(btn("Скачать ZIP", () => exportZip(a)));
  if (a.files["index.html"]) row.append(btn("Сделать APK", () => askApk(a)));
  row.append(btn("Удалить", () => { if (!confirm("Удалить?")) return; artifacts = artifacts.filter(x => x.id !== a.id); save("mc.artifacts", artifacts); closeSheet(); if (page) showPage(page); }));
  sheet(a.name, view, row);
}
function askApk(a) {
  const s = $("sheet"), card = el("div", "ask"), yes = btn("Да!", () => { closeSheet(); buildApk(a); }, "white"), no = btn("Нет.", () => closeSheet(), "gray");
  card.append(el("div", "av big"), el("h2", "", "Сделать APK?"), yes, no);
  s.replaceChildren(card); s.hidden = false; s.onclick = null;
}
if (typeof module !== "undefined") module.exports = { drawSvg, fromAnswer };
