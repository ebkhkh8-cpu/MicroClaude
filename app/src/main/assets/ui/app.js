"use strict";
const $ = id => document.getElementById(id);
const el = (tag, cls, text) => { const n = document.createElement(tag); if (cls) n.className = cls; if (text != null) n.textContent = text; return n; };
const btn = (text, on, cls) => { const b = el("button", cls, text); b.onclick = on; return b; };
const load = (k, d) => { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch { return d; } };
const save = (k, v) => localStorage.setItem(k, JSON.stringify(v));

const MODELS = { nano: ["NanoClaude", "30M · быстрые ответы и короткие разговоры"], micro: ["MicroClaude", "60M · разговоры и простые задачи"], mini: ["MiniClaude", "120M · длинные тексты, код, microCode"] };
const native = window.MC;
const store = new ChatStore();
const TEMP = 0.2, TOP_P = 0.9, MAX_NEW = 384;
const cfg = Object.assign({ model: "micro", theme: "system", size: 16, temp: 0.2, topP: 0.9, max: 160, name: "", enter: false, deep: false }, load("mc.cfg2", {}));
let files = load("mc.files", {});
let page = null, project = null, projects = load("mc.projects", []), artifacts = load("mc.artifacts", []);
let ghost = false, tab = "chat", chat = null, gen = null, seq = 0, attached = null, toastTimer;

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
const EYE = '<svg viewBox="0 0 24 24"><path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/></svg>';
const EXT = { python: "py", javascript: "js", js: "js", html: "html", java: "java", css: "css", json: "json", bash: "sh", kotlin: "kt" };
const fileName = (lang, n) => (lang === "html" ? "index" : "main") + (n > 1 ? n : "") + "." + (EXT[lang] || "txt");
const refersBack = t => /^\s*(а|и|тогда|теперь)\s/i.test(t) ||
  /(^|[^а-яё])(это|этот|эту|этого|то что|то, что|так же|также|такой же|тоже|ещё|еще|его|её|их|там|выше|как я|так как|сделай так|сдела\S? то|переделай|исправь|продолжай|продолжи|дальше)($|[^а-яё])/i.test(t);
// Real checks only: what can actually be verified on the phone.
function check(answer) {
  const out = [];
  answer.split("```").forEach((part, i) => {
    if (i % 2 === 0) return;
    const m = part.match(/^([\w+-]*)\n?([\s\S]*)$/), lang = m[1], code = m[2];
    try {
      if (lang === "json") { JSON.parse(code); out.push("Проверка JSON: пройдена"); }
      else if (lang === "javascript" || lang === "js") { new Function(code); out.push("Проверка синтаксиса JS: пройдена (код не запускался)"); }
      else {
        const n = (c) => code.split(c).length - 1;
        const ok = n("(") === n(")") && n("[") === n("]") && n("{") === n("}");
        out.push("Проверка скобок в " + (lang || "коде") + ": " + (ok ? "сходятся (код не запускался)" : "НЕ сходятся"));
      }
    } catch (e) { out.push("Проверка синтаксиса: ошибка — " + e.message); }
  });
  return out;
}
function viewCode(name, lang, code) {
  const row = el("div", "btns");
  row.append(btn("Копировать", () => copy(code)),
    btn("Скачать файл", () => native ? native.saveText(name, code) : toast("Только в приложении")));
  if (tab === "code") row.append(btn("В проект", () => { closeSheet(); toFile(lang, code); }));
  if (lang === "html") row.append(btn("Запустить", () => preview(code)));
  sheet(name, el("pre", "view", code), row);
}
const ICON = {
  chat: '<path d="M4 5h16v11H9l-5 4z"/>', file: '<path d="M3 5h7l2 2 2-2h7v13h-7l-2 2-2-2H3z"/><path d="M12 7v13"/>',
  run: '<path d="M5 7l5 5-5 5M12 18h7"/>', check: '<path d="M5 13l4 4L19 7"/>', dot: '<circle cx="12" cy="12" r="3"/>' };
const iconFor = t => /^Сообщение|^Отвечаю|^Прочитал сообщение/.test(t) ? "chat" : /^Прочитал|^Википедия|^Инструменты/.test(t) ? "file" : /^Модель|^Калькулятор|^Настройки/.test(t) ? "run" : /^Проверка|^Готово/.test(t) ? "check" : "dot";
let openSteps = null;  // the list shown in the summary sheet
function stepDetail(steps, step) {
  openSteps = null;
  sheet(step.t, btn("‹ Назад", () => stepsSheet(steps, gen?.msg.steps === steps), "back"), el("pre", "view", step.d),
    btn("Копировать", () => copy(step.d), "opt"));
}
function stepsSheet(steps, busy) {
  openSteps = steps;
  const list = el("div", "timeline");
  steps.forEach((step, n) => {
    const t = step.t ?? step, row = el("div", "tl"), i = el("i");
    i.innerHTML = '<svg viewBox="0 0 24 24">' + ICON[iconFor(t)] + '</svg>';
    const body = step.d ? btn("", () => stepDetail(steps, step), "go") : el("div", "", t);
    if (step.d) body.append(el("span", "", t), el("em", "", "›"));
    row.append(i, body); list.append(row);
  });
  if (busy) { const row = el("div", "tl now"); row.append(el("i", "", "●"), el("div", "", "Размышление")); list.append(row); }
  sheet("Сводка", list);
}
function stepsBar(steps, label, busy) {
  const b = btn("", () => stepsSheet(steps, gen?.msg.steps === steps), "stepbar" + (busy ? " busy" : ""));
  const dots = el("span", "dots");
  for (let i = 0; i < 4; i++) dots.append(el("i"));
  b.append(dots, el("span", "what", label), el("span", "when"), el("span", "", "›"));
  return b;
}
function tick() {
  if (!gen?.bar) return;
  const s = Math.round((Date.now() - gen.started) / 1000);
  gen.bar.querySelector(".when").textContent = (s >= 60 ? Math.floor(s / 60) + " мин " : "") + s % 60 + " с";
  gen.bar.querySelector(".what").textContent = gen.msg.content ? "Пишу ответ" : cfg.deep ? "Обдумываю варианты" : "Читаю вопрос";
}
setInterval(tick, 500);
function rich(box, text) {
  box.replaceChildren();
  let count = 0;
  text.split("```").forEach((part, i) => {
    if (i % 2 === 0) { if (part.trim()) box.append(el("div", "text", part.trim())); return; }
    const m = part.match(/^([\w+-]*)\n?([\s\S]*)$/), lang = m[1] || "code", code = m[2].replace(/\n$/, "");
    const picture = lang === "draw" && drawSvg(code);  // the picture grows as the commands arrive
    if (picture) { const img = el("img", "pic"); img.src = "data:image/svg+xml," + encodeURIComponent(picture); box.append(img); }
    const card = el("div", "filecard"), info = el("div"), name = fileName(lang, ++count);
    info.append(el("b", "", name), el("small", "", code.split("\n").length + " строк · " + lang));
    const eye = btn("", () => viewCode(name, lang, code), "eye");
    eye.innerHTML = EYE; eye.setAttribute("aria-label", "Посмотреть код");
    card.append(info, eye); box.append(card);
  });
  if (!box.childNodes.length) box.append(el("div", "text", ""));
}
function copy(t) {
  const a = el("textarea"); a.value = t; document.body.append(a); a.select();
  document.execCommand("copy"); a.remove(); toast("Скопировано");
}
function preview(html) { native ? native.preview(html) : toast("Запуск доступен в приложении"); }
const svg = d => '<svg viewBox="0 0 24 24">' + d + '</svg>';
const ACT = {
  copy: svg('<rect x="9" y="9" width="11" height="11" rx="2"/><path d="M5 15V5a1 1 0 0 1 1-1h9"/>'),
  share: svg('<path d="M12 15V4M8 8l4-4 4 4M5 13v7h14v-7"/>'),
  speak: svg('<path d="M4 9v6h4l5 4V5L8 9zM16 9a4 4 0 0 1 0 6M18.5 6.5a8 8 0 0 1 0 11"/>'),
  like: svg('<path d="M7 11v9H4v-9zM7 11l4-7c2 0 3 1 2 4l-.5 2H19a2 2 0 0 1 2 2.3l-1.3 6a2 2 0 0 1-2 1.7H7"/>'),
  dislike: svg('<path d="M17 13V4h3v9zM17 13l-4 7c-2 0-3-1-2-4l.5-2H5a2 2 0 0 1-2-2.3l1.3-6a2 2 0 0 1 2-1.7H17"/>'),
  again: svg('<path d="M20 12a8 8 0 1 1-2.6-5.9M20 4v5h-5"/>') };
function actions(m, last) {
  const bar = el("div", "actions");
  const add = (name, label, on) => { const b = btn("", on); b.innerHTML = ACT[name]; b.setAttribute("aria-label", label); b.title = label; bar.append(b); return b; };
  add("copy", "Копировать", () => copy(m.content));
  add("share", "Экспорт в файл", () => native ? native.saveText("microclaude-answer.txt", m.content) : toast("Только в приложении"));
  add("speak", "Прочитать вслух", () => native ? native.speak(m.content.replace(/```[\s\S]*?(```|$)/g, " код ")) : toast("Только в приложении"));
  const marks = {};
  for (const [name, value, label] of [["like", 1, "Нравится"], ["dislike", -1, "Не нравится"]]) {
    marks[value] = add(name, label, async () => {
      m.rating = m.rating === value ? 0 : value;
      for (const v of [1, -1]) marks[v].classList.toggle("on", m.rating === v);
      await store.put(chat);
      toast(m.rating ? "Оценка сохранена в чате" : "Оценка снята");
    });
    marks[value].classList.toggle("on", m.rating === value);
  }
  if (last) add("again", "Ответить заново", regenerate);
  return bar;
}
function bubble(m, last) {
  if (m.role === "user") return el("div", "msg user", m.content);
  const n = el("div", "msg assistant"), head = el("div", "head"), body = el("div");
  head.append(el("div", "av"), el("span", "", MODELS[m.model]?.[0] || "MicroClaude"));
  rich(body, m.content);
  const end = m.steps?.at(-1);
  const took = typeof end === "string" && end.startsWith("Готово") ? end.replace("Готово за", "Ход работы ·") : "Ход работы";
  n.append(head); if (m.steps) n.append(stepsBar(m.steps, took)); n.append(body); n.body = body;
  const art = m.artifact && artifacts.find(a => a.id === m.artifact);
  if (art) {
    const card = el("div", "filecard"), info = el("div"), eye = btn("", () => openArtifact(art), "eye");
    info.append(el("b", "", art.name), el("small", "", KIND[art.type])); eye.innerHTML = EYE; eye.setAttribute("aria-label", "Открыть");
    card.append(info, eye); body.append(card);
  }
  if (m.content) n.append(actions(m, last));
  return n;
}
function render() {
  const box = $("messages"); box.replaceChildren();
  if (!chat?.messages.length) {
    const w = el("div", "welcome");
    if (tab === "code") {
      const chips = el("div", "chips");
      for (const t of ["Напиши функцию на Python", "Сделай HTML страницу", "Объясни KeyError"]) chips.append(btn(t, () => { $("input").value = t; send(); }));
      w.append(el("h1", "", "Что пишем?"), chips);
    } else w.append(el("div", "av big"), el("h1", "", ghost ? "Это временный чат" : cfg.name ? "Что обдумаем, " + cfg.name + "?" : "Что обдумаем?"));
    box.append(w);
  } else chat.messages.forEach((m, i) => box.append(bubble(m, i === chat.messages.length - 1)));
  box.scrollTop = box.scrollHeight;
  chrome();
}
function chrome() {
  if (window.season) season();
  document.querySelectorAll("#tabs button").forEach(b => b.classList.toggle("on", page ? b.dataset.page === page : b.dataset.tab === tab));
  const code = tab === "code";
  if (document.body.classList.contains("code") !== code) { document.body.classList.toggle("code", code); applyCfg(); }
  $("term").hidden = !code;
  $("term").classList.toggle("busy", !!gen);
  $("termModel").textContent = "MiniClaude · 120M";
  $("termStatus").textContent = gen ? (cfg.deep ? "◌ размышляю…" : "◌ пишу…") : native && !installed().includes("mini") ? "○ модели нет в сборке" : "● готов · офлайн · без лимитов";
  $("modelBtn").replaceChildren(el("b", "", MODELS[modelId()][0]), el("span", "", cfg.deep ? " Глубокий" : " Быстрый"));
  $("newBtn").hidden = !chat?.messages.length;
  $("ghostBtn").hidden = !!chat?.messages.length;
  $("ghostBtn").classList.toggle("on", ghost);
  const all = chat?.messages || [];
  $("mode").textContent = all.length ? all.length + " сообщ. · " + all.filter(m => m.role === "user").length + " запр. · ≈" + all.reduce((n, m) => n + (m.tokens || 0), 0) + " ток." : "MicroClaude может ошибаться · всё на устройстве";
  $("input").placeholder = tab === "code" ? "Опиши задачу…" : "Спросите MicroClaude";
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
  const last = chat.messages.at(-1).content;
  // "draw…", "make…" always go to the model: nothing ready-made answers for it
  const wants = /^\s*(пожалуйста\s+|а\s+|ну\s+)?(сделай|напиши|создай|нарисуй|запили|хочу)/i.test(last);
  const math = wants ? null : calc(last), fact = wants || math ? null : await wiki(last);
  if (math || fact) return answerByTool(model, math ? math.answer : fact.answer,
    math ? "Калькулятор: " + math.expr + " = " + math.answer : "Википедия: статья «" + fact.title + "»");
  if (native && !installed().includes(model)) { toast(MODELS[model][0] + " пока нет в этой сборке"); return modelSheet(); }
  const asked = chat.messages.filter(m => m.role === "user").map(m => m.content);
  let text = asked.at(-1);
  const steps = [{ t: "Прочитал сообщение", d: text }, { t: "Инструменты: не подошли", d: "Калькулятор: в сообщении нет примера.\nВикипедия: подходящей статьи нет.\nОтвечает модель." }];
  if (asked.length > 1 && refersBack(text)) {
    const before = asked.slice(-4, -1);
    text = [...before, text].join("\n");
    steps.push("Сообщение ссылается на прошлые, взял из чата: " + before.map(t => "«" + t.slice(0, 60) + "»").join(", "));
  } else steps.push("Отвечаю на последнее сообщение");
  if (tab === "code" && attached && files[attached] != null) {
    text += "\n```\n" + files[attached].slice(0, 700) + "\n```";
    steps.push("Прочитал файл " + attached + (files[attached].length > 700 ? " (только начало)" : ""));
  }
  const turns = [text];
  steps.push({ t: "Модель " + MODELS[model][0] + (cfg.deep ? ", пишу 5 вариантов" : ", пишу ответ"), d: "Что получила модель:\n" + text });
  gen = { id: ++seq, chatId: chat.id, started: Date.now(), msg: { role: "assistant", content: "", model, steps }, ask: last };
  const node = bubble(gen.msg, false); node.classList.add("live"); gen.node = node;
  gen.bar = stepsBar(gen.msg.steps, "Читаю вопрос", true); node.querySelector(".stepbar").replaceWith(gen.bar); tick();
  $("messages").append(node); $("messages").scrollTop = 1e9; chrome();
  if (native) native.generate(gen.id, model, JSON.stringify(turns), TEMP, TOP_P, MAX_NEW, cfg.deep ? 5 : 1);
  else { onPiece(gen.id, "Это просмотр интерфейса. Модель отвечает только в приложении."); onDone(gen.id, ""); }
}
async function answerByTool(model, answer, step, artifact) {
  const msg = { role: "assistant", content: answer, model, artifact, steps: [{ t: "Прочитал сообщение", d: chat.messages.at(-1).content }, { t: step.split(/[:=]/)[0].trim(), d: step + "\n\nОтвет:\n" + answer }, "Готово за 1 с"], tokens: 0 };
  await saveMessage(chat.id, msg);
  chat = await store.get(chat.id); render(); refresh();
}
window.onPiece = (id, piece) => {
  if (gen?.id !== id) return;
  const box = $("messages"), stick = box.scrollHeight - box.scrollTop - box.clientHeight < 60;
  gen.msg.content += piece; gen.msg.tokens = (gen.msg.tokens || 0) + 1; rich(gen.node.body, gen.msg.content);
  if (stick) box.scrollTop = box.scrollHeight;
};
window.onNote = (id, note) => {
  if (gen?.id !== id) return;
  const cut = note.indexOf(": ");
  gen.msg.steps.push(cut > 0 ? { t: note.slice(0, cut), d: note.slice(cut + 2) } : note);
  if (!$("sheet").hidden && openSteps === gen.msg.steps) stepsSheet(openSteps, true);
};
window.onDone = async (id, error) => {
  if (gen?.id !== id) return;
  const g = gen; gen = null;
  if (g.msg.content) g.msg.steps.push({ t: "Получил ответ: ≈" + (g.msg.tokens || 0) + " токенов", d: g.msg.content }, ...check(g.msg.content).map(c => ({ t: c.split(":")[0], d: c })), "Готово за " + Math.max(1, Math.round((Date.now() - g.started) / 1000)) + " с");
  if (error) toast(error);
  const made = fromAnswer(g.ask, g.msg.content).map(addArtifact);
  if (made.length) g.msg.artifact = made[0].id;
  if (g.msg.content) await saveMessage(g.chatId, g.msg);
  if (chat?.id === g.chatId) chat = await store.get(g.chatId);
  if (!$("sheet").hidden && openSteps === g.msg.steps) stepsSheet(openSteps, false);
  render(); refresh();
  if (made[0]?.type === "game") askApk(made[0]);
};
async function saveMessage(id, msg) {
  await store.append(id, msg);
  const c = await store.get(id); Object.assign(c.messages.at(-1), { model: msg.model, steps: msg.steps, tokens: msg.tokens, artifact: msg.artifact }); await store.put(c);
}
async function send() {
  if (gen) { native?.stop(); return; }
  const text = $("input").value.trim();
  if (!text) return;
  if (!chat) { chat = await store.create("Новый чат", modelId()); chat.kind = ghost ? "tmp" : tab; if (project) chat.project = project; await store.put(chat); }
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
  const q = $("search").value.trim().toLowerCase();
  for (const c of (await store.all()).filter(c => c.kind !== "tmp" && (!q || c.title.toLowerCase().includes(q) || c.messages.some(m => m.content.toLowerCase().includes(q))))) {
    const item = el("div", "item" + (chat?.id === c.id ? " on" : ""));
    item.append(btn((c.kind === "code" ? "›_ " : "") + c.title, () => { stopGen(); dropGhost(); tab = c.kind || "chat"; chat = c; render(); refresh(); drawer(false); }),
      btn("×", async () => { if (!confirm("Удалить этот чат?")) return; if (chat?.id === c.id) { stopGen(); chat = null; } await store.remove(c.id); render(); refresh(); }, "x"));
    list.append(item);
  }
  
}
function dropGhost() { if (chat?.kind === "tmp") store.remove(chat.id); ghost = false; }
function newChat() { project = null; if (page) showPage(null); stopGen(); dropGhost(); chat = null; drawer(false); render(); refresh(); }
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

/* ---------- pocket terminal ---------- */
let termLog = "Карманный терминал. Напиши help.\n";
function runJs(code) {
  // A worker has no access to the page, the app bridge or the network.
  const src = "const out=[];console.log=(...a)=>{out.push(a.map(String).join(' '))};onmessage=e=>{try{const r=(0,eval)(e.data);if(r!==undefined)out.push(String(r))}catch(x){out.push(String(x))}postMessage(out.join('\\n'))}";
  return new Promise(done => {
    const w = new Worker(URL.createObjectURL(new Blob([src])));
    const end = text => { clearTimeout(timer); w.terminate(); done(text); };
    const timer = setTimeout(() => end("Остановлено: дольше 3 секунд"), 3000);
    w.onmessage = e => end(e.data.slice(0, 4000));
    w.onerror = () => end("Ошибка запуска");
    w.postMessage(code);
  });
}
let shellSeq = 0;
const shellWait = new Map();
window.onShell = (id, out) => { shellWait.get(id)?.(out); shellWait.delete(id); };
const shellRun = cmd => new Promise(done => { shellWait.set(++shellSeq, done); native.shell(shellSeq, cmd); });
async function command(line) {
  const [name, ...rest] = line.trim().split(/\s+/), arg = line.trim().slice(name.length).trim();
  const has = Object.hasOwn(files, rest[0] || "");
  switch (name) {
    case "help": return "calc 2+2*3   — калькулятор\nwiki Франция — статья\nls / cat f   — файлы microCode\nwrite f текст — записать файл\nrm f         — удалить\njs 1+1       — выполнить JavaScript\nrun f        — запустить .js или .html\nmodels, date, clear\nЛюбая другая команда уходит в shell телефона (ls, cat, echo, uname, ping…)";
    case "calc": return calc(arg)?.answer ?? "Не понял пример";
    case "wiki": return (await wiki("что такое " + arg))?.answer ?? "Статьи нет";
    case "ls": return Object.keys(files).join("\n") || "Файлов нет";
    case "cat": return has ? files[rest[0]] : "Нет такого файла";
    case "write": if (!rest[0]) return "write имя текст"; files[rest[0]] = arg.slice(rest[0].length).trim(); saveFiles(); return "Записано";
    case "rm": if (!has) return "Нет такого файла"; delete files[rest[0]]; saveFiles(); return "Удалено";
    case "js": return runJs(arg);
    case "run":
      if (!has) return "Нет такого файла";
      if (/\.js$/.test(rest[0])) return runJs(files[rest[0]]);
      if (/\.html?$/.test(rest[0])) { preview(files[rest[0]]); return "Открыл"; }
      return "Запускаются только .js и .html (Python на этом телефоне не выполняется)";
    case "models": return installed().join(", ") || "Нет моделей";
    case "date": return new Date().toLocaleString("ru");
    default: return native ? shellRun(name === "sh" || name === "bash" ? arg : line) : "Команды shell работают только в приложении";
  }
}
function terminal() {
  drawer(false);
  const out = el("pre", "view", termLog), input = el("input"), form = el("form", "cmd");
  Object.assign(input, { type: "text", placeholder: "help", autocapitalize: "off", spellcheck: false });
  form.append(el("span", "", "$"), input);
  form.onsubmit = async e => {
    e.preventDefault();
    const line = input.value.trim();
    if (!line) return;
    input.value = "";
    const res = line === "clear" ? null : await command(line);
    termLog = res === null ? "" : (termLog + "$ " + line + "\n" + res + "\n").slice(-20000);
    out.textContent = termLog; out.scrollTop = out.scrollHeight;
  };
  sheet("Терминал", out, form);
  out.scrollTop = out.scrollHeight; input.focus();
}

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
  if (page && $("sheet").hidden) { showPage(null); return true; }
  if (!$("sheet").hidden) { closeSheet(); return true; }
  if ($("drawer").classList.contains("open")) { drawer(false); return true; }
  return false;
};
$("menu").onclick = () => { drawer(true); refresh(); };
$("shade").onclick = () => drawer(false);
$("newBtn").onclick = $("drawerNew").onclick = newChat;
$("modelBtn").onclick = modelSheet;
$("settingsBtn").onclick = settings;
$("send").onclick = send;
$("input").oninput = grow;
$("input").onkeydown = e => { if (e.key === "Enter" && cfg.enter && !e.shiftKey) { e.preventDefault(); send(); } };
matchMedia("(prefers-color-scheme: dark)").addEventListener("change", applyCfg);
applyCfg(); render(); 
store.all().then(all => Promise.all(all.filter(c => c.kind === "tmp").map(c => store.remove(c.id)))).then(refresh);
