/* Candle Keys — Telegram Mini App horror-puzzle game. No external assets. */
(() => {
"use strict";
const TG = window.Telegram && window.Telegram.WebApp;
const INIT = TG && TG.initData ? TG.initData : "";
const ONLINE = !!INIT;
const QS = new URLSearchParams(location.search);
let MODE = "guest"; // server: API available; static: Telegram but no API (e.g. GitHub Pages); guest: browser
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const LANGS = Object.keys(window.I18N);

// ---------- levels (50 rooms, generated; difficulty shifts parameters) ----------
const FREE = 5, TOTAL = 50;
const CYCLE = ["find","code","slide","memory","pairs","lights","path"];
const DIFF = {
  easy:      {hearts: () => 5, freeHint: 1, timer: false, budget: false, boost: -0.08, scare: 0.6},
  normal:    {hearts: () => 3, freeHint: 0, timer: false, budget: true,  boost: 0,     scare: 1},
  nightmare: {hearts: i => (i < 25 ? 2 : 1), freeHint: 0, timer: true, budget: true, boost: 0.15, scare: 2.2},
};
function levelCfg(i, diff){
  const nm = diff === "nightmare";
  const t = Math.max(0, Math.min(1, i / (TOTAL - 1) + (DIFF[diff] || DIFF.normal).boost));
  const type = i < 5 ? CYCLE[i] : CYCLE[(i - 5) % CYCLE.length];
  let c;
  switch (type) {
    case "find": c = {n: 3 + Math.round(t * 7), r: Math.round(95 - t * 45), bat: 45 + Math.round(t * 10), flicker: t > .25}; break;
    case "code": c = {d: Math.min(6, 3 + Math.floor(t * 3) + (nm ? 1 : 0)), mode: t < .08 ? "direct" : (t < .3 ? "sum" : "mixed")}; break;
    case "slide": { const size = t < .35 ? 3 : (t < .85 ? 4 : 5); const sh = size === 3 ? 18 + t * 120 : (size === 4 ? 30 + (t - .35) * 100 : 40 + (t - .85) * 200); c = {size, sh: Math.round(sh * (nm ? 1.5 : 1))}; break; }
    case "memory": c = {len: 4 + Math.round(t * 7), pads: 4 + Math.min(2, Math.floor(t * 4))}; break;
    case "pairs": { const pairs = Math.min(14, 6 + Math.round(t * 7) + (nm ? 2 : 0)); c = {pairs, moves: Math.round(pairs * (2.7 - t * .6))}; break; }
    case "lights": c = {size: t < .4 ? 3 : (t < .8 ? 4 : 5), k: 3 + Math.round(t * 7)}; break;
    case "path": c = {cols: t < .35 ? 4 : 5, rows: t < .35 ? 5 : (t < .75 ? 6 : 7), show: Math.round(2600 - t * 1300)}; break;
  }
  c.type = type; c.t = t; c.timer = Math.round(75 + t * 90 + (type === "memory" ? c.len * 4 : 0) + (type === "slide" ? c.size * 15 : 0));
  return c;
}
const LEVELS = Array.from({length: TOTAL}, (_, i) => levelCfg(i, "normal"));
const ROOM_ICONS = ["🚪","🕰️","🖼️","🕯️","🃏","📚","🔒","🧩","🎼","🪞","🌙","🗝️","🎭","🔔","🦉","🕸️","📜","🪆","🎹","⚱️","🛏️","🪦","🧸","🔮","🪓","🎻","🧯","🪜","🕳️","🌫️"];
const roomIcon = i => (i === TOTAL - 1 ? "🌅" : ROOM_ICONS[i % ROOM_ICONS.length]);

// ---------- state ----------
const S = {
  lang: "en", hints: 3, lives: 3, unlock: false, max: 0, sound: false, scares: true,
  uid: null, bot: null, used: {hints:0, lives:0}, granted: {hints:3, lives:3}, prices: {hints5:15, hints20:45, lives5:15, unlock:99, bundle:149},
  level: 0, hearts: 3, maxHearts: 3, cleanup: null, hintFn: null,
  diff: "normal", diffChosen: false, soundAsked: false, owner: false, freeHints: 0, timeLeft: 0,
};

// ---------- i18n ----------
function tr(k){ const L = I18N[S.lang] || I18N.en; return (L[k] !== undefined ? L[k] : I18N.en[k]) || k; }
function applyLang(){
  document.documentElement.lang = S.lang;
  document.documentElement.dir = S.lang === "ar" ? "rtl" : "ltr";
  $$("[data-i]").forEach(el => el.textContent = tr(el.dataset.i));
  document.title = tr("title");
}
function pickLang(code){
  if (!code) return "en";
  let c = String(code).toLowerCase().split(/[-_]/)[0];
  if (c === "be") c = "ru";
  return LANGS.includes(c) ? c : "en";
}

// ---------- storage (CloudStorage + localStorage) ----------
const KEY = "ck_v1";
function saveLocal(){
  const d = JSON.stringify({max:S.max, lang:S.lang, sound:S.sound, scares:S.scares, used:S.used, granted:S.granted, bot:S.bot, unlock: MODE !== "server" && S.unlock && !S.owner, diff:S.diff, diffChosen:S.diffChosen, soundAsked:S.soundAsked});
  try { localStorage.setItem(KEY, d); } catch(e){}
  try { if (TG && TG.CloudStorage && TG.isVersionAtLeast && TG.isVersionAtLeast("6.9")) TG.CloudStorage.setItem(KEY, d, () => {}); } catch(e){}
}
function loadLocal(){
  return new Promise(res => {
    let local = null;
    try { local = JSON.parse(localStorage.getItem(KEY) || "null"); } catch(e){}
    if (TG && TG.CloudStorage && TG.isVersionAtLeast && TG.isVersionAtLeast("6.9")) {
      let done = false;
      const t = setTimeout(() => { if(!done){done=true; res(local);} }, 1500);
      try {
        TG.CloudStorage.getItem(KEY, (err, v) => {
          if (done) return; done = true; clearTimeout(t);
          let cloud = null; try { cloud = v ? JSON.parse(v) : null; } catch(e){}
          if (cloud && local && (local.max||0) > (cloud.max||0)) cloud.max = local.max;
          res(cloud || local);
        });
      } catch(e){ done = true; clearTimeout(t); res(local); }
    } else res(local);
  });
}

// ---------- API ----------
async function api(path, body = {}){
  const r = await fetch(path, {method:"POST", headers:{"Content-Type":"application/json"},
    body: JSON.stringify(Object.assign({initData: INIT}, body))});
  let j = {}; try { j = await r.json(); } catch(e){}
  if (!r.ok) { const e = new Error(j.error || r.status); e.status = r.status; e.data = j; throw e; }
  return j;
}
function applyServer(j){
  S.hints = j.hints; S.lives = j.lives; S.unlock = !!j.unlock_all; S.uid = j.user_id;
  if (j.bot_username) S.bot = j.bot_username;
  if (j.prices) S.prices = j.prices;
  if (j.max_level > S.max) S.max = j.max_level;
  S.owner = !!j.owner;
  if (j.difficulty && DIFF[j.difficulty] && (j.difficulty !== "normal" || !S.diffChosen)) { S.diff = j.difficulty; if (j.difficulty !== "normal") S.diffChosen = true; }
  refreshInv();
}
function localBalance(){ if (S.owner) { S.hints = S.lives = 999; refreshInv(); return; } S.hints = Math.max(0, S.granted.hints - S.used.hints); S.lives = Math.max(0, S.granted.lives - S.used.lives); refreshInv(); }
function b64u(str){ str = str.replace(/-/g, "+").replace(/_/g, "/"); while (str.length % 4) str += "="; const b = atob(str); return Uint8Array.from(b, c => c.charCodeAt(0)); }
async function verifyOwner(o, uid){
  try {
    if (!o || !uid || !window.CK_OWNER_JWK || !(window.crypto && crypto.subtle)) return false;
    const [exp, sig] = o.split(".");
    if (!(Number(exp) * 1000 > Date.now())) return false;
    const key = await crypto.subtle.importKey("jwk", window.CK_OWNER_JWK, {name: "ECDSA", namedCurve: "P-256"}, false, ["verify"]);
    return await crypto.subtle.verify({name: "ECDSA", hash: "SHA-256"}, key, b64u(sig), new TextEncoder().encode(`ck-owner:${uid}:${exp}`));
  } catch(e){ return false; }
}
async function detectMode(){
  if (!ONLINE) return "guest";
  try { const r = await fetch("/api/health", {cache: "no-store"}); const j = await r.json(); if (j && j.ok) return "server"; } catch(e){}
  return "static";
}
async function syncMe(){
  if (MODE !== "server") return null;
  try { const j = await api("/api/me"); applyServer(j); if (j.referred) toast(tr("ref_ok")); return j; }
  catch(e){ return null; }
}
async function consume(kind){ // kind: hints|lives
  if (S.owner) return true; // owner plays free (server-verified or signed flag)
  if (S[kind] <= 0) return false;
  if (MODE === "server") {
    try { const j = await api("/api/use", {kind}); S[kind] = j[kind]; }
    catch(e){ if (e.status === 409) { S[kind] = 0; refreshInv(); return false; } return false; }
  } else { S.used[kind]++; localBalance(); }
  saveLocal(); refreshInv(); return true;
}
function reportProgress(){ if (MODE === "server") api("/api/progress", {max_level: S.max}).catch(()=>{}); }

// ---------- feedback ----------
function haptic(kind, v){
  try {
    if (!TG || !TG.HapticFeedback) return;
    if (kind === "n") TG.HapticFeedback.notificationOccurred(v);
    else if (kind === "s") TG.HapticFeedback.selectionChanged();
    else TG.HapticFeedback.impactOccurred(v || "light");
  } catch(e){}
}
let toastT;
function toast(msg){ const t = $("#toast"); t.textContent = msg; t.classList.add("show"); clearTimeout(toastT); toastT = setTimeout(() => t.classList.remove("show"), 2200); }
function pulse(el, cls, ms){ el.classList.remove(cls); void el.offsetWidth; el.classList.add(cls); setTimeout(() => el.classList.remove(cls), ms); }

// ---------- procedural audio (muted by default) ----------
const A = { ctx:null, drone:null };
function audio(){ if (!S.sound) return null; if (!A.ctx) { try { A.ctx = new (window.AudioContext||window.webkitAudioContext)(); } catch(e){ return null; } } if (A.ctx.state === "suspended") A.ctx.resume(); return A.ctx; }
function tone(freq, dur, type = "sine", vol = .08, slide = 0){
  const c = audio(); if (!c) return;
  const o = c.createOscillator(), g = c.createGain(); o.type = type; o.frequency.value = freq;
  if (slide) o.frequency.exponentialRampToValueAtTime(Math.max(30, freq + slide), c.currentTime + dur);
  g.gain.setValueAtTime(vol, c.currentTime); g.gain.exponentialRampToValueAtTime(.0001, c.currentTime + dur);
  o.connect(g).connect(c.destination); o.start(); o.stop(c.currentTime + dur);
}
const SFX = {
  tap: () => tone(660, .06, "triangle", .04),
  good: () => { tone(523, .15, "sine", .06); setTimeout(() => tone(784, .2, "sine", .06), 90); },
  bad: () => tone(140, .35, "sawtooth", .07, -60),
  win: () => [523,659,784,1046].forEach((f,i) => setTimeout(() => tone(f, .35, "sine", .06), i*120)),
  scare: () => { tone(90, .9, "sawtooth", .12, -40); tone(1400, .25, "square", .03, -900); },
  pad: (i) => tone([262,294,330,392,440,523][i % 6], .35, "sine", .07),
};
let NOISE = null;
function noiseBuf(c){ if (NOISE) return NOISE; const b = c.createBuffer(1, c.sampleRate * 2, c.sampleRate); const d = b.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1; return NOISE = b; }
function noise(dur, type, freq, q, vol, attack = .01, delay = 0){
  const c = audio(); if (!c) return;
  const t0 = c.currentTime + delay, src = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain();
  src.buffer = noiseBuf(c); f.type = type; f.frequency.value = freq; f.Q.value = q;
  g.gain.setValueAtTime(.0001, t0); g.gain.linearRampToValueAtTime(vol, t0 + attack); g.gain.exponentialRampToValueAtTime(.0001, t0 + dur);
  src.connect(f).connect(g).connect(c.destination); src.start(t0, Math.random()); src.stop(t0 + dur + .05);
}
SFX.step = () => { noise(.14, "lowpass", 260, 1, .35, .005); noise(.14, "lowpass", 230, 1, .3, .005, .48); };
SFX.breath = () => { noise(1.3, "bandpass", 850, .8, .05, .6); noise(1.6, "bandpass", 600, .7, .04, .3, 1.5); };
SFX.creak = () => { const c = audio(); if (!c) return; const o = c.createOscillator(), f = c.createBiquadFilter(), g = c.createGain(), l = c.createOscillator(), lg = c.createGain();
  o.type = "sawtooth"; o.frequency.value = 170 + Math.random() * 60; l.frequency.value = 9 + Math.random() * 6; lg.gain.value = 25; l.connect(lg).connect(o.frequency);
  f.type = "bandpass"; f.frequency.value = 1100; f.Q.value = 4; g.gain.setValueAtTime(.0001, c.currentTime); g.gain.linearRampToValueAtTime(.035, c.currentTime + .15); g.gain.exponentialRampToValueAtTime(.0001, c.currentTime + .8);
  o.frequency.linearRampToValueAtTime(120, c.currentTime + .8); o.connect(f).connect(g).connect(c.destination); o.start(); l.start(); o.stop(c.currentTime + .85); l.stop(c.currentTime + .85); };
SFX.knock = () => { [0, .22, .44].forEach(d => { tone(85, .12, "sine", .16); noise(.08, "lowpass", 400, 1, .2, .003, d); }); };
SFX.whisper = () => { noise(.9, "highpass", 2800, .5, .025, .3); noise(.7, "bandpass", 4200, 2, .018, .2, .5); };
let ambT = null;
function scheduleAmbient(){
  clearTimeout(ambT);
  ambT = setTimeout(() => {
    if ($("#s-game").classList.contains("active") && S.sound && !document.hidden) {
      const r = Math.random();
      if (r < .3) SFX.step(); else if (r < .5) SFX.creak(); else if (r < .7) SFX.breath(); else if (r < .85) { SFX.knock(); haptic("i", "soft"); } else SFX.whisper();
    }
    scheduleAmbient();
  }, 3500 + Math.random() * 6000);
}
function droneOn(){
  const c = audio(); if (!c || A.drone) return;
  const g = c.createGain(); g.gain.value = .025; g.connect(c.destination);
  const o1 = c.createOscillator(), o2 = c.createOscillator(); o1.frequency.value = 55; o2.frequency.value = 55.7; o1.type = o2.type = "sine";
  const lfo = c.createOscillator(), lg = c.createGain(); lfo.frequency.value = .12; lg.gain.value = .015; lfo.connect(lg).connect(g.gain);
  o1.connect(g); o2.connect(g); o1.start(); o2.start(); lfo.start();
  A.drone = {stop(){ try{o1.stop();o2.stop();lfo.stop();g.disconnect();}catch(e){} }};
}
function droneOff(){ if (A.drone) { A.drone.stop(); A.drone = null; } }

// ---------- scares (PG-13: shadows, flicker, eyes) ----------
let scareT = null;
function scheduleScares(level){
  clearTimeout(scareT);
  if (!S.scares) return;
  const base = Math.max(5000, (26000 - Math.min(level, 40) * 400) / (DIFF[S.diff] || DIFF.normal).scare);
  scareT = setTimeout(() => { doScare(level); scheduleScares(level); }, base + Math.random() * base);
}
function doScare(level){
  if (!$("#s-game").classList.contains("active")) return;
  const r = Math.random();
  if (r < .4) { pulse(document.body, "flicker", 650); SFX.creak(); haptic("i", "soft"); }
  else if (r < .7) { pulse($("#shadow"), "go", 1700); SFX.scare(); haptic("i", "medium"); }
  else {
    const e = $("#eyes"); e.style.left = (10 + Math.random() * 70) + "%"; e.style.top = (12 + Math.random() * 60) + "%";
    pulse(e, "go", 1900);
    if ((level >= 6 || S.diff === "nightmare") && Math.random() < .5) { setTimeout(() => { pulse($("#flash"), "go", 520); pulse(document.body, "shake", 420); SFX.scare(); haptic("i", "heavy"); }, 900); }
  }
}

// ---------- RNG ----------
function rng(seed){ let s = seed >>> 0 || 1; return () => { s ^= s << 13; s ^= s >>> 17; s ^= s << 5; return ((s >>> 0) % 1e6) / 1e6; }; }
function shuffle(a, R = Math.random){ for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(R() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; }

// ---------- navigation ----------
const stack = [];
function show(id, push = true){
  const cur = $(".screen.active");
  if (cur && cur.id !== "s-" + id && push) stack.push(cur.id.slice(2));
  $$(".screen").forEach(s => s.classList.toggle("active", s.id === "s-" + id));
  if (TG && TG.BackButton) { id === "menu" ? TG.BackButton.hide() : TG.BackButton.show(); }
  if (id === "menu") { stack.length = 0; refreshInv(); }
  if (id !== "game") { stopLevel(); droneOff(); }
}
function back(){
  if (!$("#modal").classList.contains("hidden")) { closeModal(); return; }
  const prev = stack.pop() || "menu";
  show(prev === "game" ? "menu" : prev, false);
  if (prev === "levels") renderLevels();
}

function refreshInv(){
  const H = S.owner ? "∞" : S.hints + (S.freeHints > 0 ? "+" + S.freeHints : ""), Lv = S.owner ? "∞" : S.lives;
  $("#m-hints").textContent = S.owner ? "∞" : S.hints; $("#m-lives").textContent = Lv;
  $$(".v-hints").forEach(e => e.textContent = S.owner ? "∞" : S.hints); $$(".v-lives").forEach(e => e.textContent = Lv);
  const gh = $("#g-hints"); if (gh) gh.textContent = H;
  const mn = $("#m-note"); if (mn) mn.textContent = S.owner ? "👑 " + tr("owner") : (MODE === "guest" ? tr("offline") : "");
  $("#b-play").textContent = S.max > 0 ? tr("cont") : tr("play");
}

// ---------- modal ----------
function modal(title, text, buttons){
  $("#md-title").textContent = title; $("#md-text").textContent = text || "";
  const b = $("#md-btns"); b.innerHTML = "";
  buttons.forEach(([label, fn, cls]) => { const el = document.createElement("button"); el.className = "btn " + (cls || ""); el.textContent = label; el.onclick = () => { closeModal(); fn && fn(); }; b.appendChild(el); });
  $("#modal").classList.remove("hidden");
}
function closeModal(){ $("#modal").classList.add("hidden"); }

// ---------- levels screen ----------
function isPaywalled(i){ return i >= FREE && !S.unlock && !S.owner; }
function renderLevels(){
  const g = $("#lv-grid"); g.innerHTML = "";
  for (let i = 0; i < TOTAL; i++) {
    const el = document.createElement("button"); el.className = "lv";
    const done = i < S.max, open = S.owner || i <= S.max;
    if (done) el.classList.add("done");
    if (!open) el.classList.add("locked");
    el.innerHTML = `<small>${isPaywalled(i) ? "🔒" : (open ? roomIcon(i) : "🕸️")}</small>${i + 1}` + (i < FREE ? `<span class="tagfree">${tr("free")}</span>` : "");
    el.onclick = () => { if (!open) { haptic("n", "error"); return; } startLevel(i); };
    g.appendChild(el);
  }
}

// ---------- game flow ----------
function stopLevel(){ clearTimeout(scareT); clearInterval(S.roomTimer); S.roomTimer = null; clearTimeout(ambT); $("#g-timer").textContent = ""; if (S.cleanup) { try { S.cleanup(); } catch(e){} } S.cleanup = null; S.hintFn = null; }
function hearts(){ $("#g-hearts").textContent = "❤️".repeat(Math.max(0, S.hearts)) + "🖤".repeat(Math.max(0, S.maxHearts - S.hearts)); }
function budgetOn(){ return (DIFF[S.diff] || DIFF.normal).budget; }
function setMeter(html){ $("#g-meter").innerHTML = html; }
function loseHeart(all){
  if (all) S.hearts = 0; else S.hearts--; hearts(); SFX.bad(); haptic("n", "error"); pulse(document.body, "shake", 420);
  if (S.hearts <= 0) {
    const L = S.level; const pause = S.pause; pause && pause(true);
    const btns = [[tr("retry"), () => startLevel(L), "primary"]];
    if (S.lives > 0) btns.push([`${tr("use_life")} (❤️ ${S.lives})`, async () => { if (await consume("lives")) { S.hearts = 1; hearts(); if (all) S.timeLeft = Math.ceil(levelCfg(L, S.diff).timer / 2); pause && pause(false); } else startLevel(L); }]);
    else btns.push([`⭐ ${tr("shop")}`, () => openShop()]);
    btns.push([tr("menu"), () => show("menu")]);
    if (S.owner) btns.splice(1, 1, [`${tr("use_life")} (∞)`, () => { S.hearts = S.maxHearts; hearts(); if (all) S.timeLeft = levelCfg(L, S.diff).timer; pause && pause(false); }]);
    modal(all ? "⏳ " + tr("time_up") : tr("lose_title"), tr("lose_text"), btns);
    return false;
  }
  return true;
}
function winLevel(){
  const i = S.level; stopLevel(); SFX.win(); haptic("n", "success");
  if (i + 1 > S.max) { S.max = Math.min(TOTAL, i + 1); saveLocal(); reportProgress(); }
  const noteN = (i + 1) % 5 === 0 ? (i + 1) / 5 : 0;
  if (i === TOTAL - 1) { modal("🌅 " + tr("end_title"), tr("n10") + "\n\n" + tr("end_text"), [[tr("menu"), () => show("menu"), "primary"], [`👥 ${tr("invite")}`, invite]]); return; }
  const text = noteN ? `📜 ${tr("note_found")} (${noteN}/10)\n\n${tr("n" + noteN)}` : tr("win_text");
  modal("🗝️ " + tr("win_title"), text, [[tr("next"), () => startLevel(i + 1), "primary"], [tr("menu"), () => show("menu")]]);
}
function paywall(){
  modal("🔒 " + tr("paylock_title"), tr("paylock_text"), [
    [`🗝️ ${tr("item_unlock")} — ${S.prices.unlock} ⭐`, () => buy("unlock"), "primary"],
    [`👥 ${tr("invite")}`, invite],
    [tr("menu"), () => show("menu")],
  ]);
}
function startLevel(i){
  if (i >= TOTAL) i = TOTAL - 1;
  if (isPaywalled(i)) { paywall(); return; }
  stopLevel(); closeModal();
  const D = DIFF[S.diff] || DIFF.normal;
  S.level = i; S.maxHearts = D.hearts(i); S.hearts = S.maxHearts; S.pause = null; S.freeHints = D.freeHint;
  if (!$("#s-game").classList.contains("active")) show("game");
  const L = levelCfg(i, S.diff); LEVELS[i] = L;
  pulse($("#fade"), "go", 700);
  $("#g-room").textContent = `${roomIcon(i)} ${tr("room")} ${i + 1}/${TOTAL}`;
  $("#g-type").textContent = tr("p_" + L.type);
  hearts(); setMeter(""); refreshInv();
  const stage = $("#stage"); stage.innerHTML = "";
  const seed = (i + 1) * 7919 + Math.floor(Math.random() * 1e5);
  ({find:Find, code:Code, slide:Slide, memory:Memory, pairs:Pairs, lights:Lights, path:Path})[L.type](stage, L, rng(seed), i);
  droneOn(); scheduleScares(i); scheduleAmbient();
  if (D.timer) {
    S.timeLeft = L.timer; $("#g-timer").textContent = `⏳ ${S.timeLeft}`;
    S.roomTimer = setInterval(() => {
      if (!$("#modal").classList.contains("hidden")) return;
      S.timeLeft--; $("#g-timer").textContent = `⏳ ${Math.max(0, S.timeLeft)}`;
      if (S.timeLeft === 10) haptic("n", "warning");
      if (S.timeLeft <= 0) { S.timeLeft = 0; loseHeart(true); }
    }, 1000);
  }
  const first = (S.max === 0 && i === 0) ? tr("intro") + "\n\n" : "";
  modal(tr("p_" + L.type), first + tr("i_" + L.type), [[tr("play"), () => S.pause && S.pause(false), "primary"]]);
  S.pause && S.pause(true);
}
async function useHint(){
  if (!S.hintFn) return;
  if (S.freeHints > 0) { S.freeHints--; refreshInv(); toast("💡 " + tr("free_hint")); haptic("i", "light"); S.hintFn(); return; }
  if (S.hints <= 0) { toast(tr("no_hints")); openShop(); return; }
  if (await consume("hints")) { haptic("i", "light"); S.hintFn(); }
}

// ===== Puzzle 1: find in the dark (canvas flashlight) =====
const FIND_ITEMS = ["🗝️","👁️","🕷️","🦉","🔮","🧸","📜","🦴","🕯️","🪆","🔔","💍"];
function Find(stage, L, R, lvl){
  const cv = document.createElement("canvas"); cv.className = "find"; stage.appendChild(cv);
  const ctx = cv.getContext("2d"); const dpr = Math.min(2, window.devicePixelRatio || 1);
  let W = 0, H = 0, scene = null, fg = null, furnR = [], items = [], light = {x:0, y:0}, bat = L.bat, battMax = L.bat, paused = true, raf = 0, reveal = null, flick = 1;
  function build(){
    const rect = stage.getBoundingClientRect(); W = Math.floor(rect.width); H = Math.floor(rect.height);
    cv.width = W * dpr; cv.height = H * dpr; cv.style.width = W + "px"; cv.style.height = H + "px";
    scene = document.createElement("canvas"); scene.width = cv.width; scene.height = cv.height;
    fg = document.createElement("canvas"); fg.width = cv.width; fg.height = cv.height;
    const bgc = scene.getContext("2d"); bgc.scale(dpr, dpr); const fgc = fg.getContext("2d"); fgc.scale(dpr, dpr);
    let g = bgc; furnR = [];
    const wall = g.createLinearGradient(0, 0, 0, H); wall.addColorStop(0, "#3a2e3a"); wall.addColorStop(.62, "#2a2028"); wall.addColorStop(.62, "#3b2a1e"); wall.addColorStop(1, "#22170f");
    g.fillStyle = wall; g.fillRect(0, 0, W, H);
    g.globalAlpha = .18; for (let x = 0; x < W; x += 22) { g.fillStyle = (x / 22) % 2 ? "#5a4658" : "#2a1f2a"; g.fillRect(x, 0, 11, H * .62); } g.globalAlpha = 1;
    g.strokeStyle = "rgba(0,0,0,.35)"; for (let y = H * .62; y < H; y += 18) { g.beginPath(); g.moveTo(0, y); g.lineTo(W, y); g.stroke(); }
    g = fgc; const furn = 3 + Math.floor(R() * 3);
    for (let k = 0; k < furn; k++) {
      const fw = 50 + R() * 90, fh = 40 + R() * 120, fx = R() * (W - fw), fy = H * .62 - fh + 10;
      g.fillStyle = ["#4a3324","#3a2a22","#2f2530","#55402c"][k % 4]; g.fillRect(fx, fy, fw, fh); furnR.push([fx, fy, fw, fh]);
      g.fillStyle = "rgba(0,0,0,.35)"; for (let s = fy + 14; s < fy + fh - 6; s += 22) g.fillRect(fx + 4, s, fw - 8, 3);
    }
    for (let k = 0; k < 2; k++) { const px = R() * (W - 70), py = 20 + R() * (H * .3); g.fillStyle = "#6b4f2a"; g.fillRect(px, py, 60, 74); g.fillStyle = "#1a1418"; g.fillRect(px + 6, py + 6, 48, 62); g.fillStyle = "#8a7a6a"; g.beginPath(); g.ellipse(px + 30, py + 30, 10, 13, 0, 0, Math.PI * 2); g.fill(); }
    g.fillStyle = "#14101a"; g.fillRect(W * .72, H * .12, 54, 80); g.fillStyle = "#cfd6e6"; g.beginPath(); g.arc(W * .72 + 36, H * .12 + 22, 9, 0, Math.PI * 2); g.fill();
    items = []; const pool = shuffle(FIND_ITEMS.slice(), R);
    for (let k = 0; k < L.n; k++) {
      let x, y, ok, tries = 0;
      do { x = 30 + R() * (W - 60); y = 40 + R() * (H - 80); ok = items.every(it => Math.hypot(it.x - x, it.y - y) > 60); } while (!ok && ++tries < 50);
      items.push({x, y, e: pool[k % pool.length], got: false, s: 20 + R() * 8});
    }
    for (const it of items) { g.globalAlpha = .9; g.font = `${it.s}px serif`; g.textAlign = "center"; g.textBaseline = "middle"; g.fillText(it.e, it.x, it.y); }
    g.globalAlpha = 1;
    for (let k = 0; k < 14; k++) { g.fillStyle = "rgba(200,190,170,.08)"; g.beginPath(); g.arc(R() * W, R() * H, 1 + R() * 2, 0, 7); g.fill(); }
    light = {x: W / 2, y: H / 2};
  }
  function draw(){
    ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.drawImage(scene, 0, 0); ctx.scale(dpr, dpr);
    // soft shadows cast by furniture away from the candle (two passes = penumbra)
    for (const [spread, alpha] of [[0, .42], [14, .22]]) {
      ctx.fillStyle = `rgba(0,0,0,${alpha})`;
      for (const [x, y, w, h] of furnR) {
        const cs = [[x, y], [x + w, y], [x + w, y + h], [x, y + h]];
        for (let e = 0; e < 4; e++) {
          const a = cs[e], b = cs[(e + 1) % 4];
          const pa = proj(a, spread), pb = proj(b, spread);
          ctx.beginPath(); ctx.moveTo(a[0], a[1]); ctx.lineTo(b[0], b[1]); ctx.lineTo(pb[0], pb[1]); ctx.lineTo(pa[0], pa[1]); ctx.closePath(); ctx.fill();
        }
      }
    }
    ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.drawImage(fg, 0, 0); ctx.scale(dpr, dpr);
    for (const it of items) if (it.got) { ctx.fillStyle = "rgba(242,178,74,.25)"; ctx.beginPath(); ctx.arc(it.x, it.y, 18, 0, 7); ctx.fill(); }
    if (L.flicker && Math.random() < .02) flick = .35 + Math.random() * .4; else flick += (1 - flick) * .08;
    flick *= 1 - Math.random() * .035;
    const r = L.r * (.55 + .45 * Math.max(.15, bat / battMax)) * flick;
    const gr = ctx.createRadialGradient(light.x, light.y, r * .15, light.x, light.y, r);
    gr.addColorStop(0, "rgba(0,0,0,0)"); gr.addColorStop(.7, "rgba(0,0,0,.55)"); gr.addColorStop(1, "rgba(0,0,0,.985)");
    ctx.fillStyle = gr; ctx.fillRect(0, 0, W, H);
    const warm = ctx.createRadialGradient(light.x, light.y, 0, light.x, light.y, r * .8);
    warm.addColorStop(0, `rgba(255,170,70,${.10 * flick})`); warm.addColorStop(1, "rgba(255,120,40,0)");
    ctx.fillStyle = warm; ctx.fillRect(0, 0, W, H);
    if (reveal && reveal.t > performance.now()) { const it = reveal.it; ctx.strokeStyle = "rgba(242,178,74,.9)"; ctx.lineWidth = 3; ctx.beginPath(); ctx.arc(it.x, it.y, 26 + Math.sin(performance.now() / 90) * 4, 0, 7); ctx.stroke(); ctx.globalAlpha = .9; ctx.font = `${it.s}px serif`; ctx.textAlign = "center"; ctx.textBaseline = "middle"; ctx.fillText(it.e, it.x, it.y); ctx.globalAlpha = 1; }
    raf = requestAnimationFrame(draw);
  }
  function proj(p, spread){ const dx = p[0] - light.x, dy = p[1] - light.y, d = Math.hypot(dx, dy) || 1, k = 900 / d; return [p[0] + dx * k + (-dy / d) * spread, p[1] + dy * k + (dx / d) * spread]; }
  function meter(){ const p = Math.max(0, bat / battMax) * 100; const got = items.filter(i => i.got).length; setMeter(`🕯 ${tr("candle")} <span class="meter"><i style="width:${p}%"></i></span> &nbsp; ${items.map(i => i.got ? i.e : "▫️").join(" ")} ${got}/${items.length}`); }
  function pos(ev){ const r = cv.getBoundingClientRect(); return {x: ev.clientX - r.left, y: ev.clientY - r.top}; }
  function onMove(ev){ const p = pos(ev); light.x = p.x; light.y = p.y - 30; }
  function onDown(ev){
    if (paused) return; const p = pos(ev); light.x = p.x; light.y = p.y - 30;
    const r = L.r * (.55 + .45 * Math.max(.15, bat / battMax));
    let hit = null;
    for (const it of items) if (!it.got && Math.hypot(it.x - p.x, it.y - p.y) < 30 && Math.hypot(it.x - light.x, it.y - light.y) < r + 10) hit = it;
    if (!hit) for (const it of items) if (!it.got && Math.hypot(it.x - p.x, it.y - (p.y - 30)) < 30) hit = it;
    if (hit) { hit.got = true; SFX.good(); haptic("i", "medium"); meter(); if (items.every(i => i.got)) setTimeout(winLevel, 300); }
    else SFX.tap();
  }
  cv.addEventListener("pointermove", onMove); cv.addEventListener("pointerdown", onDown);
  const tick = setInterval(() => { if (paused) return; if (budgetOn()) bat -= 1; if (bat <= 0) { bat = battMax * .6; loseHeart(); } meter(); }, 1000);
  build(); draw(); meter();
  S.pause = v => paused = v;
  S.hintFn = () => { const it = items.find(i => !i.got); if (it) reveal = {it, t: performance.now() + 1800}; };
  S.cleanup = () => { cancelAnimationFrame(raf); clearInterval(tick); };
}

// ===== Puzzle 2: combination lock =====
const SYMS = ["◆","●","▲","✚","★","☾"];
const OBJS = ["🕰️","🖼️","📕","🕯️","🪞","🧸","🎻","⚱️","🗄️"];
function Code(stage, L, R){
  const d = L.d, syms = shuffle(SYMS.slice(), R).slice(0, d), vals = syms.map(() => Math.floor(R() * 10));
  const clues = syms.map((s, k) => {
    const v = vals[k];
    if (L.mode === "direct") return `${s} = ${v}`;
    const useRef = L.mode === "mixed" && k > 0 && R() < .5;
    if (useRef) { const j = Math.floor(R() * k); const diff = v - vals[j]; return `${s} = ${syms[j]} ${diff >= 0 ? "+" : "−"} ${Math.abs(diff)}`; }
    if (L.mode === "mixed" && R() < .35 && v > 0) return `${s} = ${"🕯".repeat(v)}`;
    const a = Math.floor(R() * (v + 1)); return `${s} = ${a} + ${v - a}`;
  });
  const objs = shuffle(OBJS.slice(), R).slice(0, Math.min(9, d + 3));
  const map = shuffle(objs.map((_, k) => k), R); // object index -> clue index (>= d means decoy)
  const wrap = document.createElement("div"); wrap.className = "code-wrap";
  wrap.innerHTML = `<div class="objs"></div><div class="clue">…</div><div class="lock"></div><div class="keys"></div>`;
  stage.appendChild(wrap);
  const objsEl = $(".objs", wrap), clueEl = $(".clue", wrap), lockEl = $(".lock", wrap), keysEl = $(".keys", wrap);
  const decoys = ["…", "🕸️", "👣", "✋", "…?"];
  objs.forEach((o, k) => {
    const b = document.createElement("button"); b.className = "obj"; b.textContent = o;
    b.onclick = () => { b.classList.add("seen"); SFX.tap(); haptic("s"); const c = map[k]; clueEl.textContent = c < d ? clues[c] : `${decoys[k % decoys.length]} ${tr("nothing")}`; };
    objsEl.appendChild(b);
  });
  let input = Array(d).fill(null); const revealed = new Set();
  function renderLock(){ lockEl.innerHTML = syms.map((s, k) => `<div class="slot"><small>${s}</small><b>${input[k] !== null ? input[k] : ""}</b></div>`).join(""); }
  function clearInput(){ input = input.map((v, k) => revealed.has(k) ? vals[k] : null); }
  const keys = ["1","2","3","4","5","6","7","8","9","0","⌫","OK"];
  keysEl.style.gridTemplateColumns = "repeat(6,1fr)";
  keys.forEach(kk => {
    const b = document.createElement("button"); b.className = "key" + (kk === "OK" ? " ok" : ""); b.textContent = kk === "OK" ? tr("enter") : kk;
    b.onclick = () => {
      haptic("s"); SFX.tap();
      if (kk === "⌫") { for (let k = d - 1; k >= 0; k--) if (input[k] !== null && !revealed.has(k)) { input[k] = null; break; } }
      else if (kk === "OK") {
        if (input.some(v => v === null)) return;
        if (input.every((v, k) => Number(v) === vals[k])) { renderLock(); winLevel(); return; }
        toast(tr("wrong")); clearInput(); renderLock(); if (!loseHeart()) return;
      } else { const k = input.findIndex(v => v === null); if (k >= 0) input[k] = Number(kk); }
      renderLock();
    };
    keysEl.appendChild(b);
  });
  renderLock();
  S.pause = () => {};
  S.hintFn = () => { const k = vals.findIndex((_, i) => !revealed.has(i)); if (k < 0) return; revealed.add(k); input[k] = vals[k]; renderLock(); clueEl.textContent = `${syms[k]} = ${vals[k]}`; };
  window.__CK_code = {vals};
}

// ===== Puzzle 3: sliding portrait =====
function portrait(size, R){
  const c = document.createElement("canvas"); c.width = c.height = size; const g = c.getContext("2d");
  const sky = g.createLinearGradient(0, 0, 0, size); sky.addColorStop(0, "#1b1530"); sky.addColorStop(.6, "#4a2a3a"); sky.addColorStop(1, "#1a1012"); g.fillStyle = sky; g.fillRect(0, 0, size, size);
  g.fillStyle = "#e8dcc0"; g.beginPath(); g.arc(size * (.2 + R() * .6), size * .22, size * .1, 0, 7); g.fill();
  g.fillStyle = "#0a070c"; const hx = size * .25, hw = size * .5; g.fillRect(hx, size * .5, hw, size * .5);
  g.beginPath(); g.moveTo(hx - size * .05, size * .52); g.lineTo(size * .5, size * .3); g.lineTo(hx + hw + size * .05, size * .52); g.fill();
  g.fillRect(size * .62, size * .3, size * .06, size * .14);
  g.fillStyle = "#f2b24a"; for (const [x, y] of [[.33, .6], [.58, .6], [.33, .78], [.58, .78]]) if (R() < .7) g.fillRect(size * x, size * y, size * .08, size * .1);
  g.fillStyle = "#ff3b2f"; g.beginPath(); g.arc(size * .45, size * .66, size * .008, 0, 7); g.arc(size * .48, size * .66, size * .008, 0, 7); g.fill();
  g.strokeStyle = "#0a070c"; g.lineWidth = size * .012; for (let k = 0; k < 4; k++) { const x = size * (k < 2 ? .08 + k * .07 : .82 + (k - 2) * .07); g.beginPath(); g.moveTo(x, size); g.lineTo(x, size * .55); g.lineTo(x + size * .04, size * .45); g.stroke(); }
  g.strokeStyle = "#6b4f2a"; g.lineWidth = size * .03; g.strokeRect(0, 0, size, size);
  return c.toDataURL();
}
function Slide(stage, L, R){
  const n = L.size, N = n * n; let board = [...Array(N).keys()]; let empty = N - 1; const path = [];
  const nb = p => { const r = Math.floor(p / n), c = p % n, out = []; if (r > 0) out.push(p - n); if (r < n - 1) out.push(p + n); if (c > 0) out.push(p - 1); if (c < n - 1) out.push(p + 1); return out; };
  function moveEmptyTo(p, record = true){
    [board[empty], board[p]] = [board[p], board[empty]];
    if (record) { if (path.length && path[path.length - 1] === p) path.pop(); else path.push(empty); }
    empty = p;
  }
  let prev = -1; for (let k = 0; k < L.sh; k++) { const opts = nb(empty).filter(p => p !== prev); const p = opts[Math.floor(R() * opts.length)]; prev = empty; moveEmptyTo(p); }
  if (board.every((v, i) => v === i)) { const p = nb(empty)[0]; moveEmptyTo(p); }
  const px = Math.min(stage.clientWidth - 10, stage.clientHeight - 10, 380); const ts = Math.floor((px - 6 - 3 * (n - 1)) / n);
  const img = portrait(ts * n, R);
  const el = document.createElement("div"); el.className = "slide"; el.style.gridTemplateColumns = `repeat(${n}, ${ts}px)`; stage.appendChild(el);
  let moves = 0; const budget = Math.max(40, L.sh * 4); let left = budget, busy = false;
  function render(){
    el.innerHTML = "";
    board.forEach((v, pos) => {
      const t = document.createElement("div"); t.className = "tile" + (v === N - 1 ? " empty" : ""); t.style.width = t.style.height = ts + "px";
      if (v !== N - 1) { t.style.backgroundImage = `url(${img})`; t.style.backgroundSize = `${ts * n}px ${ts * n}px`; t.style.backgroundPosition = `-${(v % n) * ts}px -${Math.floor(v / n) * ts}px`; t.innerHTML = `<span>${v + 1}</span>`; }
      t.onpointerdown = () => tap(pos); el.appendChild(t);
    });
    setMeter(budgetOn() ? `🧩 ${tr("moves")}: ${left}` : `🧩 ${tr("moves")}: ${moves}`);
  }
  function tap(pos){
    if (busy) return;
    if (!nb(empty).includes(pos)) { haptic("s"); return; }
    moveEmptyTo(pos); moves++; left--; SFX.tap(); haptic("s"); render();
    if (board.every((v, i) => v === i)) { setTimeout(winLevel, 250); return; }
    if (left <= 0 && budgetOn()) { left = Math.ceil(budget / 2); render(); loseHeart(); }
  }
  render();
  S.pause = v => busy = v;
  S.hintFn = () => { let k = 0; busy = true; const step = () => { if (k++ >= 5 || !path.length) { busy = false; return; } const p = path[path.length - 1]; moveEmptyTo(p); render(); SFX.tap(); if (board.every((v, i) => v === i)) { busy = false; setTimeout(winLevel, 250); return; } setTimeout(step, 220); }; step(); };
}

// ===== Puzzle 4: whispering candles (Simon) =====
function Memory(stage, L, R){
  const colors = ["#ffb347","#7fd1ff","#9dff8a","#ff7aa8","#c69bff","#ffe66b"];
  const seq = Array.from({length: L.len}, () => Math.floor(R() * L.pads));
  const el = document.createElement("div"); el.className = "mem"; stage.appendChild(el);
  const center = document.createElement("div"); center.className = "center"; el.appendChild(center);
  const pads = [];
  for (let k = 0; k < L.pads; k++) {
    const a = -Math.PI / 2 + k * 2 * Math.PI / L.pads; const c = document.createElement("div"); c.className = "cnd";
    c.style.left = (50 + 38 * Math.cos(a)) + "%"; c.style.top = (50 + 38 * Math.sin(a)) + "%"; c.style.setProperty("--c", colors[k]);
    c.innerHTML = `<div class="fire"></div><div class="wax"></div>`; c.onpointerdown = () => press(k); el.appendChild(c); pads.push(c);
  }
  let round = Math.min(3, L.len), idx = 0, playing = false, paused = true, timers = [], slow = false;
  const later = (fn, ms) => timers.push(setTimeout(fn, ms));
  function lit(k, ms){ pads[k].classList.add("lit"); SFX.pad(k); later(() => pads[k].classList.remove("lit"), ms); }
  function playSeq(){
    playing = true; idx = 0; center.textContent = `${tr("round")} ${round - Math.min(3, L.len) + 1}/${L.len - Math.min(3, L.len) + 1}`;
    const sp = slow ? 900 : Math.max(380, 700 - L.len * 25);
    for (let k = 0; k < round; k++) later(() => lit(seq[k], sp * .6), 600 + k * sp);
    later(() => { playing = false; slow = false; center.textContent = "👂"; }, 600 + round * sp);
    setMeter(`🕯 ${tr("round")}: ${round}/${L.len}`);
  }
  function press(k){
    if (playing || paused) return; lit(k, 250); haptic("s");
    if (seq[idx] !== k) { idx = 0; playing = true; if (loseHeart()) later(playSeq, 700); else playing = false; return; }
    idx++;
    if (idx === round) { if (round === L.len) { later(winLevel, 400); return; } round++; SFX.good(); later(playSeq, 800); }
  }
  S.pause = v => { const was = paused; paused = v; if (was && !v && !playing && idx === 0) playSeq(); };
  S.hintFn = () => { if (playing) return; slow = true; playSeq(); };
  S.cleanup = () => timers.forEach(clearTimeout);
}

// ===== Puzzle 5: cursed cards =====
const CARD_E = ["👻","🕷️","🦇","🕯️","🗝️","🌙","🔮","💀","🦉","🪦","🧛","🎃","🧿","🕸️"];
function Pairs(stage, L, R){
  const syms = shuffle(CARD_E.slice(), R).slice(0, L.pairs); const deck = shuffle([...syms, ...syms], R);
  const cols = L.pairs * 2 <= 12 ? 4 : (L.pairs * 2 <= 20 ? 5 : 6);
  const el = document.createElement("div"); el.className = "pairs"; el.style.gridTemplateColumns = `repeat(${cols},1fr)`;
  const rows = Math.ceil(deck.length / cols); const maxW = Math.min(420, (stage.clientHeight - 10) / rows * .75 * cols + (cols - 1) * 8); el.style.maxWidth = Math.max(240, maxW) + "px";
  stage.appendChild(el);
  let open = [], left = L.moves, matched = 0, busy = false;
  const cards = deck.map((s, k) => {
    const c = document.createElement("div"); c.className = "card2"; c.innerHTML = `<div class="in"><div class="ba"></div><div class="fa">${s}</div></div>`;
    c.onclick = () => flip(k); el.appendChild(c); return {el: c, s, done: false};
  });
  const meter = () => setMeter(`🃏 ${budgetOn() ? tr("moves") + ": " + left + " &nbsp; " : ""}✓ ${matched}/${L.pairs}`);
  function flip(k){
    const c = cards[k]; if (busy || c.done || open.includes(k)) return;
    c.el.classList.add("up"); open.push(k); SFX.tap(); haptic("s");
    if (open.length === 2) {
      const [a, b] = open; left--; busy = true;
      if (cards[a].s === cards[b].s) {
        setTimeout(() => { cards[a].done = cards[b].done = true; cards[a].el.classList.add("gone"); cards[b].el.classList.add("gone"); open = []; busy = false; matched++; SFX.good(); meter(); if (matched === L.pairs) winLevel(); else if (left <= 0 && budgetOn()) { left = Math.ceil(L.pairs / 2) + 2; meter(); loseHeart(); } }, 350);
      } else {
        setTimeout(() => { cards[a].el.classList.remove("up"); cards[b].el.classList.remove("up"); open = []; busy = false; meter(); if (left <= 0 && budgetOn()) { left = Math.ceil(L.pairs / 2) + 2; meter(); loseHeart(); } }, 750);
      }
    }
    meter();
  }
  meter();
  S.pause = v => busy = v;
  S.hintFn = () => { const rest = cards.map((c, i) => i).filter(i => !cards[i].done && !open.includes(i)); if (!rest.length) return; const a = rest[0]; const b = rest.find(i => i !== a && cards[i].s === cards[a].s); [a, b].forEach(i => cards[i].el.classList.add("up")); busy = true; setTimeout(() => { [a, b].forEach(i => { if (!cards[i].done) cards[i].el.classList.remove("up"); }); busy = false; }, 1200); };
}

// ===== Puzzle 6: rune seals (lights-out, always solvable) =====
const RUNES = ["✦","☾","◆","✧","❖","◈","✶","☀","♠","✚","▲","●","★","♣","■","♦","✕","◐","♥","✿","☼","◇","△","○","☆"];
function Lights(stage, L, R){
  const n = L.size, N = n * n; let on, need;
  const flip = (arr, c) => { const r = Math.floor(c / n), k = c % n; [[r, k], [r - 1, k], [r + 1, k], [r, k - 1], [r, k + 1]].forEach(([a, b]) => { if (a >= 0 && a < n && b >= 0 && b < n) arr[a * n + b] = !arr[a * n + b]; }); };
  do { on = Array(N).fill(true); need = new Set(); shuffle([...Array(N).keys()], R).slice(0, Math.min(L.k, N - 1)).forEach(c => { flip(on, c); need.add(c); }); } while (on.every(Boolean));
  const px = Math.min(stage.clientWidth - 10, stage.clientHeight - 10, 360), cs = Math.floor((px - (n - 1) * 6) / n);
  const el = document.createElement("div"); el.className = "runes"; el.style.gridTemplateColumns = `repeat(${n}, ${cs}px)`; stage.appendChild(el);
  const budget = L.k * 2 + 4; let left = budget, moves = 0, busy = false;
  const cells = [...Array(N).keys()].map(c => { const b = document.createElement("button"); b.className = "rune"; b.style.width = b.style.height = cs + "px"; b.style.fontSize = Math.round(cs * .45) + "px"; b.textContent = RUNES[c % RUNES.length]; b.onclick = () => press(c); el.appendChild(b); return b; });
  function render(){ cells.forEach((b, c) => b.classList.toggle("on", on[c])); setMeter(`ᚱ ${budgetOn() ? tr("moves") + ": " + left : tr("moves") + ": " + moves} &nbsp; ✦ ${on.filter(Boolean).length}/${N}`); }
  function press(c){
    if (busy) return; flip(on, c); need.has(c) ? need.delete(c) : need.add(c); moves++; left--; SFX.pad(c); haptic("s"); render();
    if (on.every(Boolean)) { busy = true; setTimeout(winLevel, 300); return; }
    if (left <= 0 && budgetOn()) { left = L.k + 3; render(); loseHeart(); }
  }
  render();
  S.pause = v => busy = v;
  S.hintFn = () => { const c = [...need][0]; if (c === undefined) return; pulse(cells[c], "hint", 1600); };
}

// ===== Puzzle 7: creaking floor (memorise the safe path) =====
function Path(stage, L, R){
  const C = L.cols, Rw = L.rows; const path = []; let c = Math.floor(R() * C), r = Rw - 1; path.push(r * C + c);
  let lastSide = 0;
  while (r > 0) {
    const side = R() < .45 ? (R() < .5 ? -1 : 1) : 0;
    if (side && side !== -lastSide && c + side >= 0 && c + side < C && !path.includes(r * C + c + side)) { c += side; lastSide = side; }
    else { r--; lastSide = 0; }
    path.push(r * C + c);
  }
  const cs = Math.floor(Math.min((stage.clientWidth - 10 - (C - 1) * 5) / C, (stage.clientHeight - 10 - (Rw - 1) * 5) / Rw, 78));
  const el = document.createElement("div"); el.className = "floor"; el.style.gridTemplateColumns = `repeat(${C}, ${cs}px)`; stage.appendChild(el);
  const tiles = [...Array(C * Rw).keys()].map(k => { const b = document.createElement("button"); b.className = "board"; b.style.width = b.style.height = cs + "px"; b.onclick = () => tap(k); el.appendChild(b); return b; });
  let idx = 0, showing = true, paused = true, timers = []; const later = (f, ms) => timers.push(setTimeout(f, ms));
  const meter = () => setMeter(`🪵 ${idx}/${path.length}`);
  function reveal(ms){
    showing = true; tiles.forEach(t => t.classList.remove("safe"));
    path.forEach((k, j) => later(() => { if (j >= idx) tiles[k].classList.add("safe"); SFX.tap(); }, 120 * j));
    later(() => { path.forEach((k, j) => { if (j >= idx) tiles[k].classList.remove("safe"); }); showing = false; }, 120 * path.length + ms);
  }
  function tap(k){
    if (showing || paused) return;
    if (k === path[idx]) { tiles[k].classList.add("step"); idx++; SFX.step(); haptic("i", "light"); meter(); if (idx === path.length) { paused = true; later(winLevel, 300); } return; }
    if (path.indexOf(k) >= 0 && path.indexOf(k) < idx) return;
    pulse(tiles[k], "rot", 700); SFX.creak();
    if (loseHeart()) later(() => reveal(Math.round(L.show * .6)), 600);
  }
  meter();
  S.pause = v => { const was = paused; paused = v; if (was && !v && idx === 0 && showing) reveal(L.show); };
  S.hintFn = () => { if (idx < path.length) pulse(tiles[path[idx]], "hint", 900); };
  S.cleanup = () => timers.forEach(clearTimeout);
}

// ---------- notes ----------
function openNotes(){
  show("notes"); const box = $("#notes-list"); const found = S.owner ? 10 : Math.floor(S.max / 5);
  box.innerHTML = found ? Array.from({length: found}, (_, k) => `<div class="paper"><b>${k + 1}/10</b><p>${esc(tr("n" + (k + 1)))}</p></div>`).join("") : `<p class="note">${tr("notes_empty")}</p>`;
}

// ---------- difficulty ----------
function setDiff(d){
  if (!DIFF[d]) return; S.diff = d; S.diffChosen = true; saveLocal(); haptic("s");
  if (MODE === "server") api("/api/settings", {difficulty: d}).catch(() => {});
}
function askDiff(then){
  modal(tr("diff"), ["easy", "normal", "nightmare"].map(d => `${tr("d_" + d)} — ${tr("d_" + d + "_t")}`).join("\n\n"),
    [["🕯 " + tr("d_easy"), () => { setDiff("easy"); then && then(); }], ["🗝️ " + tr("d_normal"), () => { setDiff("normal"); then && then(); }, "primary"], ["💀 " + tr("d_nightmare"), () => { setDiff("nightmare"); then && then(); }]]);
}
function askSound(){
  S.soundAsked = true; saveLocal();
  modal("🎧 " + tr("sound_q"), tr("sound_q_t"), [[tr("sound_yes"), () => { S.sound = true; saveLocal(); SFX.creak(); }, "primary"], [tr("sound_no"), () => {}]]);
}

// ---------- shop / payments ----------
const ITEMS = [["unlock","🗝️"],["bundle","🎁"],["hints5","💡"],["hints20","💡"],["lives5","❤️"]];
function openShop(){ renderShop(); show("shop"); }
function renderShop(){
  const list = $("#shop-list"); list.innerHTML = "";
  ITEMS.forEach(([code, ic]) => {
    const owned = (code === "unlock" && S.unlock);
    const d = document.createElement("div"); d.className = "item" + (owned ? " owned" : "");
    d.innerHTML = `<span class="ic">${ic}</span><span class="nm">${tr("item_" + code)}</span><button class="buy">${owned ? "✓" : S.prices[code] + " ⭐"}</button>`;
    if (!owned) $(".buy", d).onclick = () => buy(code);
    list.appendChild(d);
  });
  $("#shop-note").textContent = MODE === "guest" ? tr("offline") : (MODE === "static" ? tr("pay_in_chat") : "");
  refreshInv();
}
async function buy(code){
  if (MODE === "static" && S.bot && TG && TG.openTelegramLink) { toast(tr("pay_in_chat")); setTimeout(() => TG.openTelegramLink(`https://t.me/${S.bot}?start=buy_${code}`), 600); return; }
  if (MODE !== "server" || !TG || !TG.openInvoice) { toast(tr("offline")); return; }
  try {
    const {link} = await api("/api/invoice", {product: code});
    TG.openInvoice(link, async status => {
      if (status === "paid") {
        haptic("n", "success"); toast(tr("paid_ok"));
        for (let k = 0; k < 6; k++) { await new Promise(r => setTimeout(r, 1200)); const before = JSON.stringify([S.hints, S.lives, S.unlock]); await syncMe(); if (JSON.stringify([S.hints, S.lives, S.unlock]) !== before) break; }
        renderShop(); if ($("#s-levels").classList.contains("active")) renderLevels();
      } else if (status === "failed") toast(tr("pay_fail"));
    });
  } catch(e){ toast(tr("pay_fail")); }
}

// ---------- invite / top ----------
function invite(){
  const text = tr("invite_text");
  const link = S.bot && S.uid ? `https://t.me/${S.bot}?start=ref_${S.uid}` : (S.bot ? `https://t.me/${S.bot}` : location.href);
  const share = `https://t.me/share/url?url=${encodeURIComponent(link)}&text=${encodeURIComponent(text)}`;
  try { if (TG && TG.openTelegramLink && ONLINE) { TG.openTelegramLink(share); return; } } catch(e){}
  if (navigator.share) navigator.share({text, url: link}).catch(() => {}); else window.open(share, "_blank");
}
async function openTop(){
  show("top"); const ol = $("#top-list"); ol.innerHTML = "…";
  try { const r = await fetch("/api/top"); const j = await r.json(); ol.innerHTML = j.top.length ? j.top.map(x => `<li>${esc(x.name)} — ${tr("room")} ${x.level}</li>`).join("") : `<p class="note">${tr("top_empty")}</p>`; }
  catch(e){ ol.innerHTML = `<p class="note">${tr("top_empty")}</p>`; }
}
function esc(s){ return String(s).replace(/[&<>"']/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c])); }

// ---------- settings ----------
function renderSettings(){
  $("#t-sound").classList.toggle("on", S.sound); $("#t-scares").classList.toggle("on", S.scares);
  const dl = $("#diff-list"); dl.innerHTML = "";
  ["easy", "normal", "nightmare"].forEach(d => { const b = document.createElement("button"); b.className = d === S.diff ? "on" : ""; b.innerHTML = `<b>${tr("d_" + d)}</b><small>${tr("d_" + d + "_t")}</small>`; b.onclick = () => { setDiff(d); renderSettings(); }; dl.appendChild(b); });
  const ll = $("#lang-list"); ll.innerHTML = "";
  LANGS.forEach(l => { const b = document.createElement("button"); b.textContent = LANG_NAMES[l]; b.className = l === S.lang ? "on" : ""; b.onclick = () => { S.lang = l; applyLang(); saveLocal(); renderSettings(); refreshInv(); haptic("s"); }; ll.appendChild(b); });
}

// ---------- film grain / VHS noise (cheap: 1 small canvas, ~12 fps) ----------
function startGrain(){
  const cv = $("#grain"); if (!cv || (window.matchMedia && matchMedia("(prefers-reduced-motion: reduce)").matches)) return;
  const g = cv.getContext("2d"), w = cv.width = 120, h = cv.height = 200, img = g.createImageData(w, h); let last = 0;
  const frame = t => {
    if (!document.hidden && t - last > 80) { last = t; const d = img.data; for (let i = 0; i < d.length; i += 4) { const v = Math.random() * 255 | 0; d[i] = d[i + 1] = d[i + 2] = v; d[i + 3] = 255; } g.putImageData(img, 0, 0); }
    requestAnimationFrame(frame);
  };
  requestAnimationFrame(frame);
}

// ---------- boot ----------
async function boot(){
  if (TG) {
    try { TG.ready(); TG.expand(); } catch(e){}
    try { TG.setHeaderColor("#0b0910"); TG.setBackgroundColor("#07060b"); } catch(e){}
    try { if (TG.disableVerticalSwipes) TG.disableVerticalSwipes(); } catch(e){}
    try { TG.BackButton.onClick(back); } catch(e){}
  }
  const u = TG && TG.initDataUnsafe && TG.initDataUnsafe.user;
  const saved = await loadLocal();
  S.lang = pickLang((saved && saved.lang) || (u && u.language_code) || navigator.language);
  if (saved) { S.max = saved.max || 0; S.sound = !!saved.sound; S.scares = saved.scares !== false; if (saved.diff && DIFF[saved.diff]) S.diff = saved.diff; S.diffChosen = !!saved.diffChosen; S.soundAsked = !!saved.soundAsked; if (saved.used) S.used = saved.used; if (saved.granted) S.granted = saved.granted; if (saved.bot) S.bot = saved.bot; }
  if (QS.get("bot")) S.bot = QS.get("bot").replace(/[^A-Za-z0-9_]/g, "");
  S.uid = Number(QS.get("uid")) || (u && u.id) || null;
  const g = (QS.get("g") || "").split(".").map(Number);
  if (ONLINE && g.length === 3 && g.every(Number.isFinite)) { S.granted = {hints: g[0], lives: g[1]}; S.unlock = g[2] === 1; S.grantUnlock = S.unlock; }
  else if (saved && saved.unlock) S.unlock = true;
  MODE = await detectMode();
  if (MODE === "static" && QS.get("o") && u && u.id) S.owner = await verifyOwner(QS.get("o"), u.id);
  if (MODE !== "server") localBalance();
  startGrain();
  const q = new URLSearchParams(location.search).get("lang"); if (q && LANGS.includes(q)) S.lang = q;
  applyLang(); refreshInv();
  $("#m-note").textContent = MODE === "guest" ? tr("offline") : "";
  $("#b-play").onclick = () => { const go = () => startLevel(Math.min(S.max, TOTAL - 1)); S.diffChosen ? go() : askDiff(go); };
  $("#b-notes").onclick = openNotes;
  $("#b-levels").onclick = () => { renderLevels(); show("levels"); };
  $("#b-shop").onclick = openShop; $("#b-invite").onclick = invite; $("#b-top").onclick = openTop;
  $("#b-settings").onclick = () => { renderSettings(); show("settings"); };
  $("#b-hint").onclick = useHint; $("#b-quit").onclick = () => show("menu");
  $("#t-sound").onclick = () => { S.sound = !S.sound; if (!S.sound) droneOff(); else SFX.tap(); saveLocal(); renderSettings(); };
  $("#t-scares").onclick = () => { S.scares = !S.scares; saveLocal(); renderSettings(); };
  document.addEventListener("keydown", e => { if (e.key === "Escape") back(); });
  await syncMe();
  if (S.max > 0) reportProgress();
  refreshInv();
  if (!S.soundAsked && !QS.get("nosoundprompt")) askSound();
  window.__CK = {S, LEVELS, levelCfg, startLevel, setDiff, verifyOwner, tr, mode: () => MODE, ready: true};
}
boot();
})();
