// 앱 전체가 함께 쓰는 소리 창구. 음 고르기(app.js)와 GLB 화면(files.js)이 엔진 하나를 같이 쓴다.
// 소리는 sogeum-engine.js가 그 자리에서 만든다. 녹음 파일은 쓰지 않는다.
import { SogeumSound } from "./sogeum-sound.js";

const KEY = "sogeum-sound-on";
let on = true; try { on = localStorage.getItem(KEY) !== "0"; } catch { /* 저장이 막힌 화면 */ }
let engine = null, ticket = 0, owner = null, broken = false;

function paint() {
  document.querySelectorAll("[data-snd]").forEach((b) => {
    b.setAttribute("aria-pressed", on && !broken); b.disabled = broken;
    b.textContent = broken ? "소리를 낼 수 없음" : on ? "소리 켬" : "소리 끔";
  });
}

// 소리가 나는 상태인지. 화면 밖으로 스크롤해도 들리므로, 그동안에도 음계를 이어 갈지 정할 때 쓴다
export const audible = () => on && !broken;

// 음계를 넘기던 쪽이 둘이면 서로 겹치므로, 새로 소리를 내는 쪽이 앞의 것을 멈춘다
export function claim(stop) { if (owner && owner !== stop) owner(); owner = stop; }

// 예약한 음까지 지우고 조용히 한다
export function hush() { ticket++; engine?.stop(); }

// 음을 낸다. list는 { midi, fingering }의 목록이며, 둘이면 dur를 반씩 나누어 이어 분다.
// delay는 손가락이 지공에 닿기를 기다리는 시간(초). 처음 한 번은 누르는 동작 안에서 불려야 소리가 켜진다
export function sound(list, { delay = 0, dur = 1.5 } = {}) {
  if (!on || broken || !list.length) return;
  const asked = performance.now(), mine = ++ticket;
  engine ||= new SogeumSound();
  engine.init().then(() => {
    if (mine !== ticket || !on) return; // 그 사이에 다른 음을 눌렀거나 멈췄다
    engine.stop();
    const t = engine.now + Math.max(0, delay - (performance.now() - asked) / 1000), each = dur / list.length;
    list.forEach((n, i) => engine.noteOn(n, { when: t + i * each, artic: i ? "legato" : "tongue" }));
    engine.noteOff({ when: t + dur });
    window.__voice = { engine, last: { at: t, dur, midi: list.map((n) => n.midi), count: (window.__voice?.last.count || 0) + 1 } };
  }).catch((e) => { console.error(e); broken = true; paint(); });
}

document.addEventListener("click", (e) => {
  if (!e.target.closest("[data-snd]")) return;
  on = !on; try { localStorage.setItem(KEY, on ? "1" : "0"); } catch { /* 저장이 막힌 화면 */ }
  if (on) { engine ||= new SogeumSound(); engine.init().catch((err) => { console.error(err); broken = true; paint(); }); } else hush();
  paint();
});
paint();
