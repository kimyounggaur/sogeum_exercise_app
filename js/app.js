import * as THREE from "three";
import { OrbitControls } from "../vendor/OrbitControls.js";
import { bambooMaterial, skinMaterial, studio, see } from "./skin.js";
import { subdivide } from "./fine.js";
import { sound, hush, claim, audible } from "./voice.js";

const $ = (id) => document.getElementById(id), calm = matchMedia("(prefers-reduced-motion:reduce)");
// 운지표: [이름, 음이름, 1공~6공(1 = 막음)]. 출처는 화면 아래 '근거'
const LOW = [["임", "B♭4", "111111"], ["남", "C5", "111110"], ["무", "D♭5", "111101"], ["응", "D5", "111100"], ["청황", "E♭5", "111000"], ["청태", "F5", "110000"], ["청협", "G♭5", "101000"], ["청고", "G5", "100000"], ["청중", "A♭5", "011001"]];
const HIGH = [["청임", "B♭5", "011111"], ["청남", "C6", "111110"], ["청무", "D♭6", "111101"], ["청응", "D6", "111100"], ["중청황", "E♭6", "111000"], ["중청태", "F6", "110000"], ["중청협", "G♭6", "101000"], ["중청고", "G6", "100001"], ["중청중", "A♭6", "000001"], ["중청임", "B♭6", "011001"], ["중청남", "C7", "110001"]];
const CHART = {
  hyang: { name: "전통 향악계", kind: "trad", rows: [["평취", LOW], ["역취", HIGH]], hint: "황(黃)=E♭. 음이름은 운지표에 적힌 음이고, 실제 소리는 정악대금보다 한 옥타브 높습니다." },
  dang: { name: "전통 당악계", kind: "trad", rows: [["평취", [["무", "B♭4", "111111"], ["청황", "C5", "111110"], ["청대", "D♭5", "111101"], ["청태", "D5", "111100"], ["청협·청고", "E♭5·E5", "111000"], ["청중", "F5", "110000"], ["청유", "G♭5", "101000"], ["청임", "G5", "100000"], ["청이", "A♭5", "011001"], ["청남", "A5", "000000"]]], ["역취", [["청무", "B♭5", "111111"], ["중청황", "C6", "111110"], ["중청대", "D♭6", "111101"], ["중청태", "D6", "111100"], ["중청협·고", "E♭6·E6", "111000"], ["중청중", "F6", "110000"], ["중청유", "G♭6", "001000"], ["중청임", "G6", "100000"], ["중청이·남", "A♭6·A6", "000000"], ["중청무", "B♭6", "011001"], ["황", "C7", "110001"]]]], hint: "황(黃)=C. 청이와 청남의 구분은 원문에 설명이 없어 왼쪽 운지를 이, 오른쪽을 남으로 읽었습니다." },
  edu: { name: "플라스틱 교육용", kind: "pvc", rows: [["평취", LOW], ["역취", HIGH.slice(0, 2)]], hint: "수업용 권장안입니다. 청황·청태·청고·청중의 6공은 악기마다 다를 수 있으니 아래 6번을 눌러 바꿔 보세요." },
};
// 보는 방향: 방위(0 = 연주자 쪽, 90 = 관 끝 쪽), 높이, 가운데(mm), 담을 너비와 높이(mm)
const VIEW = { 비스듬히: [30, 32, [204, -22, 6], 286, 190], 맞은편: [183, 4, [196, -40, 0], 300, 200], "연주자 눈": [0, 52, [204, -18, 16], 290, 190], 왼손: [6, 49, [152, -14, -6], 180, 156], 오른손: [26, 48, [238, -8, 16], 200, 196], "엄지 쪽": [-24, -20, [158, -22, 4], 230, 170], "두 팔": [30, 26, [196, -118, 6], 430, 430] };
// 다른 모양: [왼손 엄지, 왼손 새끼, 오른손 새끼] 0 = 기준, 1 = 다른 쪽. lift = 드는 높이(1 = 13mm)
const S = 1 / 100, st = { chart: "hyang", kind: "trad", goal: [1, 1, 1, 1, 1, 1], at: [1, 1, 1, 1, 1, 1], alt: [0, 0, 0], altAt: [0, 0, 0], lift: 1, liftAt: 1, view: "비스듬히", num: true, note: null };

async function bytes(url, on) {
  const r = await fetch(url); if (!r.ok) throw new Error(url); const rd = r.body.getReader(), parts = []; let n = 0;
  for (;;) { const { done, value } = await rd.read(); if (done) break; parts.push(value); n += value.length; on(n); }
  const all = new Uint8Array(n); let o = 0; for (const p of parts) { all.set(p, o); o += p.length; } return all;
}
function unpack(text) {
  const bin = atob(text), raw = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) raw[i] = bin.charCodeAt(i);
  const n = new DataView(raw.buffer).getUint32(0, true), head = JSON.parse(new TextDecoder().decode(raw.subarray(4, 4 + n))), T = { u1: Uint8Array, i1: Int8Array, u2: Uint16Array, i2: Int16Array };
  return { head, get: (k) => { const [t, off, len] = head.arrays[k]; return new T[t](raw.buffer, 4 + n + off, len); } };
}

const FINE = Math.min(innerWidth, screen.width) >= 900 && (navigator.hardwareConcurrency || 4) > 2 || new URLSearchParams(location.search).has("fine"), mesh = {};
let D, scene, camera, renderer, controls, skin, bamboo, dark, set = {}, light, need = true;
function handMesh(kind, side) {
  const g = new THREE.BufferGeometry(), q = D.head.q, bp = D.get(kind + side + "p"), bn = D.get(kind + side + "n"), ba = D.get(kind + side + "a"), n = bp.length / 3, idx = D.get("index").slice();
  if (side === "L") for (let i = 0; i < idx.length; i += 3) { const t = idx[i + 1]; idx[i + 1] = idx[i + 2]; idx[i + 2] = t; }
  g.setIndex(new THREE.BufferAttribute(idx, 1)); g.setAttribute("uv", new THREE.BufferAttribute(D.get("uv"), 2, true));
  g.setAttribute("position", new THREE.BufferAttribute(new Float32Array(n * 3), 3)); g.setAttribute("normal", new THREE.BufferAttribute(new Float32Array(n * 3), 3)); g.setAttribute("ao", new THREE.BufferAttribute(new Float32Array(n), 1)); g.setAttribute("along", new THREE.BufferAttribute(new Float32Array(D.get("along")), 1)); g.setAttribute("press", new THREE.BufferAttribute(new Float32Array(n), 1)); g.setAttribute("ring", new THREE.BufferAttribute(new Float32Array(n), 1)); const bb = D.get(kind + side + "b"), br = D.get(kind + side + "r");
  // 넓은 화면에서는 한 번 더 나눠 그린다. 자세는 성긴 판에서 풀고 결과만 섞는다
  const raw = { P: new Float32Array(n * 3), N: new Float32Array(n * 3), A: new Float32Array(n), B: new Float32Array(n), R: new Float32Array(n) }, fine = FINE ? (mesh[side] = mesh[side] || subdivide(bp, idx)) : null;
  if (fine) {
    const c = fine.count, blank = (z) => new THREE.BufferAttribute(new Float32Array(c * z), z), uv = blank(2), al = blank(1); fine.keep(Float32Array.from(D.get("uv"), (v) => v / 65535), uv.array, 2); fine.keep(Float32Array.from(D.get("along")), al.array, 1);
    g.setIndex(new THREE.BufferAttribute(fine.index, 1)); g.setAttribute("uv", uv); g.setAttribute("along", al); g.setAttribute("position", blank(3)); g.setAttribute("normal", blank(3)); for (const k of ["ao", "press", "ring"]) g.setAttribute(k, blank(1));
  }
  const m = new THREE.Mesh(g, skin[side]); m.castShadow = m.receiveShadow = true; m.frustumCulled = false; m.renderOrder = 2;
  // 층: 기준 모양에 더하는 차이. 드는 동작, 지공을 막을 때 눌린 살, 약지를 따라오는 새끼손가락, 다른 모양
  const layer = (k) => D.head.arrays[kind + side + k + "i"] && { i: D.get(kind + side + k + "i"), p: D.get(kind + side + k + "p"), n: D.get(kind + side + k + "n"), a: D.get(kind + side + k + "a"), b: k.startsWith("press") && D.get(kind + side + k + "b"), r: k.startsWith("press") && D.get(kind + side + k + "r") };
  const lift = [0, 1, 2].map((i) => layer("lift" + i)), press = [0, 1, 2].map((i) => layer("press" + i)), follow = layer("follow"), pinky = layer("pinkyB"), thumb = layer("thumbB"), H = D.head.kinds[kind].lift;
  m.userData.pose = (shut, high, wPinky, wThumb) => {
    const { P, N, A, B, R } = raw, k = S / q;
    for (let i = 0; i < P.length; i++) { P[i] = bp[i] * k; N[i] = bn[i] / 127; } for (let i = 0; i < n; i++) { A[i] = ba[i] / 255; B[i] = bb[i] / 255; R[i] = br[i] / 255; }
    const add = (x, w) => { if (!x || w <= 0) return; const wa = Math.min(1, w); for (let i = 0; i < x.i.length; i++) { const v = x.i[i] * 3, u = i * 3; for (let c = 0; c < 3; c++) { P[v + c] += x.p[u + c] * k * w; N[v + c] += x.n[u + c] / 63 * w; } A[x.i[i]] += x.a[i] / 127 * wa; if (x.b) { B[x.i[i]] += x.b[i] / 255 * wa; R[x.i[i]] += x.r[i] / 255 * wa; } } };
    shut.forEach((s, i) => { const up = (1 - s) * high; add(lift[i], up); add(press[i], Math.max(0, 1 - up * H / 1.6)); });
    add(follow, (1 - shut[2]) * high * (1 - wPinky)); add(pinky, wPinky); add(thumb, wThumb);
    const put = (name, v, z, how) => { const t = g.attributes[name].array; if (fine) fine[how](v, t, z); else t.set(v); }; put("normal", N, 3, "keep"); if (fine) fine.round(P, g.attributes.normal.array, g.attributes.position.array); else g.attributes.position.array.set(P); put("ao", A, 1, "keep"); put("press", B, 1, "smooth"); put("ring", R, 1, "smooth");
    g.attributes.position.needsUpdate = g.attributes.normal.needsUpdate = g.attributes.ao.needsUpdate = g.attributes.press.needsUpdate = g.attributes.ring.needsUpdate = true;
  };
  return m;
}
function tubeMesh(kind) {
  const q = D.head.q, K = D.head.kinds[kind], G = new THREE.Group(), p = D.get(kind + "Tp"), n = p.length / 3, pos = new Float32Array(n * 3), uv = new Float32Array(n * 2), g = new THREE.BufferGeometry();
  // 그림의 이음은 관 아래쪽에 둔다
  for (let i = 0; i < n; i++) { const x = p[i * 3] / q, y = p[i * 3 + 1] / q, z = p[i * 3 + 2] / q; pos.set([x * S, y * S, z * S], i * 3); uv.set([(x - K.left) / (K.right - K.left), Math.atan2(z, y) / 6.283185 + 0.5], i * 2); }
  let ix = Array.from(D.get(kind + "Ti")), P = Array.from(pos), U = Array.from(uv); const N = Array.from(D.get(kind + "Tn"), (v) => v / 127), a = Array.from(D.get(kind + "Ta")), b = Array.from(D.get(kind + "Tb")), h = Array.from(D.get(kind + "Tk")), copy = new Map();
  for (let i = 0; i < ix.length; i += 3) { const v = [0, 1, 2].map((c) => U[ix[i + c] * 2 + 1]); if (Math.max(...v) - Math.min(...v) > 0.5) for (let c = 0; c < 3; c++) if (v[c] < 0.5) { const o = ix[i + c]; if (!copy.has(o)) { copy.set(o, P.length / 3); P.push(P[o * 3], P[o * 3 + 1], P[o * 3 + 2]); N.push(N[o * 3], N[o * 3 + 1], N[o * 3 + 2]); U.push(U[o * 2], U[o * 2 + 1] + 1); a.push(a[o]); b.push(b[o]); h.push(h[o]); } ix[i + c] = copy.get(o); } }
  g.setIndex(ix); g.setAttribute("position", new THREE.Float32BufferAttribute(P, 3)); g.setAttribute("normal", new THREE.Float32BufferAttribute(N, 3)); g.setAttribute("uv", new THREE.Float32BufferAttribute(U, 2)); g.setAttribute("ao", new THREE.BufferAttribute(new Float32Array(a.length), 1));
  const m = new THREE.Mesh(g, kind === "pvc" ? dark.pvc : bamboo); m.castShadow = m.receiveShadow = true; G.add(m);
  const i = new THREE.BufferGeometry(); i.setAttribute("position", new THREE.Float32BufferAttribute(Float32Array.from(D.get(kind + "Ip"), (v) => v / q * S), 3)); i.setAttribute("normal", new THREE.Float32BufferAttribute(Float32Array.from(D.get(kind + "In"), (v) => v / 127), 3)); G.add(new THREE.Mesh(i, kind === "pvc" ? dark.pvcIn : dark.in));
  G.userData.pose = (shut) => { const A = g.attributes.ao.array; for (let v = 0; v < A.length; v++) { const w = shut[h[v]]; A[v] = (a[v] * w + b[v] * (1 - w)) / 255; } g.attributes.ao.needsUpdate = true; };
  return G;
}
function build(kind) { if (!set[kind]) { const o = { L: handMesh(kind, "L"), R: handMesh(kind, "R"), T: tubeMesh(kind) }; set[kind] = o; scene.add(o.T, o.L, o.R); } for (const k in set) for (const p of Object.values(set[k])) p.visible = k === kind; }
function pose() { const o = set[st.kind], e = (v) => v * v * (3 - 2 * v), a = st.at.map(e), b = st.altAt.map(e); o.L.userData.pose(a.slice(0, 3), st.liftAt, b[1], b[0]); o.R.userData.pose(a.slice(3), st.liftAt, b[2], 0); o.T.userData.pose(a); need = true; }

function frame(name) {
  const [az, el, at, w, h] = VIEW[name], r = camera.aspect, v = Math.tan(camera.fov * Math.PI / 360), a = az * Math.PI / 180, e = el * Math.PI / 180, sx = st.kind === "pvc" ? 8 : 0;
  const d = Math.max(w * S / 2 / (v * r), h * S / 2 / v), t = new THREE.Vector3((at[0] + sx) * S, at[1] * S, at[2] * S); controls.target.copy(t);
  camera.position.set(Math.sin(a) * Math.cos(e), Math.sin(e), Math.cos(a) * Math.cos(e)).multiplyScalar(d).add(t); controls.update(); need = true;
}
const NS = "http://www.w3.org/2000/svg", wire = document.createElementNS(NS, "svg"); wire.setAttribute("class", "wire"); $("marks").append(wire);
const lines = [0, 1, 2, 3, 4, 5].map(() => wire.appendChild(document.createElementNS(NS, "line")));
const marks = [1, 2, 3, 4, 5, 6].map((k) => { const m = document.createElement("div"); m.className = "no"; m.textContent = k; $("marks").append(m); return m; });
function placeMarks() {
  const K = D.head.kinds[st.kind], W = $("stage").clientWidth, H = $("stage").clientHeight, at = (x, y, z) => { const p = new THREE.Vector3(x * S, y * S, z * S).project(camera); return [(p.x + 1) / 2 * W, (1 - p.y) / 2 * H]; };
  const a = at(K.holes[0][0], 0, 0), b = at(K.holes[5][0], 0, 0), l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1; let n = [(b[1] - a[1]) / l, -(b[0] - a[0]) / l]; if (n[1] > 0) n = [-n[0], -n[1]]; const off = Math.min(104, Math.max(46, 62 * l / 141 * 0.42 + 26));
  marks.forEach((m, i) => { const p = at(K.holes[i][0], K.top[i], 0); const q = [p[0] + n[0] * off, p[1] + n[1] * off]; m.style.transform = `translate(${q[0]}px,${q[1]}px)`; m.classList.toggle("on", !!st.goal[i]); m.hidden = !st.num; const L = lines[i]; L.setAttribute("x1", p[0]); L.setAttribute("y1", p[1]); L.setAttribute("x2", q[0] - n[0] * 12); L.setAttribute("y2", q[1] - n[1] * 12); });
  wire.style.display = st.num ? "" : "none";
}

let asking = false;
const pat = (c) => `<span class="pat">${[...c].map((v) => `<i class="${v === "1" ? "on" : ""}"></i>`).join("")}</span>`;
function lists() {
  $("tabs").innerHTML = Object.entries(CHART).map(([k, c]) => `<button data-k="${k}" aria-pressed="${!asking && k === st.chart}">${c.name}</button>`).join("") + `<button id="goask" aria-pressed="${asking}">강사 확인 6가지</button>`;
  $("lists").innerHTML = CHART[st.chart].rows.map(([r, l], i) => `<div class="row" style="margin-top:${i ? 8 : 0}px"><span>${r}</span><div class="chips">${l.map((n, j) => `<button data-n="${i}-${j}" aria-pressed="false"><b>${n[0]}</b><small>${n[1]}</small>${pat(n[2])}</button>`).join("")}</div></div>`).join("");
  $("hint").textContent = CHART[st.chart].hint;
}
function show() {
  const n = st.note && CHART[st.chart].rows[st.note[0]], x = n && n[1][st.note[1]], own = st.goal.join(""), same = x && x[2] === own;
  const f = same ? null : CHART[st.chart].rows.flatMap(([r, l]) => l.filter((q) => q[2] === own).map((q) => [r, q]));
  $("nname").textContent = same ? x[0] : f.length ? f[0][1][0] : "직접 여닫기"; $("ninfo").textContent = same ? `${x[1]} · ${n[0]}` : f.length ? f.map(([r, q]) => `${q[0]} ${q[1]} ${r}`).join(", ") : "이 운지표에 없는 모양";
  document.querySelectorAll("[data-n]").forEach((b) => b.setAttribute("aria-pressed", same && b.dataset.n === st.note.join("-"))); document.querySelectorAll("#six .h").forEach((b, i) => { b.setAttribute("aria-pressed", !!st.goal[i]); b.setAttribute("aria-label", `${i + 1}공 ${st.goal[i] ? "막음" : "엶"}`); }); need = true;
}
function pick(i, j) { st.note = [i, j]; st.goal = [...CHART[st.chart].rows[i][1][j][2]].map(Number); if (calm.matches && D) { st.at = [...st.goal]; pose(); } show(); }
// 소리: 운지표의 음은 적는 음이고 실제 소리는 한 옥타브 위다. "E♭5·E5"처럼 둘인 칸은 두 음을 이어 분다
const STEP = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
const voices = (cell) => cell[1].split("·").map((p) => ({ midi: 12 * (+p.at(-1) + 2) + STEP[p[0]] - (p[1] === "♭" ? 1 : 0), fingering: cell[2] }));
// 고른 칸을 잡고 소리 낸다. 손가락이 움직이는 동안(0.26초)은 기다렸다가 분다
function blow(i, j, { dur = 1.5, delay } = {}) {
  const before = st.goal.join(""); pick(i, j); claim(stopAll);
  sound(voices(CHART[st.chart].rows[i][1][j]), { dur, delay: calm.matches ? 0 : delay ?? (before === st.goal.join("") ? 0 : 0.22) });
}
const stopAll = () => { play(false); hush(); };
function chart(k) { st.chart = k; const c = CHART[k], move = c.kind !== st.kind; st.kind = c.kind; lists(); if (move && D) { build(st.kind); pose(); frame(st.view); } pick(0, 0); }
function look(v) { st.view = v; document.querySelectorAll("[data-v]").forEach((x) => x.setAttribute("aria-pressed", x.dataset.v === v)); if (D) frame(v); }
function settle() { if (calm.matches && D) { st.at = [...st.goal]; st.altAt = [...st.alt]; st.liftAt = st.lift; pose(); } }

// 강사 확인: 물을 것마다 보여 줄 모양. alt = [왼손 엄지, 왼손 새끼, 오른손 새끼]
const ASK = [
  { q: "왼손 엄지는 어디에 대나요", why: "국악사전에는 1공 아래로 나오고, 교재 사진 6에서는 그보다 취구 쪽에 있습니다. 위 그림을 끌면 돌려 볼 수 있습니다.", view: "엄지 쪽", goal: "111111", opts: [["취구 쪽으로 2cm쯤", { alt: [0, 0, 0] }], ["1공 바로 아래", { alt: [1, 0, 0] }], ["다른 자리"]] },
  { q: "왼손 새끼손가락은 어떻게 두나요", why: "교재의 연주 사진(사진 3)과 왼손 사진(사진 6)이 서로 다릅니다.", view: "왼손", goal: "111111", opts: [["관 가까이 굽혀 둔다", { alt: [0, 0, 0] }], ["관에서 떨어뜨려 든다", { alt: [0, 1, 0] }], ["다르게 둔다"]] },
  { q: "오른손 새끼손가락은 어디에 두나요", why: "교재의 오른손 사진(사진 7)에서는 관 위에, 연주 사진(사진 3)에서는 관 아래에 있습니다.", view: "오른손", goal: "111111", opts: [["칠성공 앞 관 위", { alt: [0, 0, 0] }], ["관 아래", { alt: [0, 0, 1] }], ["다른 자리"]] },
  { q: "손가락은 얼마나 드나요", why: "자료에 높이가 나오지 않아 13mm로 정해 두었습니다.", view: "맞은편", goal: "111000", beat: "111111", opts: [["8mm", { lift: 8 / 13 }], ["13mm", { lift: 1 }], ["20mm", { lift: 20 / 13 }], ["다르다"]] },
  { q: "지공을 모두 열 때 무엇으로 받치나요", why: "당악계 청남처럼 여섯 지공을 모두 여는 운지입니다. 지금은 양손 엄지와 오른손 새끼손가락만 관에 닿아 있습니다.", view: "엄지 쪽", chart: "dang", goal: "000000", opts: [["이대로 맞다"], ["다른 손가락도 댄다"]] },
  { q: "손목과 팔의 방향이 자연스러운가요", why: "교재 사진 3과 6에서 잰 방향에 맞췄습니다.", view: "맞은편", goal: "111111", opts: [["자연스럽다"], ["왼손이 어색하다"], ["오른손이 어색하다"]] },
];
const KEY = "sogeum-ask-1", said = (() => { try { return JSON.parse(localStorage.getItem(KEY)) || {}; } catch { return {}; } })(), keep = () => { try { localStorage.setItem(KEY, JSON.stringify(said)); } catch { /* 저장이 막힌 화면 */ } };
let step = 0, beat = 0, seen = true;
const answers = () => ["소금 운지 자세 확인", ...ASK.map((a, i) => { const s = said[i] || {}, v = a.opts[s.o]?.[0] ?? "답하지 않음"; return `${i + 1}. ${a.q}? ${v}${s.t ? ` (${s.t})` : ""}`; })].join("\n");
function showAsk() {
  clearInterval(beat); beat = 0; const last = step === ASK.length, a = ASK[step]; const left = ASK.filter((q, i) => !said[i] || q.opts[said[i].o] === undefined).length; $("anum").textContent = last ? (left ? `답하지 않은 것 ${left}가지` : "모두 답했습니다") : `${step + 1} / ${ASK.length}`;
  $("aprev").disabled = step === 0; $("anext").hidden = last; $("anext").textContent = step === ASK.length - 1 ? "답 모아 보기" : "다음"; $("abody").hidden = last; $("aend").hidden = !last;
  if (last) { $("now").setAttribute("aria-live", "polite"); const x = $("atext"); x.value = answers(); $("adone").textContent = ""; x.style.height = "auto"; x.style.height = x.scrollHeight + 4 + "px"; return; }
  const s = said[step] || {}, activeIdx = a.opts[s.o] !== undefined ? s.o : 0; $("aq").textContent = a.q; $("awhy").textContent = a.why; $("anote").value = s.t || "";
  $("aopts").innerHTML = a.opts.map((o, i) => `<button role="radio" data-o="${i}" aria-checked="${s.o === i}" tabindex="${i === activeIdx ? 0 : -1}">${o[0]}</button>`).join("");
  st.chart = a.chart || "hyang"; if (st.kind !== "trad") { st.kind = "trad"; if (D) { build("trad"); pose(); } } st.goal = [...a.goal].map(Number); st.note = null; const r = CHART[st.chart].rows; for (let i = 0; i < r.length && !st.note; i++) { const j = r[i][1].findIndex((n) => n[2] === a.goal); if (j >= 0) st.note = [i, j]; }
  apply(a, s.o); look(a.view); settle(); show();
  $("now").setAttribute("aria-live", a.beat && !calm.matches ? "off" : "polite");
  if (a.beat && !calm.matches) beat = setInterval(() => { if (!seen || document.hidden) return; const open = st.goal.join("") === a.goal; st.goal = [...(open ? a.beat : a.goal)].map(Number); show(); }, 1100);
}
function apply(a, o) { const x = a.opts[o]?.[1] || {}; st.alt = x.alt ? [...x.alt] : [0, 0, 0]; st.lift = x.lift || 1; settle(); need = true; }
function selectOpt(idx) {
  const a = ASK[step]; if (!a || a.opts[idx] === undefined) return;
  const s = said[step] = said[step] || {}; s.o = idx; keep();
  const btns = [...document.querySelectorAll("#aopts [data-o]")];
  btns.forEach((x, i) => { const on = i === idx; x.setAttribute("aria-checked", on); x.tabIndex = on ? 0 : -1; });
  apply(a, idx);
  return btns[idx];
}
function ask(on) {
  asking = on; document.body.classList.toggle("asking", on); clearInterval(beat); beat = 0; $("charts").hidden = on; $("ask").hidden = !on;
  if (on) { stopAll(); if (step >= ASK.length) step = 0; showAsk(); }
  else { st.alt = [0, 0, 0]; st.lift = 1; settle(); $("now").setAttribute("aria-live", timer ? "off" : "polite"); }
  lists(); show(); need = true;
}

let timer = 0;
function play(on) { if (timer && !on) hush(); clearInterval(timer); timer = 0; $("play").setAttribute("aria-pressed", on); $("play").textContent = on ? "멈추기" : "차례로 보기"; $("now").setAttribute("aria-live", on ? "off" : "polite"); if (!on) return; const next = () => { let [i, j] = st.note || [0, -1]; const R = CHART[st.chart].rows; if (++j >= R[i][1].length) { j = 0; i = (i + 1) % R.length; } blow(i, j, { dur: 1, delay: 0.22 }); }; next(); timer = setInterval(() => { if (document.hidden || (!seen && !audible())) return; next(); }, 1300); }
$("six").innerHTML = [1, 2, 3, 4, 5, 6].map((k) => `<button class="h" data-h="${k - 1}" aria-pressed="true">${k}</button>`).join("");
$("views").innerHTML = Object.keys(VIEW).map((v) => `<button data-v="${v}" aria-pressed="${v === st.view}">${v}</button>`).join("");
$("aopts").addEventListener("keydown", (e) => {
  const a = ASK[step]; if (!a) return;
  const dir = e.key === "ArrowRight" || e.key === "ArrowDown" ? 1 : e.key === "ArrowLeft" || e.key === "ArrowUp" ? -1 : 0;
  if (!dir) return;
  e.preventDefault();
  const cur = Number(e.target.closest("[data-o]")?.dataset.o ?? said[step]?.o ?? 0);
  const next = (cur + dir + a.opts.length) % a.opts.length;
  selectOpt(next)?.focus();
});
document.addEventListener("click", (e) => {
  const b = e.target.closest("button"); if (!b) return; const d = b.dataset;
  if (b.id === "goask") { if (!asking) ask(true); }
  else if (b.id === "startask") { ask(true); $("stage").scrollIntoView({ behavior: calm.matches ? "auto" : "smooth", block: "start" }); }
  else if (d.o) selectOpt(+d.o);
  else if (b.id === "aprev") { step = Math.max(0, step - 1); showAsk(); } else if (b.id === "anext") { step = Math.min(ASK.length, step + 1); showAsk(); }
  else if (b.id === "acopy") copy();
  else if (b.id === "aback") { ask(false); look("비스듬히"); chart("hyang"); }
  else if (d.k) { stopAll(); if (asking) ask(false); chart(d.k); } else if (d.n) { play(false); blow(...d.n.split("-").map(Number)); }
  else if (d.h) { play(false); hush(); st.goal[+d.h] = 1 - st.goal[+d.h]; if (calm.matches && D) { st.at = [...st.goal]; pose(); } show(); }
  else if (d.v) look(d.v);
  else if (b.id === "play") play(!timer);
  else if (b.id === "ghost") { const on = b.getAttribute("aria-pressed") !== "true"; b.setAttribute("aria-pressed", on); see.value = on ? 0.42 : 1; need = true; }
  else if (b.id === "num") { st.num = !st.num; b.setAttribute("aria-pressed", st.num); need = true; }
});
async function copy() {
  const t = $("atext"); let ok = false; try { await navigator.clipboard.writeText(t.value); ok = true; } catch { t.focus(); t.select(); try { ok = document.execCommand("copy"); } catch { ok = false; } }
  $("adone").textContent = ok ? "복사했습니다. 메신저나 메일에 붙여 넣어 보내 주세요." : "글을 길게 눌러 복사해 주세요.";
}
$("anote").addEventListener("input", (e) => { (said[step] = said[step] || {}).t = e.target.value.trim(); keep(); });
lists(); pick(0, 0);

async function start() {
  const total = 3568060, tex = new THREE.TextureLoader(), load = (u) => tex.loadAsync(u);
  const [raw, bam, ...K] = await Promise.all([bytes("hands.txt", (n) => { $("wbar").value = Math.min(0.96, n / total); $("wtext").textContent = `두 손과 소금을 불러오는 중 ${(n / 1048576).toFixed(1)}MB`; }), load("tex/bamboo.jpg"), ...["L", "R"].flatMap((v) => ["color", "normal", "ort"].map((k) => load(`tex/skin-${v}-${k}.jpg`)))]);
  D = unpack(new TextDecoder().decode(raw));
  renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true }); renderer.setPixelRatio(Math.min(2, devicePixelRatio)); renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.BasicShadowMap; renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 1.06; $("stage").prepend(renderer.domElement);
  scene = new THREE.Scene(); scene.environment = studio(renderer); scene.environmentIntensity = 0.62; camera = new THREE.PerspectiveCamera(20, 1, 1, 80);
  light = new THREE.DirectionalLight(0xfff1e2, 2.5); light.castShadow = true; light.shadow.mapSize.set(2048, 2048); light.shadow.radius = 0.0032; light.shadow.bias = -0.0006; light.shadow.normalBias = 0.012; Object.assign(light.shadow.camera, { left: -2.6, right: 2.6, top: 2.2, bottom: -2.2, near: 1, far: 16 }); scene.add(light, light.target); const rim = new THREE.DirectionalLight(0xfff3e8, 0.6); scene.add(rim, rim.target);
  skin = { L: skinMaterial(K[0], K[1], K[2]), R: skinMaterial(K[3], K[4], K[5]) }; bamboo = bambooMaterial(bam); const ivory = document.createElement("canvas"); ivory.width = ivory.height = 4; const c = ivory.getContext("2d"); c.fillStyle = "#cfa56a"; c.fillRect(0, 0, 4, 4);
  dark = { in: new THREE.MeshStandardMaterial({ color: 0x2b170c, roughness: 0.8 }), pvc: bambooMaterial(new THREE.CanvasTexture(ivory)), pvcIn: new THREE.MeshStandardMaterial({ color: 0x3a2410, roughness: 0.7 }) }; dark.pvc.roughness = 0.34; dark.pvc.clearcoat = 0.5;
  controls = new OrbitControls(camera, renderer.domElement); controls.enableDamping = !calm.matches; controls.dampingFactor = 0.09; controls.enablePan = false; controls.minDistance = 3; controls.maxDistance = 40; controls.addEventListener("change", () => { need = true; }); controls.addEventListener("start", () => document.querySelectorAll("[data-v]").forEach((x) => x.setAttribute("aria-pressed", false)));
  build(st.kind); st.at = [...st.goal]; st.altAt = [...st.alt]; st.liftAt = st.lift; pose();
  let framed = false;
  const size = () => { const w = $("stage").clientWidth, h = $("stage").clientHeight; if (!w || !h) return; const first = !framed; framed = true; renderer.setSize(w, h, false); camera.aspect = w / h; camera.updateProjectionMatrix(); if (first || $("views").querySelector("[aria-pressed=true]")) frame(st.view); need = true; }; const ro = new ResizeObserver(size); ro.observe($("stage")); size(); show(); $("wait").remove();
  new IntersectionObserver((e) => { seen = e[0].isIntersecting; if (seen) need = true; }).observe($("stage"));
  document.addEventListener("visibilitychange", () => { if (!document.hidden && seen) need = true; });
  let last = performance.now(); renderer.domElement.addEventListener("webglcontextrestored", () => { scene.environment?.dispose(); scene.environment = studio(renderer); need = true; });
  const camR = new THREE.Vector3(), camU = new THREE.Vector3(), camF = new THREE.Vector3();
  renderer.setAnimationLoop((now) => {
    const dt = Math.max(0, Math.min(0.05, (now - last) / 1000)); last = now; if (!seen || document.hidden) return; let moved = false;
    const go = (at, goal, sec) => { const d = goal - at; if (!d || dt <= 0) return at; moved = true; const s = dt / sec; return Math.abs(d) <= s ? goal : at + Math.sign(d) * s; };
    for (let i = 0; i < 6; i++) st.at[i] = go(st.at[i], st.goal[i], 0.26); for (let i = 0; i < 3; i++) st.altAt[i] = go(st.altAt[i], st.alt[i], 0.45); st.liftAt = go(st.liftAt, st.lift, 0.5);
    if (moved) pose(); controls.update(); if (!need) return; need = false;
    // 빛은 보는 방향을 따라온다
    camera.updateMatrixWorld();
    const t = controls.target; camR.setFromMatrixColumn(camera.matrixWorld, 0); camU.setFromMatrixColumn(camera.matrixWorld, 1); camF.setFromMatrixColumn(camera.matrixWorld, 2);
    light.target.position.copy(t); light.position.copy(t).addScaledVector(camR, -3.6).addScaledVector(camU, 5).addScaledVector(camF, 4.2); rim.target.position.copy(t); rim.position.copy(t).addScaledVector(camR, 5).addScaledVector(camU, 2).addScaledVector(camF, -3); renderer.render(scene, camera); placeMarks();
  });
  window.__sg = { st, D, set, camera, controls, light, skin, redraw: () => { need = true; } };
}
start().catch((e) => { console.error(e); const w = $("wait"); if (w) { w.style.backgroundImage = "linear-gradient(#17352d99,#17352d99),url(img/hero.jpg)"; w.textContent = "이 기기에서는 3D 화면을 열지 못했습니다. 아래 내용은 그대로 볼 수 있습니다."; } });
