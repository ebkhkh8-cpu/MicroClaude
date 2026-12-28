"use strict";
// Bottom tabs, the Projects and Artifacts pages, composer buttons.
$("snowBtn").onclick = () => { cfg.snow = cfg.snow === false; applyCfg(); season(); };
$("searchBtn").onclick = () => { drawer(true); refresh(); $("search").focus(); };
$("search").oninput = () => refresh();
$("ghostBtn").onclick = () => { newChat(); ghost = !ghost; render(); toast(ghost ? "Временный чат: не сохранится" : "Обычный чат"); };

function showPage(name) {
  page = name;
  const box = $("page");
  box.hidden = !name;
  $("panel").classList.toggle("paged", !!name);
  if (name) { stopGen(); document.body.classList.remove("code"); applyCfg(); }
  document.querySelectorAll("#tabs button").forEach(b => b.classList.toggle("on", b.dataset.page ? b.dataset.page === name : !name && b.dataset.tab === tab));
  if (name === "projects") projectsPage(box);
  if (name === "artifacts") artifactsPage(box);
  if (!name) chrome(); else season();
}
async function projectsPage(box) {
  const chats = await store.all(), head = el("h1", "", "Проекты");
  box.replaceChildren(head);
  const create = () => {
    const name = prompt("Название проекта")?.trim();
    if (!name) return;
    projects.unshift({ id: "p" + Date.now(), name }); save("mc.projects", projects); showPage("projects");
  };
  if (!projects.length) {
    const empty = el("div", "empty");
    empty.append(el("div", "av big"), el("b", "", "Создайте первый проект"), el("p", "", "Проекты — это несколько чатов, объединённых общей темой, и файлы к ним."), btn("Создать проект", create, "white"));
    box.append(empty); return;
  }
  for (const p of projects) {
    const own = chats.filter(c => c.project === p.id), card = btn("", () => openProject(p), "card");
    card.append(el("b", "", p.name), el("small", "", own.length + " чатов"));
    box.append(card);
  }
  box.append(btn("Создать проект", create, "white"));
}
async function openProject(p) {
  const own = (await store.all()).filter(c => c.project === p.id);
  const rows = own.map(c => btn(c.title, () => { closeSheet(); showPage(null); tab = c.kind === "code" ? "code" : "chat"; chat = c; render(); }, "opt"));
  sheet(p.name, ...rows,
    btn("＋ Новый чат в проекте", () => { closeSheet(); showPage(null); setTab("chat"); project = p.id; toast("Чат в проекте «" + p.name + "»"); }, "opt"),
    btn("Файлы microCode", () => { sheet("Файлы", ...Object.keys(files).map(n => btn(n, () => editFile(n), "opt")), btn("＋ Новый файл", newFile, "opt")); }, "opt"),
    btn("Удалить проект", () => { if (!confirm("Удалить проект? Чаты останутся.")) return; projects = projects.filter(x => x.id !== p.id); save("mc.projects", projects); closeSheet(); showPage("projects"); }, "opt"));
}
function artifactsPage(box) {
  box.replaceChildren(el("h1", "", "Артефакты"));
  if (!artifacts.length) {
    const empty = el("div", "empty");
    empty.append(el("div", "av big"), el("b", "", "Пока пусто"), el("p", "", "Напиши «сделай игру змейка», «нарисуй домик» или «сделай презентацию про космос»."));
    box.append(empty); return;
  }
  for (const a of artifacts) {
    const card = btn("", () => openArtifact(a), "card art"), view = el("div", "thumb");
    if (a.type === "picture") { const img = el("img"); img.src = "data:image/svg+xml," + encodeURIComponent(a.files["picture.svg"]); view.append(img); }
    else view.textContent = a.type === "game" ? "🎮" : "📊";
    card.append(view, el("b", "", a.name), el("small", "", KIND[a.type] + " · " + new Date(a.date).toLocaleDateString("ru", { day: "numeric", month: "short" })));
    box.append(card);
  }
}
document.querySelectorAll("#tabs button").forEach(b => b.onclick = () => b.dataset.page ? showPage(b.dataset.page) : (showPage(null), setTab(b.dataset.tab)));
$("plus").onclick = () => {
  const deep = btn("", () => { cfg.deep = !cfg.deep; applyCfg(); closeSheet(); chrome(); }, "opt");
  const t = el("div", "", "Думать глубже"); t.append(el("small", "", "5 вариантов, выбирается лучший")); deep.append(t, el("span", "", cfg.deep ? "✓" : ""));
  sheet("Добавить", deep,
    btn("Прикрепить текстовый файл", () => { closeSheet(); native ? native.attach() : toast("Только в приложении"); }, "opt"),
    btn("›_ Терминал", terminal, "opt"));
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
