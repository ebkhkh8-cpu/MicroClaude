"use strict";
// Exact tools that answer instead of the model when they can.

// Recursive-descent arithmetic: + - * / ^ ( ) and sqrt (written as "r").
function evaluate(src) {
  let i = 0;
  const eat = c => src[i] === c && ++i;
  const expr = () => { let v = term(); for (;;) { if (eat("+")) v += term(); else if (eat("-")) v -= term(); else return v; } };
  const term = () => { let v = unary(); for (;;) { if (eat("*")) v *= unary(); else if (eat("/")) v /= unary(); else return v; } };
  const unary = () => eat("-") ? -unary() : eat("r") ? Math.sqrt(unary()) : power();
  const power = () => { const v = atom(); return eat("^") ? v ** unary() : v; };
  const atom = () => {
    if (eat("(")) { const v = expr(); if (!eat(")")) throw 0; return v; }
    const m = /^\d+(\.\d+)?/.exec(src.slice(i));
    if (!m) throw 0;
    i += m[0].length; return +m[0];
  };
  const v = expr();
  if (i !== src.length) throw 0;
  return v;
}

function calc(text) {
  let s = " " + text.toLowerCase().replace(/ё/g, "е") + " ";
  s = s.replace(/(сколько будет|сколько это|посчитай|вычисли|реши|чему равно|сколько|будет|равно|пж|плиз)/g, " ")
    .replace(/(\d+(?:[.,]\d+)?)\s*(%|процент(?:ов|а)?)\s*от\s*(\d+(?:[.,]\d+)?)/g, "($3*$1/100)")
    .replace(/(квадратный )?корень (из )?/g, "r").replace(/в квадрате/g, "^2").replace(/в кубе/g, "^3").replace(/в степени/g, "^")
    .replace(/умножить на|умножить|[×х]/g, "*").replace(/разделить на|поделить на|[÷:]/g, "/")
    .replace(/плюс/g, "+").replace(/минус/g, "-").replace(/,/g, ".").replace(/[=?!\s]+/g, "").replace(/\.$/, "");
  if (!/\d/.test(s) || !/[+\-*/^r]/.test(s) || !/^[\d.+\-*/^()r]+$/.test(s)) return null;
  try {
    const v = evaluate(s);
    if (!Number.isFinite(v)) return { answer: "Это посчитать нельзя (например, деление на ноль).", expr: s };
    return { answer: String(+v.toPrecision(12)), expr: s.replace(/r/g, "√") };
  } catch { return null; }
}

const norm = t => t.toLowerCase().replace(/ё/g, "е").replace(/[«»"?!.]/g, "").trim();
let wikiIndex = null;
function loadWiki() {
  return new Promise(done => {
    if (wikiIndex) return done(wikiIndex);
    const s = document.createElement("script");
    s.src = "wiki.js";
    s.onload = () => {
      wikiIndex = new Map();
      for (const [title, text] of window.WIKI) {
        const key = norm(title).replace(/\s*\(.*\)$/, "");
        if (!wikiIndex.has(key)) wikiIndex.set(key, [title, text]);
        const p = key.match(/^([^,]+), (\S+)/);  // "Пушкин, Александр Сергеевич"
        if (p) wikiIndex.set(p[2] + " " + p[1], [title, text]);
      }
      delete window.WIKI; done(wikiIndex);
    };
    s.onerror = () => done(null);
    document.head.append(s);
  });
}
// The word as typed, then with common Russian case endings replaced.
function forms(w) {
  const out = [w];
  if (!w.includes(" ") && w.length > 3) {
    const stem = w.slice(0, -1);
    out.push(stem + "а", stem + "я", stem, stem + "ь", stem + "й");
    if (/(ом|ем|ой|ей)$/.test(w)) out.push(w.slice(0, -2), w.slice(0, -2) + "а");
  }
  return out;
}
async function wiki(text) {
  const t = norm(text);
  const capital = t.match(/(?:столица|столицу) ([а-яa-z -]+)$/);
  const m = capital || t.match(/^(?:а )?(?:что такое|кто такой|кто такая|кто это|расскажи (?:мне )?(?:про|о|об)|википедия) ([а-яa-z0-9 ,-]+)$/);
  if (!m) return null;
  const index = await loadWiki();
  if (!index) return null;
  for (const f of forms(m[1].trim())) {
    const hit = index.get(f);
    if (!hit) continue;
    let body = hit[1];
    if (capital) {
      const s = body.split(/(?<=\.) /).find(x => /столиц/i.test(x));
      if (!s) return null;
      body = s;
    }
    return { answer: body + "\n\nЧто именно тебе интересно? С радостью расскажу, что знаю 😁\n(по Википедии, статья «" + hit[0] + "», CC BY-SA)", title: hit[0] };
  }
  return null;
}
if (typeof module !== "undefined") module.exports = { calc };
