"use strict";
// Ready-made games, drawing commands and slides. These are built by the app, not written by the model.
const KIND = { game: "Игра", picture: "Картинка", slides: "Презентация" };
const shell = (title, body, script) => `<!doctype html>
<meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1,user-scalable=no">
<title>${title}</title>
<style>body{margin:0;background:#1a1a1a;color:#eee;font:18px system-ui;text-align:center;touch-action:none;user-select:none}
canvas{background:#111;border-radius:12px;max-width:96vw}button{font:inherit;border:0;border-radius:12px;background:#d97757;color:#fff;padding:12px 18px;margin:3px}</style>
<h3>${title}</h3>
${body}
<script>
${script}
</script>`;
const CANVAS = '<div id="s">0</div><canvas id="c" width="320" height="420"></canvas>';
const PRE = "const c=document.getElementById('c'),x=c.getContext('2d'),s=document.getElementById('s');";
const GAMES = [
  ["Змейка", /змейк|snake/, shell("Змейка", CANVAS + "<p>Свайпай</p>", PRE + `
let b,d,n,f,score,px,py;const W=16,H=21,food=()=>{do f=[Math.random()*W|0,Math.random()*H|0];while(b.some(p=>p[0]==f[0]&&p[1]==f[1]))};
function reset(){b=[[8,10]];d=n=[1,0];score=0;food()}
onpointerdown=e=>{px=e.clientX;py=e.clientY};onpointerup=e=>{const dx=e.clientX-px,dy=e.clientY-py;if(Math.hypot(dx,dy)<15)return;const t=Math.abs(dx)>Math.abs(dy)?[Math.sign(dx),0]:[0,Math.sign(dy)];if(t[0]+d[0]||t[1]+d[1])n=t};
function step(){d=n;const h=[b[0][0]+d[0],b[0][1]+d[1]];if(h[0]<0||h[1]<0||h[0]>=W||h[1]>=H||b.some(p=>p[0]==h[0]&&p[1]==h[1]))return reset();
b.unshift(h);if(h[0]==f[0]&&h[1]==f[1]){score++;food()}else b.pop();
x.clearRect(0,0,320,420);x.fillStyle='#d97757';x.fillRect(f[0]*20+2,f[1]*20+2,16,16);x.fillStyle='#7c6';b.forEach(p=>x.fillRect(p[0]*20+1,p[1]*20+1,18,18));s.textContent=score}
reset();setInterval(step,150);`)],
  ["Понг", /понг|пинг.?понг|pong|теннис/, shell("Понг", CANVAS + "<p>Води пальцем</p>", PRE + `
let bx=160,by=200,vx=2.5,vy=3,p=160,e=160,score=0;
onpointermove=onpointerdown=ev=>{const r=c.getBoundingClientRect();p=(ev.clientX-r.left)*320/r.width};
function loop(){bx+=vx;by+=vy;if(bx<6||bx>314)vx=-vx;e+=Math.max(-2.6,Math.min(2.6,bx-e));
if(by>396&&vy>0&&Math.abs(bx-p)<40){vy=-Math.abs(vy)-.15;vx+=(bx-p)/20;score++}if(by<24&&vy<0&&Math.abs(bx-e)<40)vy=-vy;
if(by<0||by>420){score=0;bx=160;by=200;vx=2.5;vy=3}
x.clearRect(0,0,320,420);x.fillStyle='#eee';x.fillRect(p-35,404,70,8);x.fillRect(e-35,8,70,8);x.beginPath();x.arc(bx,by,6,0,7);x.fill();s.textContent=score;requestAnimationFrame(loop)}loop();`)],
  ["Летающий крабик", /flappy|флаппи|летающ|прыгающ/, shell("Летающий крабик", CANVAS + "<p>Тапай</p>", PRE + `
let y,v,pipes,t,score;function reset(){y=200;v=0;pipes=[];t=0;score=0}onpointerdown=()=>v=-5;
function loop(){v+=.25;y+=v;if(t++%95==0)pipes.push({x:320,h:60+Math.random()*200});x.clearRect(0,0,320,420);x.fillStyle='#4a7';
for(const p of pipes){p.x-=2;x.fillRect(p.x,0,42,p.h);x.fillRect(p.x,p.h+130,42,420);if(p.x==60)score++;if(p.x<80&&p.x+42>58&&(y<p.h||y+16>p.h+130))return reset(),requestAnimationFrame(loop)}
pipes=pipes.filter(p=>p.x>-42);x.fillStyle='#d97757';x.fillRect(58,y,22,16);x.fillStyle='#111';x.fillRect(63,y+3,3,6);x.fillRect(73,y+3,3,6);if(y>420||y<-20)reset();s.textContent=score;requestAnimationFrame(loop)}
reset();loop();`)],
  ["Крестики-нолики", /крестик|нолик|tic/, shell("Крестики-нолики", '<div id="s">Ты за крестики</div><div id="g" style="display:grid;grid-template-columns:repeat(3,90px);justify-content:center"></div><button onclick="reset()">Заново</button>', `
const g=document.getElementById('g'),s=document.getElementById('s'),L=[[0,1,2],[3,4,5],[6,7,8],[0,3,6],[1,4,7],[2,5,8],[0,4,8],[2,4,6]];let f,over;
const win=m=>L.some(l=>l.every(i=>f[i]==m));
function draw(){[...g.children].forEach((b,i)=>b.textContent=f[i]||' ')}
function end(m){if(win(m)){s.textContent=m=='X'?'Ты победил!':'Победил крабик';return over=true}if(f.every(Boolean)){s.textContent='Ничья';return over=true}}
function move(i){if(over||f[i])return;f[i]='X';draw();if(end('X'))return;const free=f.map((v,i)=>v?-1:i).filter(i=>i>=0),find=m=>free.find(i=>{f[i]=m;const w=win(m);f[i]='';return w});
let j=find('O')??find('X')??(f[4]?free[Math.random()*free.length|0]:4);f[j]='O';draw();end('O')}
function reset(){f=Array(9).fill('');over=false;s.textContent='Ты за крестики';draw()}
for(let i=0;i<9;i++){const b=document.createElement('button');b.style.cssText='height:90px;font-size:40px;background:#333';b.onclick=()=>move(i);g.append(b)}reset();`)],
  ["Кликер", /кликер|clicker/, shell("Кликер", '<div id="s" style="font-size:48px">0</div><button id="b" style="font-size:60px;border-radius:50%;width:180px;height:180px">🦀</button><p><button id="u">Улучшить (10)</button></p>', `
let n=0,p=1,cost=10;const s=document.getElementById('s'),u=document.getElementById('u'),show=()=>{s.textContent=n;u.textContent='Улучшить +1 ('+cost+')'};
document.getElementById('b').onclick=()=>{n+=p;show()};u.onclick=()=>{if(n<cost)return;n-=cost;p++;cost*=2;show()};`)],
  ["2048", /2048/, shell("2048", '<div id="s"></div><div id="g" style="display:grid;grid-template-columns:repeat(4,70px);gap:6px;justify-content:center"></div><p>Свайпай</p>', `
const g=document.getElementById('g'),s=document.getElementById('s');let a=Array(16).fill(0),score=0,px,py;
function add(){const f=a.map((v,i)=>v?-1:i).filter(i=>i>=0);if(f.length)a[f[Math.random()*f.length|0]]=Math.random()<.9?2:4}
function draw(){g.innerHTML='';a.forEach(v=>{const d=document.createElement('div');d.textContent=v||'';d.style.cssText='height:70px;line-height:70px;border-radius:8px;font-size:24px;background:'+(v?'hsl('+(40-Math.log2(v)*4)+',70%,45%)':'#333');g.append(d)});s.textContent=score}
function move(dir){const before=a.join();for(let k=0;k<4;k++){const ids=[0,1,2,3].map(i=>dir=='l'?k*4+i:dir=='r'?k*4+3-i:dir=='u'?i*4+k:(3-i)*4+k);let v=ids.map(i=>a[i]).filter(Boolean);
for(let i=0;i<v.length-1;i++)if(v[i]==v[i+1]){v[i]*=2;score+=v[i];v.splice(i+1,1)}ids.forEach((id,i)=>a[id]=v[i]||0)}if(a.join()!=before){add();draw()}}
onpointerdown=e=>{px=e.clientX;py=e.clientY};onpointerup=e=>{const dx=e.clientX-px,dy=e.clientY-py;if(Math.hypot(dx,dy)>20)move(Math.abs(dx)>Math.abs(dy)?(dx<0?'l':'r'):(dy<0?'u':'d'))};add();add();draw();`)]
];
const SHAPES = [
  [/неб|ноч/, "фон: ночное небо", '<rect width="400" height="300" fill="#1d2b4a"/>', -2],
  [/солнц/, "круг: солнце", '<circle cx="330" cy="60" r="34" fill="#ffd23f"/>'],
  [/лун/, "круг: луна", '<circle cx="70" cy="60" r="28" fill="#f4f1d0"/>'],
  [/звезд|звёзд/, "звёзды", '<g fill="#ffe680"><circle cx="120" cy="40" r="4"/><circle cx="200" cy="70" r="3"/><circle cx="260" cy="30" r="4"/><circle cx="40" cy="120" r="3"/></g>'],
  [/гор/, "треугольники: горы", '<path fill="#6b7a8f" d="M0 240L90 110l60 80 70-120 110 170z"/><path fill="#fff" d="M199 100l21-30 22 34-22-8z"/>', -1],
  [/облак|туч/, "облако", '<g fill="#fff"><circle cx="90" cy="70" r="22"/><circle cx="118" cy="60" r="28"/><circle cx="146" cy="72" r="20"/><rect x="90" y="70" width="56" height="22"/></g>'],
  [/дом/, "квадрат и крыша: дом", '<rect x="60" y="160" width="100" height="90" fill="#c8643f"/><path fill="#7a3b25" d="M45 165L110 105l65 60z"/><rect x="95" y="200" width="30" height="50" fill="#4a2a1a"/><rect x="72" y="178" width="22" height="22" fill="#ffe9a8"/>'],
  [/[её]лк/, "ёлка", '<rect x="285" y="225" width="16" height="30" fill="#6b4a2f"/><path fill="#2f8f4e" d="M293 90l-38 55h18l-35 45h22l-32 40h130l-32-40h22l-35-45h18z"/><circle cx="280" cy="180" r="5" fill="#e33"/><circle cx="310" cy="210" r="5" fill="#fd0"/>'],
  [/дерев|лес/, "дерево", '<rect x="215" y="180" width="18" height="70" fill="#6b4a2f"/><circle cx="224" cy="160" r="42" fill="#3f9f55"/>'],
  [/краб|клод/, "крабик", '<g transform="translate(150 205) scale(8)" shape-rendering="crispEdges"><path fill="#D97757" d="M2 0h11v6H2zM0 2h2v2H0zM13 2h2v2h-2zM3 6h1v2H3zM5 6h1v2H5zM9 6h1v2H9zM11 6h1v2h-1z"/><path fill="#1a1a1a" d="M4 2h1v2H4zM10 2h1v2h-1z"/></g>', 1],
  [/кот|кошк/, "кот", '<g fill="#f2a65a"><circle cx="200" cy="215" r="34"/><path d="M170 200l-4-42 30 24zM230 200l4-42-30 24z"/></g><g fill="#222"><circle cx="188" cy="208" r="4"/><circle cx="212" cy="208" r="4"/><path d="M195 222h10l-5 6z"/></g>', 1],
  [/снеговик/, "три круга: снеговик", '<g fill="#fff" stroke="#bcd"><circle cx="340" cy="230" r="30"/><circle cx="340" cy="185" r="22"/><circle cx="340" cy="150" r="16"/></g><path fill="#f80" d="M340 150l22 5-22 3z"/>', 1],
  [/машин|авто/, "машина", '<path fill="#d33" d="M180 250h120v-25h-25l-20-25h-45l-10 25h-20z"/><g fill="#222"><circle cx="205" cy="252" r="12"/><circle cx="275" cy="252" r="12"/></g>', 2],
  [/цвет(ок|ы|ами)/, "цветок", '<path stroke="#383" stroke-width="5" d="M40 270v-40"/><g fill="#f6a"><circle cx="40" cy="215" r="11"/><circle cx="26" cy="228" r="11"/><circle cx="54" cy="228" r="11"/><circle cx="40" cy="240" r="11"/></g><circle cx="40" cy="228" r="8" fill="#fd0"/>', 2]
];
const ASK = /(сделай|напиши|создай|нарисуй|хочу|запили|сгенерируй|давай)/;
const escapeHtml = t => t.replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));

async function make(text) {
  const t = text.toLowerCase();
  if (!ASK.test(t)) return null;
  if (/презентац|слайд/.test(t)) {
    const topic = text.replace(/.*?(презентаци\S*|слайд\S*)\s*(про|о|об|на тему)?\s*/i, "").replace(/[?.!]+$/, "").trim() || "Моя тема";
    const fact = await wiki("что такое " + topic), body = fact ? fact.answer.split("\n")[0] : "Напиши здесь главное о теме.";
    const slides = [[topic, "Презентация"], ["Что это", body], ["Главные мысли", "• …<br>• …<br>• …"], ["Спасибо!", "Вопросы?"]];
    const html = shell(escapeHtml(topic), '<div id="d" style="background:#eee;color:#111;margin:12px;border-radius:14px;min-height:60vh;padding:24px"></div><button onclick="go(-1)">‹</button><button onclick="go(1)">›</button>',
      "const S=" + JSON.stringify(slides.map(([h, b], i) => [escapeHtml(h), i === 2 ? b : escapeHtml(b)])).replace(/</g, "\\u003c") + ";let i=0;function go(k){i=Math.max(0,Math.min(S.length-1,i+k));document.getElementById('d').innerHTML='<h1>'+S[i][0]+'</h1><p>'+S[i][1]+'</p>'}go(0)");
    return { type: "slides", name: topic, files: { "index.html": html }, say: "Сделал черновик презентации из " + slides.length + " слайдов по шаблону." + (fact ? "" : " Статьи по теме нет, текст впиши сам.") };
  }
  const game = GAMES.find(g => g[1].test(t));
  if (game && !/нарисуй/.test(t)) return { type: "game", name: game[0], files: { "index.html": game[2] }, say: "Готово: игра «" + game[0] + "». Это готовый шаблон приложения, а не код, написанный моделью. Открой её глазом." };
  if (/игр/.test(t) && !/нарисуй/.test(t)) return { say: "Пока умею собирать такие игры: " + GAMES.map(g => g[0]).join(", ") + ". Напиши, например: «сделай игру змейка». Другие модель сама пока не напишет." };
  if (/нарисуй|картинк|рисунок/.test(t)) {
    const found = SHAPES.filter(s => s[0].test(t));
    if (!found.length) return { say: "Умею рисовать: солнце, луну, звёзды, небо, горы, облако, дом, ёлку, дерево, крабика, кота, снеговика, машину и цветок. Напиши, что из этого нарисовать." };
    const night = found.some(s => s[3] === -2);
    const svg = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 400 300">' + (night ? "" : '<rect width="400" height="300" fill="#bfe3ff"/>') +
      found.filter(s => s[3] === -2).map(s => s[2]).join("") + '<rect y="250" width="400" height="50" fill="' + (night ? "#dfe7ef" : "#7cbf6b") + '"/>' +
      found.filter(s => s[3] !== -2).sort((a, b) => (a[3] || 0) - (b[3] || 0)).map(s => s[2]).join("") + "</svg>";
    return { type: "picture", name: text.replace(/.*нарисуй\s*/i, "").slice(0, 30) || "Картинка", files: { "picture.svg": svg }, commands: found.map(s => s[1]), say: "Нарисовал командами: " + found.map(s => s[1]).join("; ") + "." };
  }
  return null;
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
  if (a.type === "game") row.append(btn("Сделать APK", () => askApk(a)));
  row.append(btn("Удалить", () => { if (!confirm("Удалить?")) return; artifacts = artifacts.filter(x => x.id !== a.id); save("mc.artifacts", artifacts); closeSheet(); if (page) showPage(page); }));
  sheet(a.name, view, row);
}
function askApk(a) {
  const s = $("sheet"), card = el("div", "ask"), yes = btn("Да!", () => { closeSheet(); buildApk(a); }, "white"), no = btn("Нет.", () => closeSheet(), "gray");
  card.append(el("div", "av big"), el("h2", "", "Сделать APK?"), yes, no);
  s.replaceChildren(card); s.hidden = false; s.onclick = null;
}
if (typeof module !== "undefined") module.exports = { make };
