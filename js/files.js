// '전통 소금 GLB' 단락: 앱용 파일을 열고 음을 차례로 짚는다. 여는 코드는 누를 때 받는다
const $ = (id) => document.getElementById(id), calm = matchMedia("(prefers-reduced-motion:reduce)");
let view, at = 0, timer = 0;
function go(i, now = calm.matches) {
  const l = view.rig.notes; at = (i + l.length) % l.length; const n = l[at]; view.rig.play(n.id, undefined, now); view.redraw();
  const box = $("gnow");
  let nameEl = $("gname"), infoEl = $("ginfo");
  if (!nameEl || !infoEl) {
    nameEl = document.createElement("b"); nameEl.id = "gname";
    infoEl = document.createElement("span"); infoEl.id = "ginfo";
    box.replaceChildren(nameEl, infoEl);
  }
  nameEl.textContent = n.name;
  infoEl.textContent = `${n.written} · ${n.blow} · ${n.system}`;
}
function play(system) {
  clearInterval(timer); timer = 0;
  $("gnow").setAttribute("aria-live", system ? "off" : "polite");
  document.querySelectorAll("#gbar [aria-pressed]").forEach((b) => { const on = b.dataset.g === system; b.setAttribute("aria-pressed", on); b.textContent = on ? "멈추기" : `${b.dataset.g} 차례로`; });
  if (!system) return;
  const l = view.rig.notes.flatMap((n, i) => (n.system === system ? [i] : [])); let k = 0; go(l[0]); timer = setInterval(() => { if (!view.isSeen()) return; k = (k + 1) % l.length; go(l[k]); }, 900);
}
$("gbar").addEventListener("click", (e) => {
  const b = e.target.closest("button"); if (!b) return; const g = b.dataset.g;
  if (g === "+" || g === "-") { play(null); go(at + (g === "+" ? 1 : -1)); } else play(b.getAttribute("aria-pressed") === "true" ? null : g);
});
$("gopen").addEventListener("click", async () => {
  const b = $("gopen"); b.disabled = true; b.textContent = "여는 중";
  try {
    const { openGlb } = await import("./glb.js");
    view = await openGlb($("gstage"), { calm: calm.matches, progress: (p) => { b.textContent = `여는 중 ${Math.round(p * 100)}%`; } });
    b.remove(); $("gstage").classList.add("live"); $("gbar").hidden = false; $("gbar").querySelector("button").focus({ preventScroll: true }); go(0, true); window.__glb = view;
  } catch (e) { console.error(e); b.disabled = false; b.textContent = "열지 못했습니다. 다시 눌러 주세요"; }
});
