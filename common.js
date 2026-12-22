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
  number: "数字（ぴったり）",
  near: "数字（一番近いチームが正解）",
  text: "文字入力",
  buzz: "早押し（口頭で回答）",
};
const hasOptions = t => t === "choice" || t === "multi" || t === "order";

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
    r.onsuccess = () => ok((r.result || structuredClone(SAMPLE)).map(q => (q.id ||= randomId(8), q)));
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
        for (const k of ["img", "ansImg"]) if (x[k]) { const v = await dec(x[k]); if (/^data:image\/[a-z+]+;base64,[A-Za-z0-9+/=]+$/.test(v)) q[k] = v; }
        if (TYPES[q.type]) out.push(q);
      } catch { }
    }
    return out.sort((a, b) => a.o - b.o || (a.id < b.id ? -1 : 1));
  };
  const path = `quizzes/${id}`;
  return { path, enc, dec, decode, pull: async () => decode(await withTimeout(db.get(`${path}/items`), 8000)) };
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
// perm: 並べ替え問題で、画面上のi番目に出ている選択肢の元の番号
function judge(q, answers, perm) {
  const out = {}, ids = Object.keys(answers || {});
  const right = [...(q.correct || [])].sort((a, b) => a - b);
  const dist = id => Math.abs(toNum(answers[id].v) - toNum(q.answer));
  const best = q.type === "near" ? Math.min(...ids.map(dist).filter(x => !isNaN(x))) : 0;
  for (const id of ids) {
    const v = answers[id].v;
    out[id] =
      q.type === "choice" ? right.includes(v) :
      q.type === "ox" ? v === q.answer :
      q.type === "multi" ? same([...v].sort((a, b) => a - b), right) :
      q.type === "order" ? same(v.map(i => perm[i]), q.options.map((_, i) => i)) :
      q.type === "number" ? toNum(v) === toNum(q.answer) :
      q.type === "near" ? dist(id) === best :
      q.type === "text" ? String(q.answer).split(/[\/／\n]/).some(a => norm(a) && norm(a) === norm(v)) :
      false;
  }
  return out;
}

const MARK = "ABCDEFGH";
// options は画面に出ている順
function showAnswer(type, v, options, unit) {
  if (v === undefined || v === null) return "";
  if (type === "choice") return `${MARK[v]} ${options[v]}`;
  if (type === "ox") return v === "o" ? "○" : "×";
  if (type === "multi") return [...v].sort((a, b) => a - b).map(i => MARK[i]).join("・");
  if (type === "order") return v.map(i => MARK[i]).join(" → ");
  if (type === "number" || type === "near") return `${v}${unit || ""}`;
  if (type === "buzz") return "";
  return String(v);
}
function correctText(q) {
  if (q.type === "ox") return q.answer === "o" ? "○" : "×";
  if (q.type === "choice" || q.type === "multi") return (q.correct || []).map(i => q.options[i]).join("・");
  if (q.type === "order") return q.options.join(" → ");
  if (q.type === "number" || q.type === "near") return `${q.answer}${q.unit || ""}`;
  return String(q.answer || "").split(/[\/／\n]/)[0];
}

// ---- 見本の問題 ----
const SAMPLE = [
  { type: "choice", text: "日本で一番高い山は？", options: ["北岳", "富士山", "槍ヶ岳", "御嶽山"], correct: [1], points: 10, seconds: 30, note: "標高3,776mです。" },
  { type: "ox", text: "タコの心臓は3つある。", answer: "o", points: 10, seconds: 20, note: "全身用が1つ、えら用が2つです。" },
  { type: "multi", text: "海に面していない県をすべて選んでください。", options: ["長野県", "滋賀県", "岡山県", "山梨県"], correct: [0, 1, 3], points: 20, seconds: 40, note: "" },
  { type: "order", text: "時代の古い順に並べてください。", options: ["奈良時代", "鎌倉時代", "江戸時代", "明治時代"], points: 20, seconds: 45, note: "" },
  { type: "near", text: "東京タワーの高さは何メートル？", answer: "333", unit: "m", points: 20, seconds: 40, note: "一番近いチームが正解です。" },
  { type: "text", text: "「春はあけぼの」で始まる随筆の作者は？", answer: "清少納言/せいしょうなごん", points: 10, seconds: 40, note: "作品は『枕草子』です。" },
  { type: "buzz", text: "早押し！ 日本の都道府県は、全部でいくつ？", answer: "47", points: 10, seconds: 0, note: "" },
];
