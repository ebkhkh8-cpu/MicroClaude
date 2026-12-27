"use strict";
const $ = id => document.getElementById(id);
const el = (tag, cls, text) => { const n = document.createElement(tag); if (cls) n.className = cls; if (text != null) n.textContent = text; return n; };
const btn = (text, on, cls) => { const b = el("button", cls, text); b.onclick = on; return b; };
const load = (k, d) => { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch { return d; } };
const save = (k, v) => localStorage.setItem(k, JSON.stringify(v));

const MODELS = { nano: ["NanoClaude", "30M · самая быстрая"], micro: ["MicroClaude", "60M · баланс"], mini: ["MiniClaude", "120M · самая умная"] };
const native = window.MC;
const store = new ChatStore();
const cfg = Object.assign({ model: "micro", theme: "system", size: 16, temp: 0.2, topP: 0.9, max: 160, name: "", enter: false, deep: false }, load("mc.cfg2", {}));
let files = load("mc.files", {});
let tab = "chat", chat = null, gen = null, seq = 0, attached = null, toastTimer;

function toast(t) { const n = $("toast"); n.textContent = t; n.classList.add("on"); clearTimeout(toastTimer); toastTimer = setTimeout(() => n.classList.remove("on"), 1800); }
const installed = () => native ? JSON.parse(native.models()) : [];
const modelId = () => tab === "code" ? "mini" : cfg.model;

function applyCfg() {
  const dark = tab === "code" || cfg.theme === "dark" || (cfg.theme === "system" && matchMedia("(prefers-color-scheme: dark)").matches);
  document.documentElement.classList.toggle("dark", dark);
  document.documentElement.style.setProperty("--fs", cfg.size + "px");
  native?.theme(dark);
  save("mc.cfg2", cfg);
}

/* ---------- messages ---------- */
function rich(box, text) {
  box.replaceChildren();
  text.split("```").forEach((part, i) => {
    if (i % 2 === 0) { if (part.trim()) box.append(el("div", "text", part.trim())); return; }
    const m = part.match(/^([\w+-]*)\n?([\s\S]*)$/), lang = m[1] || "code", code = m[2].replace(/\n$/, "");
    const block = el("div", "codeblock"), bar = el("div", "bar"), pre = el("pre", "", code);
    bar.append(el("span", "", lang), btn("Копировать", () => copy(code)));
    if (tab === "code") bar.append(btn("В файл", () => toFile(lang, code)));
    if (lang === "html") bar.append(btn("Запустить", () => preview(code)));
    block.append(bar, pre); box.append(block);
  });
  if (!box.childNodes.length) box.append(el("div", "text", ""));
}
function copy(t) {
  const a = el("textarea"); a.value = t; document.body.append(a); a.select();
  document.execCommand("copy"); a.remove(); toast("Скопировано");
}
function preview(html) { native ? native.preview(html) : toast("Запуск доступен в приложении"); }
function bubble(m, last) {
  if (m.role === "user") return el("div", "msg user", m.content);
  const n = el("div", "msg assistant"), head = el("div", "head"), body = el("div");
  head.append(el("div", "av"), el("span", "", MODELS[m.model]?.[0] || "MicroClaude"));
  rich(body, m.content); n.append(head, body);
  if (m.content) {
    const a = el("div", "actions");
    a.append(btn("Копировать", () => copy(m.content)));
    if (last) a.append(btn("Заново", regenerate));
    n.append(a);
  }
  return n;
}
function render() {
  const box = $("messages"); box.replaceChildren();
  if (!chat?.messages.length) {
    const w = el("div", "welcome"), chips = el("div", "chips");
    const hour = new Date().getHours(), hi = hour < 5 ? "Доброй ночи" : hour < 12 ? "Доброе утро" : hour < 18 ? "Добрый день" : "Добрый вечер";
    for (const t of tab === "code" ? ["Напиши функцию на Python", "Сделай HTML страницу", "Объясни KeyError"] : ["Привет!", "Что ты умеешь?", "Что такое нейросеть?"])
      chips.append(btn(t, () => { $("input").value = t; send(); }));
    if (tab === "code") w.append(el("h1", "", "Что пишем?"), chips);
    else w.append(el("div", "av big"), el("h1", "", hi + (cfg.name ? ", " + cfg.name : "")), chips);
    box.append(w);
  } else chat.messages.forEach((m, i) => box.append(bubble(m, i === chat.messages.length - 1)));
  box.scrollTop = box.scrollHeight;
  chrome();
}
function chrome() {
  const code = tab === "code";
  if (document.body.classList.contains("code") !== code) { document.body.classList.toggle("code", code); applyCfg(); }
  $("term").hidden = !code;
  $("term").classList.toggle("busy", !!gen);
  $("termModel").textContent = "MiniClaude · 120M";
  $("termStatus").textContent = gen ? (cfg.deep ? "◌ размышляю…" : "◌ пишу…") : native && !installed().includes("mini") ? "○ модели нет в сборке" : "● готов · офлайн · без лимитов";
  $("modelBtn").textContent = MODELS[modelId()][0];
  $("mode").textContent = tab === "code" ? "" : "Офлайн";
  $("input").placeholder = tab === "code" ? "Опиши задачу…" : "Ответить MicroClaude…";
  $("deep").classList.toggle("on", cfg.deep);
  $("send").textContent = gen ? "■" : "↑";
  $("send").disabled = !gen && !$("input").value.trim();
  $("codebar").hidden = tab !== "code";
  $("attached").hidden = !attached || tab !== "code";
  $("attached").textContent = attached ? "Модель увидит файл " + attached + " (длинные файлы — не целиком)" : "";
  renderFiles();
}

/* ---------- generation ---------- */
async function reply() {
  const model = modelId();
  if (native && !installed().includes(model)) { toast(MODELS[model][0] + " пока нет в этой сборке"); return modelSheet(); }
  const turns = [];
  for (const m of chat.messages) {
    const user = m.role === "user";
    if (user === (turns.length % 2 === 0)) turns.push(m.content);
    else turns[turns.length - 1] = m.content;
  }
  if (tab === "code" && attached && files[attached] != null)
    turns[turns.length - 1] += "\n```\n" + files[attached].slice(0, 700) + "\n```";
  gen = { id: ++seq, chatId: chat.id, msg: { role: "assistant", content: "", model } };
  const node = bubble(gen.msg, false); node.classList.add("live"); gen.node = node;
  if (cfg.deep) rich(node.children[1], "Размышляю: пишу 5 вариантов и выбираю лучший…");
  $("messages").append(node); $("messages").scrollTop = 1e9; chrome();
  if (native) native.generate(gen.id, model, JSON.stringify(turns), cfg.temp, cfg.topP, tab === "code" ? 192 : cfg.max, cfg.deep ? 5 : 1);
  else { onPiece(gen.id, "Это просмотр интерфейса. Модель отвечает только в приложении."); onDone(gen.id, ""); }
}
window.onPiece = (id, piece) => {
  if (gen?.id !== id) return;
  const box = $("messages"), stick = box.scrollHeight - box.scrollTop - box.clientHeight < 60;
  gen.msg.content += piece; rich(gen.node.children[1], gen.msg.content);
  if (stick) box.scrollTop = box.scrollHeight;
};
window.onDone = async (id, error) => {
  if (gen?.id !== id) return;
  const g = gen; gen = null;
  if (error) toast(error);
  if (g.msg.content) await saveMessage(g.chatId, g.msg);
  if (chat?.id === g.chatId) chat = await store.get(g.chatId);
  render(); refresh();
};
async function saveMessage(id, msg) {
  await store.append(id, msg);
  const c = await store.get(id); c.messages.at(-1).model = msg.model; await store.put(c);
}
async function send() {
  if (gen) { native?.stop(); return; }
  const text = $("input").value.trim();
  if (!text) return;
  if (!chat) { chat = await store.create("Новый чат", modelId()); chat.kind = tab; await store.put(chat); }
  await store.append(chat.id, { role: "user", content: text });
  chat = await store.get(chat.id);
  $("input").value = ""; grow(); render(); refresh(); reply();
}
async function regenerate() {
  if (gen || chat?.messages.at(-1)?.role !== "assistant") return;
  chat.messages.pop(); await store.put(chat); render(); reply();
}
function grow() { const t = $("input"); t.style.height = "auto"; t.style.height = Math.min(t.scrollHeight, 150) + "px"; chrome(); }

/* ---------- drawer ---------- */
function drawer(open) { $("drawer").classList.toggle("open", open); $("shade").hidden = !open; }
function stopGen() { if (gen) { native?.stop(); gen = null; } }
async function refresh() {
  const list = $("list"); list.replaceChildren();
  for (const c of (await store.all()).filter(c => (c.kind || "chat") === tab)) {
    const item = el("div", "item" + (chat?.id === c.id ? " on" : ""));
    item.append(btn(c.title, () => { stopGen(); chat = c; render(); refresh(); drawer(false); }),
      btn("×", async () => { if (!confirm("Удалить этот чат?")) return; if (chat?.id === c.id) { stopGen(); chat = null; } await store.remove(c.id); render(); refresh(); }, "x"));
    list.append(item);
  }
  document.querySelectorAll("[data-tab]").forEach(b => b.classList.toggle("on", b.dataset.tab === tab));
}
function newChat() { stopGen(); chat = null; drawer(false); render(); refresh(); }
function setTab(t) { tab = t; attached = null; newChat(); }

/* ---------- sheets ---------- */
function sheet(title, ...nodes) {
  const s = $("sheet"), card = el("div");
  card.append(el("h2", "", title), ...nodes);
  s.replaceChildren(card); s.hidden = false;
  s.onclick = e => { if (e.target === s) s.hidden = true; };
}
const closeSheet = () => $("sheet").hidden = true;
function opt(title, sub, control) {
  const n = el("label", "opt"), t = el("div", "", title);
  if (sub) t.append(el("small", "", sub));
  n.append(t); if (control) n.append(control); return n;
}
function modelSheet() {
  const have = installed();
  const rows = Object.entries(MODELS).map(([id, [name, sub]]) => {
    const b = btn("", () => { cfg.model = id; applyCfg(); closeSheet(); chrome(); }, "opt");
    const t = el("div", "", name); t.append(el("small", "", sub + (have.includes(id) ? "" : " · скоро")));
    b.append(t, el("span", "", id === modelId() ? "✓" : ""));
    b.disabled = tab === "code" && id !== "mini";
    return b;
  });
  sheet("Модель", ...rows);
}
function slider(key, min, max, step, label) {
  const i = el("input"); Object.assign(i, { type: "range", min, max, step, value: cfg[key] });
  const row = opt(label, String(cfg[key]), i);
  i.oninput = () => { cfg[key] = +i.value; row.querySelector("small").textContent = i.value; applyCfg(); };
  return row;
}
function settings() {
  drawer(false);
  const name = el("input"); Object.assign(name, { type: "text", value: cfg.name, maxLength: 30 });
  name.oninput = () => { cfg.name = name.value.trim(); applyCfg(); if (!chat) render(); };
  const theme = el("select");
  for (const [v, t] of [["system", "Как в системе"], ["light", "Светлая"], ["dark", "Тёмная"]]) theme.append(new Option(t, v, false, cfg.theme === v));
  theme.onchange = () => { cfg.theme = theme.value; applyCfg(); };
  const enter = el("input"); enter.type = "checkbox"; enter.checked = cfg.enter;
  enter.onchange = () => { cfg.enter = enter.checked; applyCfg(); };
  sheet("Настройки",
    opt("Как тебя называть", "", name), opt("Тема", "", theme), slider("size", 13, 21, 1, "Размер текста"),
    opt("Enter отправляет", "", enter),
    slider("temp", 0, 1.3, 0.1, "Креативность"), slider("topP", 0.5, 1, 0.05, "Разнообразие слов"), slider("max", 32, 192, 16, "Длина ответа"),
    btn("Сохранить копию чатов", async () => {
      const data = JSON.stringify(await store.exportAll());
      native ? native.saveText("microclaude-chats.json", data) : toast("Только в приложении");
    }, "opt"),
    btn("Восстановить из копии", () => native ? native.openBackup() : toast("Только в приложении"), "opt"),
    btn("Удалить все чаты", async () => {
      if (!confirm("Удалить все чаты без возможности вернуть?")) return;
      stopGen(); for (const c of await store.all()) await store.remove(c.id);
      chat = null; closeSheet(); render(); refresh();
    }, "opt"));
}
window.onBackup = async text => {
  try { await store.importAll(JSON.parse(text)); refresh(); toast("Чаты восстановлены"); } catch (e) { toast(e.message); }
};

/* ---------- microCode files ---------- */
function saveFiles() { save("mc.files", files); renderFiles(); }
function renderFiles() {
  const box = $("files"); box.replaceChildren(btn("＋ файл", newFile));
  for (const n of Object.keys(files)) box.append(btn(n, () => editFile(n), n === attached ? "on" : ""));
}
function newFile() {
  const n = prompt("Имя файла", "main.py")?.trim();
  if (!n) return;
  if (!Object.hasOwn(files, n)) { files[n] = ""; saveFiles(); }
  editFile(n);
}
function toFile(lang, code) {
  const ext = { python: "py", javascript: "js", html: "html", java: "java", css: "css" }[lang] || "txt";
  const n = prompt("Сохранить в файл", "main." + ext)?.trim();
  if (!n) return;
  if (Object.hasOwn(files, n) && !confirm("Заменить " + n + "?")) return;
  files[n] = code; saveFiles(); toast("Файл сохранён");
}
function editFile(n) {
  const area = el("textarea"); area.id = "editor"; area.value = files[n]; area.spellcheck = false;
  area.oninput = () => { files[n] = area.value; save("mc.files", files); };
  const row = el("div", "btns");
  row.append(
    btn(attached === n ? "Открепить" : "Спросить о файле", () => { attached = attached === n ? null : n; closeSheet(); chrome(); }),
    btn("Копировать", () => copy(area.value)),
    btn("Экспорт", () => native ? native.saveText(n.split("/").pop(), area.value) : toast("Только в приложении")),
    btn("Удалить", () => { if (!confirm("Удалить " + n + "?")) return; delete files[n]; if (attached === n) attached = null; closeSheet(); save("mc.files", files); chrome(); }));
  if (/\.html?$/.test(n)) row.append(btn("Запустить", () => preview(area.value)));
  sheet(n, area, row);
}

window.onBack = () => {
  if (!$("sheet").hidden) { closeSheet(); return true; }
  if ($("drawer").classList.contains("open")) { drawer(false); return true; }
  return false;
};
$("menu").onclick = () => { drawer(true); refresh(); };
$("shade").onclick = () => drawer(false);
$("newBtn").onclick = $("drawerNew").onclick = newChat;
$("modelBtn").onclick = modelSheet;
$("deep").onclick = () => { cfg.deep = !cfg.deep; applyCfg(); chrome(); };
$("settingsBtn").onclick = settings;
$("send").onclick = send;
$("input").oninput = grow;
$("input").onkeydown = e => { if (e.key === "Enter" && cfg.enter && !e.shiftKey) { e.preventDefault(); send(); } };
document.querySelectorAll("[data-tab]").forEach(b => b.onclick = () => setTab(b.dataset.tab));
matchMedia("(prefers-color-scheme: dark)").addEventListener("change", applyCfg);
applyCfg(); render(); refresh();
