// 앱용 GLB(Sogeum_Trad_Hands_web.glb)를 그대로 연다. 파일은 단추를 누를 때 받는다
import * as THREE from "three";
import { OrbitControls } from "../vendor/OrbitControls.js";
import { GLTFLoader } from "../vendor/GLTFLoader.js";
import { MeshoptDecoder } from "../vendor/meshopt_decoder.module.js";
import { SogeumRig } from "./sogeum-rig.js";
import { studio } from "./skin.js";

const FILE = "glb/Sogeum_Trad_Hands_web.glb.txt", SIZE = 3720540; // 같은 파일을 글자(base64)로 바꾼 것
async function bytes(on) {
  const r = await fetch(FILE); if (!r.ok) throw new Error(`${FILE} ${r.status}`); const rd = r.body.getReader(), td = new TextDecoder(); let t = "";
  for (;;) { const { done, value } = await rd.read(); if (done) break; t += td.decode(value, { stream: true }); on?.(Math.min(1, t.length / SIZE)); }
  t += td.decode();
  const s = atob(t), b = new Uint8Array(s.length); for (let i = 0; i < s.length; i++) b[i] = s.charCodeAt(i); return b.buffer;
}

export async function openGlb(box, { progress, calm } = {}) {
  const buffer = await bytes(progress);
  const gltf = await new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).parseAsync(buffer, "");
  const rig = new SogeumRig(gltf);
  let renderer, scene;
  try {
    renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
    renderer.setPixelRatio(Math.min(2, devicePixelRatio)); renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 0.98; renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    scene = new THREE.Scene(); const camera = new THREE.PerspectiveCamera(20, 1, 0.02, 8); scene.environment = studio(renderer); scene.environmentIntensity = 0.6;
    const key = new THREE.DirectionalLight(0xfff1e2, 2.1), rim = new THREE.DirectionalLight(0xe8f1ff, 0.6); key.castShadow = true; key.shadow.mapSize.set(2048, 2048); key.shadow.bias = -0.0004; key.shadow.normalBias = 0.0012; Object.assign(key.shadow.camera, { left: -0.28, right: 0.28, top: 0.24, bottom: -0.24, near: 0.1, far: 1.6 }); scene.add(key, key.target, rim, rim.target);
    gltf.scene.traverse((o) => { if (o.isMesh) { o.castShadow = !/Nails|ArmEnd/.test(o.name); o.receiveShadow = true; o.frustumCulled = false; } }); scene.add(gltf.scene);
    const controls = new OrbitControls(camera, renderer.domElement); controls.enablePan = false; renderer.domElement.style.touchAction = "pan-y"; // 휴대폰에서 위아래로 밀면 화면이 넘어간다
    controls.enableDamping = !calm; controls.dampingFactor = 0.09; controls.minDistance = 0.3; controls.maxDistance = 2.4; controls.target.set(0.204, -0.022, 0.006);
    let need = true, seen = true, last = performance.now(), touched = false; controls.addEventListener("change", () => { need = true; }); controls.addEventListener("start", () => { touched = true; });
    const size = () => { const w = box.clientWidth, h = box.clientHeight; if (!w || !h) return; renderer.setSize(w, h, false); camera.aspect = w / h; camera.updateProjectionMatrix(); if (!touched) { const v = Math.tan(Math.PI / 18), d = Math.max(0.286 / 2 / (v * w / h), 0.19 / 2 / v); camera.position.set(0.424, 0.53, 0.7345).multiplyScalar(d).add(controls.target); controls.update(); } need = true; };
    box.prepend(renderer.domElement); new ResizeObserver(size).observe(box); size(); new IntersectionObserver((e) => { seen = e[0].isIntersecting; if (seen) need = true; }).observe(box);
    document.addEventListener("visibilitychange", () => { if (!document.hidden && seen) need = true; });
    renderer.domElement.addEventListener("webglcontextrestored", () => { scene.environment?.dispose(); scene.environment = studio(renderer); need = true; });
    const r = new THREE.Vector3(), u = new THREE.Vector3(), f = new THREE.Vector3(), t = controls.target;
    renderer.setAnimationLoop((now) => {
      const dt = Math.max(0, Math.min(0.05, (now - last) / 1000)); last = now; if (!seen || document.hidden) return; if (rig.update(dt)) need = true; controls.update(); if (!need) return; need = false;
      camera.updateMatrixWorld(); r.setFromMatrixColumn(camera.matrixWorld, 0); u.setFromMatrixColumn(camera.matrixWorld, 1); f.setFromMatrixColumn(camera.matrixWorld, 2);
      key.target.position.copy(t); key.position.copy(t).addScaledVector(r, -0.36).addScaledVector(u, 0.5).addScaledVector(f, 0.42); rim.target.position.copy(t); rim.position.copy(t).addScaledVector(r, 0.5).addScaledVector(u, 0.2).addScaledVector(f, -0.3); renderer.render(scene, camera);
    });
    return { rig, renderer, scene, camera, controls, redraw: () => { need = true; }, isSeen: () => seen && !document.hidden };
  } catch (e) {
    scene?.environment?.dispose();
    renderer?.dispose();
    throw e;
  }
}
