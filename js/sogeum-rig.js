// 소금 양손 GLB의 손가락을 지공 여섯 개로 움직이는 도우미 (three.js)
//
//   const gltf = await new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).loadAsync("Sogeum_Trad_Hands_web.glb");
//   const rig = new SogeumRig(gltf);
//   rig.play("111000");              // 1공부터 6공까지. 1 막음, 0 엶
//   rig.play("청황", "당악계");       // 음 이름으로도 고른다
//   rig.update(dt);                  // 화면을 그릴 때마다 부른다. dt는 초
//
import { Quaternion } from "three";

const ease = (u) => u * u * (3 - 2 * u);

export class SogeumRig {
  constructor(gltf) {
    const data = gltf?.scene?.userData?.sogeum, find = (name) => gltf.scene.getObjectByName(name);
    if (!data || !data.rig || !data.rig.fingers) throw new Error("소금 리깅 정보가 없는 GLB입니다");
    this.notes = data.notes || [];     // 44음. id, system(향악계·당악계), name, written, sounding, midi, blow(평취·역취), fingering
    this.seconds = 0.14;               // 손가락 하나가 다 들리는 데 걸리는 시간
    this.lift = [0, 0, 0, 0, 0, 0];    // 지공마다 손가락을 든 정도. 0 막음, 1 엶
    this.goal = [0, 0, 0, 0, 0, 0];
    const quat = (a) => new Quaternion(a[0], a[1], a[2], a[3]), meshes = (hand) => [`${hand}_Skin`, `${hand}_Nails`].map(find).filter((m) => m && m.morphTargetDictionary);
    this.fingers = Object.entries(data.rig.fingers).map(([hole, f]) => ({
      hole: hole - 1, until: f.release_until, morphs: f.morphs, meshes: meshes(f.hand),
      joints: Object.entries(f.joints).map(([name, q]) => ({ node: find(name), closed: quat(q.closed), open: quat(q.open) })),
    }));
    this.pairs = (data.rig.pairs || []).map((p) => ({ holes: p.holes.map((h) => h - 1), morph: p.morph, meshes: meshes(p.mesh[0]) }));
    this.pose();
  }

  // 음 이름, 번호(H01, D24), 여섯 자리 운지 가운데 하나로 음을 찾는다
  find(key, system) {
    return this.notes.find((n) => (n.id === key || n.name === key || n.fingering === key) && (!system || n.system === system));
  }

  // 고른 운지로 손가락을 보낸다. now가 참이면 바로 바꾼다
  play(key, system, now = false) {
    const code = typeof key === "string" && /^[01]{6}$/.test(key) ? key : this.find(key, system)?.fingering;
    if (!code) throw new Error(`소금 운지표에 없는 음입니다: ${key}`);
    this.goal = [...code].map((c) => 1 - c);
    if (now) { this.lift = [...this.goal]; this.pose(); }
    return code;
  }

  // 손가락을 dt초만큼 옮긴다. 움직였으면 참을 돌려준다
  update(dt) {
    if (!(dt > 0)) return false;
    let moved = false;
    const step = this.seconds > 0 ? dt / this.seconds : Infinity;
    this.lift = this.lift.map((at, i) => {
      const d = this.goal[i] - at;
      if (!d) return at;
      moved = true;
      return Math.abs(d) <= step ? this.goal[i] : at + Math.sign(d) * step;
    });
    if (moved) this.pose();
    return moved;
  }

  // 지금 든 정도를 뼈와 모양에 넣는다
  pose() {
    const at = this.lift.map(ease), set = (m, name, value) => { const i = m.morphTargetDictionary[name]; if (i !== undefined) m.morphTargetInfluences[i] = value; };
    for (const f of this.fingers) {
      const t = at[f.hole];
      for (const j of f.joints) j.node.quaternion.slerpQuaternions(j.closed, j.open, t);
      for (const m of f.meshes) { set(m, f.morphs.release, Math.min(1, t / f.until)); set(m, f.morphs.open, t); }
    }
    for (const p of this.pairs) for (const m of p.meshes) set(m, p.morph, at[p.holes[0]] * at[p.holes[1]]);
  }
}
