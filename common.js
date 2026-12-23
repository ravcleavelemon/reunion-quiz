// テレビ・スマホ・編集画面で共通の処理

const $ = (s, el = document) => el.querySelector(s);
const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const store = {
  get(k) { try { return JSON.parse(localStorage.getItem(k)); } catch { return null; } },
  set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch { } },
  del(k) { try { localStorage.removeItem(k); } catch { } },
};
const randomId = n => Array.from(crypto.getRandomValues(new Uint32Array(n)), x => "abcdefghjkmnpqrstuvwxyz23456789"[x % 31]).join("");

// ---- 問題の形式 ----
const TYPES = {
  choice: "選択（1つ選ぶ）",
  ox: "○×",
  multi: "複数選択（全部当てる）",
  order: "並べ替え",
  match: "組み合わせ",
  number: "数字（ぴったり）",
  near: "数字（一番近いチームが正解）",
  text: "文字入力",
  buzz: "早押し（口頭で回答）",
  blur: "だんだん見える写真",
  hint: "段階ヒント",
  audio: "イントロ・音声",
  spot: "写真タップ",
  draw: "手書き",
  major: "多数派（一番多い答えが正解）",
};
const GROUPS = { "基本": ["choice", "ox", "multi", "order", "match", "number", "near", "text", "buzz"], "写真・音・ヒント": ["blur", "hint", "audio", "spot"], "盛り上げ": ["draw", "major"] };
// 出し方だけの形式は、答え方を q.by（text / choice / buzz）で選ぶ。kind は実際の答え方
const BY = { text: "文字入力", choice: "選択（1つ選ぶ）", buzz: "早押し（口頭で回答）" };
const kind = q => ["blur", "hint", "audio"].includes(q.type) ? (BY[q.by] ? q.by : "text") : q.type;
const hasOptions = q => ["choice", "multi", "order", "match", "major"].includes(kind(q));
// 段階が進むと点が下がる形式の段階数（0なら段階なし）
const stages = q => q.type === "blur" ? 5 : q.type === "hint" ? Math.max(1, (q.hints || []).length) : 0;
const worth = (q, s) => Math.ceil((Number(q.points) || 0) * (stages(q) - s) / stages(q));
const canBet = q => !stages(q);
// 大きいデータ。共有するときは別々に保存する
const MEDIA = ["img", "ansImg", "audio"];
const okMedia = (k, v) => (k === "audio" ? /^data:audio\/[a-z0-9.+-]+;base64,[A-Za-z0-9+/=]+$/ : /^data:image\/[a-z+]+;base64,[A-Za-z0-9+/=]+$/).test(v);

// 未完成なら、足りないものを返す
function problem(q) {
  const k = kind(q), empty = l => !l || l.some(x => !String(x ?? "").trim());
  if (!q.text.trim()) return "問題文がありません";
  if (["blur", "spot"].includes(q.type) && !q.img) return "写真がありません";
  if (q.type === "spot" && !q.area) return "正解の場所がありません";
  if (q.type === "audio" && !q.audio) return "音がありません";
  if (q.type === "hint" && (empty(q.hints) || q.hints.length < 2)) return "空のヒントがあります";
  if (hasOptions(q) && (empty(q.options) || q.options.length < 2)) return "空の選択肢があります";
  if (k === "match" && (empty(q.pairs) || q.pairs.length !== q.options.length)) return "組み合わせの相手がありません";
  if ((k === "choice" || k === "multi") && !q.correct?.length) return "正解が選ばれていません";
  if (k === "ox" && !["o", "x"].includes(q.answer)) return "正解が選ばれていません";
  if ((k === "number" || k === "near") && isNaN(toNum(q.answer))) return "正解の数字がありません";
  if (k === "text" && !norm(q.answer)) return "正解がありません";
}

// ---- 通信（Firebase / お試しモード） ----
const DEMO = !DATABASE_URL;
const db = DEMO ? demoDb() : firebaseDb();

function firebaseDb() {
  firebase.initializeApp({ databaseURL: DATABASE_URL.trim().replace(/\/+$/, "") });
  const d = firebase.database();
  return {
    now: firebase.database.ServerValue.TIMESTAMP,
    set: (p, v) => d.ref(p).set(v),
    update: (p, m) => d.ref(p).update(m),
    get: p => d.ref(p).once("value").then(s => s.val()),
    on(p, cb, err) {
      const r = d.ref(p), f = s => cb(s.val());
      r.on("value", f, err || (e => console.error(e)));
      return () => r.off("value", f);
    },
    onConnected: cb => d.ref(".info/connected").on("value", s => cb(!!s.val())),
    offlineSet: (p, v) => d.ref(p).onDisconnect().set(v),
    offlineCancel: p => d.ref(p).onDisconnect().cancel(),
  };
}

function demoDb() {
  const KEY = "quiz-demo-db", subs = new Set();
  const read = () => store.get(KEY) || {};
  const at = (o, p) => p.split("/").reduce((x, k) => x?.[k], o) ?? null;
  const check = () => {
    const o = read();
    for (const s of [...subs]) {
      const j = JSON.stringify(at(o, s.p));
      if (j !== s.last) { s.last = j; s.cb(JSON.parse(j)); }
    }
  };
  addEventListener("storage", check);
  setInterval(check, 400);
  return {
    now: { ".sv": "timestamp" },
    async set(p, v) {
      const o = read(), ks = p.split("/"), last = ks.pop();
      let x = o;
      for (const k of ks) x = x[k] ??= {};
      if (v === null) delete x[last];
      else x[last] = JSON.parse(JSON.stringify(v), (k, y) => y?.[".sv"] ? Date.now() : y);
      store.set(KEY, o);
      setTimeout(check);
    },
    get: async p => at(read(), p),
    on(p, cb) { const s = { p, cb }; subs.add(s); setTimeout(check); return () => subs.delete(s); },
    onConnected: cb => cb(true),
    offlineSet() { },
    offlineCancel() { },
  };
}

// ---- 問題データの保存（このブラウザーの中。GitHubには載らない） ----
const quizDb = () => new Promise((ok, ng) => {
  const r = indexedDB.open("quiz-taikai", 1);
  r.onupgradeneeded = () => r.result.createObjectStore("kv");
  r.onsuccess = () => ok(r.result);
  r.onerror = () => ng(r.error);
});
async function loadQuiz() {
  const d = await quizDb();
  return new Promise((ok, ng) => {
    const r = d.transaction("kv").objectStore("kv").get("quiz");
    r.onsuccess = () => ok((r.result || SAMPLE()).map(q => (q.id ||= randomId(8), q)));
    r.onerror = () => ng(r.error);
  });
}
async function saveQuiz(qs) {
  const d = await quizDb();
  return new Promise((ok, ng) => {
    const t = d.transaction("kv", "readwrite");
    t.objectStore("kv").put(qs, "quiz");
    t.oncomplete = ok;
    t.onerror = t.onabort = () => ng(t.error);
  });
}

// ---- みんなで編集（Firebaseに暗号化して保存） ----
// 共有キーは編集用リンクの # の後ろに入る。キーがないと保存場所も中身も分からない。
const withTimeout = (p, ms) => Promise.race([p, new Promise((_, ng) => setTimeout(() => ng(new Error("timeout")), ms))]);
async function openShare(key) {
  const te = new TextEncoder(), raw = await crypto.subtle.importKey("raw", te.encode(key), "PBKDF2", false, ["deriveBits"]);
  const bits = new Uint8Array(await crypto.subtle.deriveBits({ name: "PBKDF2", hash: "SHA-256", salt: te.encode("quiz-taikai"), iterations: 200000 }, raw, 384));
  const aes = await crypto.subtle.importKey("raw", bits.slice(0, 32), "AES-GCM", false, ["encrypt", "decrypt"]);
  const id = Array.from(bits.slice(32), b => b.toString(16).padStart(2, "0")).join("");
  const cache = new Map();
  const enc = async s => {
    const iv = crypto.getRandomValues(new Uint8Array(12)), ct = new Uint8Array(await crypto.subtle.encrypt({ name: "AES-GCM", iv }, aes, te.encode(s)));
    let b = String.fromCharCode(...iv);
    for (let i = 0; i < ct.length; i += 8192) b += String.fromCharCode(...ct.subarray(i, i + 8192));
    const out = btoa(b); cache.set(out, s); return out;
  };
  const dec = async c => {
    if (!cache.has(c)) {
      const u = Uint8Array.from(atob(c), x => x.charCodeAt(0));
      cache.set(c, new TextDecoder().decode(await crypto.subtle.decrypt({ name: "AES-GCM", iv: u.slice(0, 12) }, aes, u.slice(12))));
    }
    return cache.get(c);
  };
  // DBの中身 → 問題の配列
  const decode = async items => {
    const out = [];
    for (const [qid, x] of Object.entries(items || {})) {
      try {
        const q = { ...JSON.parse(await dec(x.d)), id: qid, o: x.o };
        for (const k of MEDIA) if (x[k]) { const v = await dec(x[k]); if (okMedia(k, v)) q[k] = v; }
        if (TYPES[q.type]) out.push(q);
      } catch { }
    }
    return out.sort((a, b) => a.o - b.o || (a.id < b.id ? -1 : 1));
  };
  const path = `quizzes/${id}`;
  return { path, enc, dec, decode, pull: async () => decode(await withTimeout(db.get(`${path}/items`), 25000)) };
}
// 共有中なら最新の問題を取ってきて、このブラウザーにも控えを残す
async function latestQuiz() {
  const s = store.get("quiz-share");
  if (s && !DEMO) try {
    const q = await (await openShare(s.key)).pull();
    if (q.length) { await saveQuiz(q); return { quiz: q, fresh: true }; }
  } catch { }
  return { quiz: await loadQuiz(), fresh: !s };
}

// ---- 採点 ----
// 全角半角・大文字小文字・ひらがなカタカナ・空白や記号の違いは無視する
const norm = s => String(s ?? "").normalize("NFKC").toLowerCase()
  .replace(/[\u30a1-\u30f6]/g, c => String.fromCharCode(c.charCodeAt(0) - 0x60))
  .replace(/[\s、。，．,.・!！?？「」『』()（）\-‐]/g, "");
const toNum = s => {
  const t = String(s ?? "").normalize("NFKC").replace(/[,\s]/g, "");
  return t === "" ? NaN : Number(t);
};
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);

// answers: {チームID: {v, t}} → {チームID: true/false}
// perm: 並べ替え・組み合わせで、画面上のi番目に出ているものの元の番号
function judge(q, answers, perm) {
  const out = {}, ids = Object.keys(answers || {}), k = kind(q);
  const right = [...(q.correct || [])].sort((a, b) => a - b);
  const dist = id => Math.abs(toNum(answers[id].v) - toNum(q.answer));
  const best = k === "near" ? Math.min(...ids.map(dist).filter(x => !isNaN(x))) : 0;
  const top = k === "major" ? topOf(answers) : [];
  for (const id of ids) {
    const v = answers[id].v;
    out[id] =
      k === "choice" ? right.includes(v) :
      k === "major" ? top.includes(v) :
      k === "ox" ? v === q.answer :
      k === "multi" ? same([...v].sort((a, b) => a - b), right) :
      k === "order" ? same(v.map(i => perm[i]), q.options.map((_, i) => i)) :
      k === "match" ? q.options.every((_, i) => q.pairs[perm[v[i]]] === q.pairs[i]) :
      k === "number" ? toNum(v) === toNum(q.answer) :
      k === "near" ? dist(id) === best :
      k === "text" ? String(q.answer).split(/[\/／\n]/).some(a => norm(a) && norm(a) === norm(v)) :
      k === "spot" ? !!q.area && Math.hypot(v[0] - q.area.x, (v[1] - q.area.y) * (q.ar || .75)) <= q.area.r :
      false;
  }
  return out;
}
// 多数派: 一番多い選択肢の番号。同数なら両方。全チームがばらばらなら無し
function topOf(answers) {
  const n = {}, all = Object.values(answers || {});
  for (const a of all) n[a.v] = (n[a.v] || 0) + 1;
  const max = Math.max(0, ...Object.values(n));
  return max > 1 || all.length === 1 ? Object.keys(n).filter(i => n[i] === max).map(Number) : [];
}

const MARK = "ABCDEFGH";
// type は kind()、options は画面に出ている順
function showAnswer(type, v, options, unit) {
  if (v === undefined || v === null) return "";
  if (type === "choice" || type === "major") return `${MARK[v]} ${options[v]}`;
  if (type === "ox") return v === "o" ? "○" : "×";
  if (type === "multi") return [...v].sort((a, b) => a - b).map(i => MARK[i]).join("・");
  if (type === "order") return v.map(i => MARK[i]).join(" → ");
  if (type === "match") return v.map((j, i) => `${MARK[i]}\u2060-\u2060${j + 1}`).join("　");
  if (type === "number" || type === "near") return `${v}${unit || ""}`;
  if (type === "spot") return "タップ済み";
  if (type === "buzz" || type === "draw") return "";
  return String(v);
}
function correctText(q) {
  const k = kind(q);
  if (k === "ox") return q.answer === "o" ? "○" : "×";
  if (k === "choice" || k === "multi") return (q.correct || []).map(i => q.options[i]).join("・");
  if (k === "order") return q.options.join(" → ");
  if (k === "number" || k === "near") return `${q.answer}${q.unit || ""}`;
  if (k === "spot" || k === "major" || k === "match") return "";
  return String(q.answer || "").split(/[\/／\n]/)[0];
}

// ---- 写真タップ・手書きの絵 ----
// 写真の上に印を重ねる。座標は横1000、縦1000×縦横比
const spotSvg = (src, ar, inner = "") => `<svg class="spot" viewBox="0 0 1000 ${Math.round(1000 * (Number(ar) || .75))}"><image href="${esc(src)}" width="1000" height="${Math.round(1000 * (Number(ar) || .75))}"/>${inner}</svg>`;
// 手書きは「色番号:x,y x,y|色番号:…」の文字列。横1000、縦750
const INK = ["#1c2b26", "#d5382f", "#2b62a8"];
const inkPaths = v => String(v || "").split("|").filter(s => /^[0-2]:\d+,\d+( \d+,\d+)*$/.test(s))
  .map(s => `<polyline points="${s.slice(2)}${s.includes(" ") ? "" : " " + s.slice(2)}" stroke="${INK[s[0]]}"/>`).join("");
const inkSvg = (v, attr = "") => `<svg class="ink" viewBox="0 0 1000 750" ${attr}><g fill="none" stroke-width="14" stroke-linecap="round" stroke-linejoin="round">${inkPaths(v)}</g></svg>`;

// 音をモノラルのWAVにする
function toWav(f, rate) {
  const b = new DataView(new ArrayBuffer(44 + f.length * 2)), w = (o, s) => [...s].forEach((c, i) => b.setUint8(o + i, c.charCodeAt(0)));
  w(0, "RIFF"); b.setUint32(4, 36 + f.length * 2, true); w(8, "WAVEfmt "); b.setUint32(16, 16, true); b.setUint16(20, 1, true); b.setUint16(22, 1, true);
  b.setUint32(24, rate, true); b.setUint32(28, rate * 2, true); b.setUint16(32, 2, true); b.setUint16(34, 16, true); w(36, "data"); b.setUint32(40, f.length * 2, true);
  f.forEach((x, i) => b.setInt16(44 + i * 2, Math.max(-1, Math.min(1, x)) * 32767, true));
  const u = new Uint8Array(b.buffer); let s = "";
  for (let i = 0; i < u.length; i += 8192) s += String.fromCharCode(...u.subarray(i, i + 8192));
  return "data:audio/wav;base64," + btoa(s);
}

// ---- 見本の問題 ----
const svgData = (w, h, body) => "data:image/svg+xml;base64," + btoa(`<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}">${body}</svg>`);
const sampleMelon = () => svgData(1200, 900, `<rect width="1200" height="900" fill="#bfe3f2"/><rect y="640" width="1200" height="260" fill="#ecd9a4"/><path d="M180 420A420 420 0 0 0 1020 420Z" fill="#2f7d3b"/><path d="M225 420A375 375 0 0 0 975 420Z" fill="#eef5d2"/><path d="M255 420A345 345 0 0 0 945 420Z" fill="#e8443c"/>${[[380, 500], [500, 560], [600, 480], [700, 570], [820, 500], [600, 660], [480, 660], [720, 670]].map(([x, y]) => `<ellipse cx="${x}" cy="${y}" rx="14" ry="24" fill="#2a1712"/>`).join("")}`);
const sampleFish = () => svgData(1200, 800, `<rect width="1200" height="800" fill="#9fd3e6"/>${Array.from({ length: 24 }, (_, i) => `<g transform="translate(${120 + i % 6 * 192} ${110 + Math.floor(i / 6) * 192}) scale(${i === 15 ? -1 : 1} 1)"><ellipse rx="62" ry="36" fill="#f08a3c"/><path d="M50 0L92 -32V32Z" fill="#d96f22"/><circle cx="-34" cy="-8" r="7" fill="#222"/></g>`).join("")}`);
function sampleTune() { // きらきら星の出だし
  const r = 11025, f = new Float32Array(r * 4.6);
  [262, 262, 392, 392, 440, 440, 392].forEach((hz, n) => {
    const at = n * .55 * r, len = (n === 6 ? 1.1 : .5) * r;
    for (let i = 0; i < len; i++) f[Math.floor(at) + i] += .45 * Math.exp(-3 * i / len) * (Math.sin(2 * Math.PI * hz * i / r) + .3 * Math.sin(4 * Math.PI * hz * i / r));
  });
  return toWav(f, r);
}
const SAMPLE = () => [
  { type: "choice", text: "日本で一番高い山は？", options: ["北岳", "富士山", "槍ヶ岳", "御嶽山"], correct: [1], points: 10, seconds: 30, note: "標高3,776mです。" },
  { type: "ox", text: "タコの心臓は3つある。", answer: "o", points: 10, seconds: 20, note: "全身用が1つ、えら用が2つです。" },
  { type: "multi", text: "海に面していない県をすべて選んでください。", options: ["長野県", "滋賀県", "岡山県", "山梨県"], correct: [0, 1, 3], points: 20, seconds: 40, note: "" },
  { type: "order", text: "時代の古い順に並べてください。", options: ["奈良時代", "鎌倉時代", "江戸時代", "明治時代"], points: 20, seconds: 45, note: "" },
  { type: "match", text: "国と首都を正しく組み合わせてください。", options: ["フランス", "イタリア", "カナダ", "タイ"], pairs: ["パリ", "ローマ", "オタワ", "バンコク"], points: 20, seconds: 45, note: "" },
  { type: "near", text: "東京タワーの高さは何メートル？", answer: "333", unit: "m", points: 20, seconds: 40, note: "一番近いチームが正解です。" },
  { type: "text", text: "「春はあけぼの」で始まる随筆の作者は？", answer: "清少納言/せいしょうなごん", points: 10, seconds: 40, note: "作品は『枕草子』です。" },
  { type: "blur", by: "text", fx: "mosaic", text: "これは何でしょう？", img: sampleMelon(), answer: "スイカ/西瓜", points: 50, seconds: 40, note: "" },
  { type: "hint", by: "text", text: "この都道府県はどこ？", hints: ["県庁所在地の名前は、県名と同じです。", "2つの半島が北に向かって伸びています。", "夏の「ねぶた祭」が有名です。", "りんごの生産量が日本一です。"], answer: "青森県/青森/あおもり/あおもりけん", points: 40, seconds: 40, note: "" },
  { type: "audio", by: "buzz", text: "この曲の題名は？", audio: sampleTune(), answer: "きらきら星", points: 20, seconds: 0, note: "" },
  { type: "spot", text: "1匹だけ反対を向いている魚は？", img: sampleFish(), ar: 2 / 3, area: { x: .58, y: .6175, r: .08 }, points: 20, seconds: 30, note: "" },
  { type: "draw", text: "何も見ないで、日本地図を書いてください。", answer: "", points: 20, seconds: 60, note: "一番うまいチームに○を付けてください。" },
  { type: "major", text: "おにぎりの具といえば？", options: ["梅", "鮭", "ツナマヨ", "昆布"], points: 10, seconds: 20, note: "" },
  { type: "buzz", text: "早押し！ 日本の都道府県は、全部でいくつ？", answer: "47", points: 10, seconds: 0, note: "" },
  { type: "ox", bet: true, text: "最終問題！ 富士山は、今も活火山に分類されている。", answer: "o", points: 10, seconds: 40, note: "気象庁は富士山を活火山としています。" },
];
