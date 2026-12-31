// テレビ画面の演出と効果音。host.html から使う
const MARU = (() => { // 花丸：うずまき＋花びら
  let a = "", b = "";
  for (let i = 0; i <= 90; i++) { const t = i / 90 * Math.PI * 5, r = 3 + 23 * i / 90; a += `${i ? "L" : "M"}${(50 + r * Math.cos(t)).toFixed(1)} ${(50 + r * Math.sin(t)).toFixed(1)}`; }
  for (let i = 0; i <= 160; i++) { const t = i / 160 * Math.PI * 2.04 - 1.5, r = 34 + 9 * Math.abs(Math.sin(t * 4)); b += `${i ? "L" : "M"}${(50 + r * Math.cos(t)).toFixed(1)} ${(50 + r * Math.sin(t)).toFixed(1)}`; }
  return `<svg class="maru" viewBox="0 0 100 100" aria-hidden="true"><path pathLength="1" d="${a}"/><path pathLength="1" d="${b}"/></svg>`;
})();

// ---- 効果音（全部プログラムで作る） ----
let ac, bus, noiseBuf, sound = true;
function audioOn() { // ブラウザーの決まりで、最初の操作のあとでないと音を出せない
  try {
    if (!ac) {
      ac = new AudioContext(); noiseBuf = ac.createBuffer(1, ac.sampleRate * 2, ac.sampleRate);
      const d = noiseBuf.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
      hush();
    }
    ac.resume();
  } catch { }
}
addEventListener("pointerdown", audioOn, true); addEventListener("keydown", audioOn, true);
function hush() { // 鳴っている効果音を止める
  if (!ac) return;
  if (bus) { const b = bus; b.gain.cancelScheduledValues(ac.currentTime); b.gain.setTargetAtTime(0, ac.currentTime, .06); setTimeout(() => b.disconnect(), 500); }
  bus = ac.createGain(); bus.gain.value = sound ? .8 : 0; bus.connect(ac.destination);
}
function setSound(on) { sound = on; if (bus) bus.gain.value = on ? .8 : 0; }
function tone(f, at, len, o = {}) {
  if (!ac || !sound || fx.skipping) return;
  const t = ac.currentTime + at, g = ac.createGain(), v = o.v ?? .2, w = ac.createOscillator();
  w.type = o.type || "sine"; w.frequency.setValueAtTime(f, t); if (o.to) w.frequency.exponentialRampToValueAtTime(o.to, t + len);
  g.gain.setValueAtTime(.0001, t); g.gain.linearRampToValueAtTime(v, t + (o.att ?? .008));
  if (o.hold) g.gain.setValueAtTime(v, t + len * .7);
  g.gain.exponentialRampToValueAtTime(.0001, t + len);
  let out = w; if (o.lp) { const l = ac.createBiquadFilter(); l.type = "lowpass"; l.frequency.value = o.lp; w.connect(l); out = l; }
  out.connect(g).connect(bus); w.start(t); w.stop(t + len + .05);
}
function noise(at, len, f, v, type = "bandpass", q = 1) {
  if (!ac || !sound || fx.skipping) return;
  const t = ac.currentTime + at, s = ac.createBufferSource(), l = ac.createBiquadFilter(), g = ac.createGain();
  s.buffer = noiseBuf; s.loop = true; l.type = type; l.frequency.value = f; l.Q.value = q;
  g.gain.setValueAtTime(v, t); g.gain.exponentialRampToValueAtTime(.0001, t + len);
  s.connect(l).connect(g).connect(bus); s.start(t, Math.random()); s.stop(t + len + .02);
}
const bell = (f, at, len = 2.6, v = .2) => [[1, 1], [2, .35], [3, .16], [4.2, .07]].forEach(([m, a]) => tone(f * m, at, len / Math.sqrt(m), { v: v * a, att: .02 }));
const brass = (f, at, len, v = .09) => [1, 1.004, .5].forEach(m => tone(f * m, at, len, { v, type: "sawtooth", lp: 1900, att: .03, hold: 1 }));
const notes = (l, type) => l.forEach(([f, at, len]) => tone(f, at, len, { type, v: .18 }));
const SE = {
  open: () => notes([[523, 0, .15], [784, .14, .35]], "triangle"),
  close: () => notes([[330, 0, .4]], "square"),
  tick: (f = 880) => tone(f, 0, .08, { type: "triangle", v: .16 }),
  buzz: () => notes([[988, 0, .12], [1319, .1, .5]], "square"),
  ng: () => notes([[160, 0, .25], [160, .3, .5]], "sawtooth"),
  chime(half) { [330, 262, 294, 196, ...(half ? [] : [196, 294, 330, 262])].forEach((f, i) => bell(f * 2, i * .62 + (i > 3 ? .5 : 0))); },
  write(n, sp = 65) { for (let i = 0; i < Math.min(n, 40); i++) { noise(i * sp / 1000, .045, 2600 + Math.random() * 1800, .16, "bandpass", 2); if (i % 2) tone(170, i * sp / 1000, .04, { v: .05 }); } },
  roll(sec) { const n = Math.floor(sec * 26); for (let i = 0; i < n; i++) { const p = i / n, v = .06 + .3 * p * p; noise(i / 26, .07, 240, v, "lowpass"); noise(i / 26, .05, 1900, v * .28); } },
  hit() { tone(120, 0, .7, { to: 38, v: .6 }); noise(0, 1.7, 5200, .28, "highpass"); },
  pen() { noise(0, .6, 3200, .07); noise(.7, .8, 3400, .06); },
  maru(at = 0) { [784, 988, 1175, 1568].forEach((f, i) => bell(f, at + i * .09, .9, .13)); },
  none() { tone(330, .9, .3, { type: "triangle", v: .14 }); tone(247, 1.2, .7, { type: "triangle", v: .14 }); },
  thud() { tone(95, 0, .25, { to: 50, v: .5 }); noise(0, .1, 900, .2, "lowpass"); },
  lamp() { noise(0, .06, 1400, .5); tone(70, .02, 1.4, { to: 48, v: .5 }); },
  heart(v = .5) { tone(62, 0, .2, { to: 42, v }); tone(56, .22, .24, { to: 38, v: v * .7 }); },
  sting() { [131, 156, 196].forEach(f => brass(f, 0, 1.6, .1)); },
  win() { [523, 659, 784].forEach(f => brass(f, .02, 1.3, .06)); SE.hit(); },
  fanfare() { [[392, 0, .16], [392, .18, .16], [392, .36, .16], [523, .54, .5], [466, 1.06, .3], [523, 1.38, .3], [587, 1.7, .3], [659, 2.02, 1.8]].forEach(([f, a, l]) => { brass(f, a, l, .09); brass(f * 1.26, a, l, .05); brass(f / 2, a, l, .06); }); SE.hit(); noise(2.02, 2.4, 6000, .25, "highpass"); },
  clap(sec) { for (let i = 0; i < sec * 55; i++) noise(Math.random() * sec, .03, 900 + Math.random() * 1500, .05 + .09 * Math.random() * (1 - i / (sec * 80)), "bandpass", 1.4); },
};

// ---- 演出 ----
// intro・start・last・suspense は終わるまで待つ演出で、fx.skip() で飛ばせる。ほかは待たない
const fx = (() => {
  const cl = document.body.classList, lay = $("#fx");
  let pend = [], enterT = 0, raf = 0;
  const wait = ms => new Promise(r => { if (!f.on || f.skipping) return r(); const id = setTimeout(r, ms); pend.push(() => { clearTimeout(id); r(); }); });
  const chalk = (t, sp = 65) => `<span class="ck" style="--sp:${sp}ms">${letters(t)}</span>`;
  const letters = t => [...t].map((c, i) => `<i style="--i:${i}">${esc(c)}</i>`).join("");
  const layer = h => { lay.innerHTML = h; lay.hidden = !h; };
  const board = h => layer(`<div class="bd mid">${h}</div>`);
  const flash = () => { if (!f.on) return; const e = document.createElement("div"); e.className = "flash"; document.body.append(e); setTimeout(() => e.remove(), 800); };
  const enter = (k, ms) => { clearTimeout(enterT); cl.remove("enter-q", "enter-r"); if (!f.on) return; void document.body.offsetWidth; cl.add(k); enterT = setTimeout(() => cl.remove(k), ms); };
  const play = fn => async (...a) => { // 待つ演出の前後始末
    if (!f.on) return;
    f.playing = true; f.skipping = false; pend = []; f.change();
    try { await fn(...a); } finally { f.playing = false; f.skipping = false; cl.remove("skip", "tame", "dim"); f.change(); }
  };
  const f = {
    on: store.get("quiz-fx") !== false, playing: false, skipping: false, change() { }, letters, flash,
    toggle() { f.on = !f.on; store.set("quiz-fx", f.on); cl.toggle("calm", !f.on); if (!f.on) { f.skip(); f.clear(); } },
    skip() { if (!f.playing || f.skipping) return; f.skipping = true; cl.add("skip"); hush(); const p = pend; pend = []; p.forEach(x => x()); },
    clear() { layer(""); },
    // 開会：チャイムと号令
    start: play(async () => {
      board(""); SE.chime(1); await wait(2900);
      for (const [t, ms] of [["起立！", 1100], ["礼！", 1100], ["着席！", 1000]]) { board(`<div style="font-size:13rem;line-height:1">${chalk(t, 90)}</div>`); SE.write(t.length, 90); await wait(280); SE.thud(); await wait(ms); }
      board(`<div style="font-size:6rem">${chalk("それでは、1時間目")}</div>`); SE.write(9); await wait(1300);
    }),
    intro: play(async no => { const t = `第${no}問`; board(`<div class="ck" style="font-size:12rem;line-height:1;color:#ffdf7a">${chalk(t, 110)}</div>`); SE.write(t.length, 110); await wait(1250); }),
    // 最終問題：授業を終えて、舞台に変わる
    last: play(async line => {
      board(""); SE.chime(); await wait(3200);
      board(`<div style="font-size:5.6rem">${chalk("これで授業を終わります。", 90)}</div>`); SE.write(12, 90); await wait(3000);
      lay.insertAdjacentHTML("beforeend", `<div class="dark"></div>`); const d = lay.lastElementChild; await wait(60); d.classList.add("on"); await wait(1100); hush(); await wait(1500);
      layer(`<div class="th"><div class="floor"></div><div class="beam"></div><div class="beam"></div><div class="cur l"></div><div class="cur r"></div><div class="val"></div><div class="st"><div class="slam" style="font-size:4rem">…と思いましたか？</div></div></div>`); SE.lamp(); await wait(1900);
      $(".st", lay).innerHTML = ""; $(".th", lay).classList.add("open"); SE.roll(1.7); await wait(1750);
      $(".st", lay).innerHTML = `<div class="big slam" style="font-size:12rem">最終問題</div><div class="slam" style="--d:900ms;font-size:4.2rem;font-weight:900">${esc(line)}</div>`; if (!f.skipping) flash(); SE.hit(); SE.sting(); await wait(900); SE.hit(); await wait(1700);
    }),
    // 発表前の「ため」。dark なら最後に明かりを落とす
    suspense: play(async (sec, dark) => { cl.add("tame"); if (dark) cl.add("dim"); SE.roll(sec); await wait(sec * 1000); if (dark) { hush(); cl.remove("tame"); await wait(500); } }),
    question(text) { // 問題文を1文字ずつ書く。長いほど速く
      enter("enter-q", 1500); const el = $(".qt"), n = [...text].length, sp = Math.min(65, 1300 / n);
      if (!f.on || !el) return;
      el.innerHTML = letters(text); el.style.setProperty("--sp", sp + "ms"); el.classList.add("wr"); setTimeout(() => { if (el.isConnected) { el.textContent = text; el.classList.remove("wr"); } }, n * sp + 300);
    },
    reveal(any, show) {
      enter("enter-r", 3200);
      if (!f.on) return notes([[659, 0, .15], [784, .13, .15], [988, .26, .15], [1319, .39, .6]], "triangle");
      if (show) { flash(); SE.win(); if (any) SE.clap(2.5); } else { SE.hit(); SE.pen(); any ? SE.maru(1.5) : SE.none(); }
    },
    place(first) { flash(); if (first) { SE.fanfare(); SE.clap(5); f.confetti(); } else { SE.win(); SE.clap(2); } },
    pin(sel) { $(sel)?.classList.add("in"); SE.thud(); },
    seal() { SE.chime(1); setTimeout(() => { const c = $(".cert"); if (c) { SE.thud(); SE.clap(4); } }, 2200); },
    // 順位表：前の順位と点数から、今の順位へ動かす。old: {チームID: {s, r, i}}
    async rank(old) {
      if (!f.on) return;
      const rows = [...document.querySelectorAll(".paper .row")], now = rows.map(e => ({ e, o: old[e.dataset.id], r: $("i", e).textContent, s: parseInt($("button", e).textContent), y: e.offsetTop }));
      if (now.some(x => !x.o)) return;
      const put = k => now.forEach(x => $("button", x.e).textContent = `${Math.round(x.o.s + (x.s - x.o.s) * k)}点`), alive = () => rows[0]?.isConnected, w = ms => new Promise(r => setTimeout(r, ms));
      now.forEach(x => { x.e.style.transform = `translateY(${now[x.o.i].y - x.y}px)`; $("i", x.e).textContent = `${x.o.r}位`; }); put(0);
      await w(1100); for (let i = 1; i <= 10 && alive(); i++) { put(i / 10); SE.tick(700 + i * 70); await w(75); }
      await w(350); if (!alive()) return;
      now.forEach((x, i) => { x.e.style.transition = "transform 1.1s cubic-bezier(.5,0,.2,1)"; x.e.style.transform = ""; if (i < x.o.i) x.e.classList.add("up"); $("i", x.e).textContent = x.r; });
      noise(0, .9, 1500, .12); await w(1150); if (alive()) SE.maru();
    },
    confetti(sec = 7) {
      f.sweep(); if (!f.on || matchMedia("(prefers-reduced-motion:reduce)").matches) return;
      const c = document.createElement("canvas"); c.id = "cf"; c.width = 1280; c.height = 720; document.body.append(c);
      const g2 = c.getContext("2d"), col = ["#ffd778", "#fff4d6", "#ff5a4d", "#7fd0c0", "#ff9fb0"], t0 = performance.now(); let p0 = t0;
      const P = Array.from({ length: 190 }, (_, i) => ({ x: i % 2 ? -10 : 1290, y: 560 + Math.random() * 100, vx: (i % 2 ? 1 : -1) * (5 + Math.random() * 13), vy: -(11 + Math.random() * 13), a: Math.random() * 6, s: 8 + Math.random() * 10, c: col[i % 5] }));
      const draw = now => {
        const k = Math.min(3, Math.max(0, now - p0) / 16.7); p0 = now; g2.clearRect(0, 0, 1280, 720);
        for (const p of P) {
          p.vy = Math.min(3.2, p.vy + .3 * k); p.vx *= .985 ** k; p.x += (p.vx + Math.sin(p.a) * 1.2) * k; p.y += p.vy * k; p.a += .13 * k;
          if (p.y > 735 && now - t0 < sec * 1000) { p.y = -15; p.x = Math.random() * 1280; p.vx = 0; }
          g2.save(); g2.translate(p.x, p.y); g2.rotate(p.a * .6); g2.scale(1, Math.cos(p.a)); g2.fillStyle = p.c; g2.fillRect(-p.s / 2, -p.s / 3, p.s, p.s * .66); g2.restore();
        }
        if (now - t0 < sec * 1000 + 4000) raf = requestAnimationFrame(draw); else f.sweep();
      };
      raf = requestAnimationFrame(draw);
    },
    sweep() { cancelAnimationFrame(raf); $("#cf")?.remove(); },
    fonts(text) { try { document.fonts.load('600 20px "Klee One"', text); document.fonts.load('20px "Dela Gothic One"', "最終問題結果発表"); document.fonts.load('800 20px "Shippori Mincho"', text); } catch { } },
  };
  cl.toggle("calm", !f.on);
  // チョークのかすれ
  const c = document.createElement("canvas"); c.width = c.height = 220; const x = c.getContext("2d"), d = x.createImageData(220, 220);
  for (let i = 3; i < d.data.length; i += 4) d.data[i] = Math.random() < .16 ? 120 : 235 + Math.random() * 20;
  x.putImageData(d, 0, 0); document.documentElement.style.setProperty("--grain", `url(${c.toDataURL()})`);
  return f;
})();
