// 피부와 대나무 재질, 조명 (three.js r170). 공용 손 뷰어의 skin.js를 이 화면에 맞게 줄였다.
// 정점 값: ao(그늘, 1 = 트임), along(손목에서 팔꿈치 쪽 거리, 2mm 단위), press와 ring(지공에 눌려 핏기가 빠진 자리와 그 둘레)
import * as THREE from "three";

export const see = { value: 1 }; // 손의 진하기
const wrap = { value: new THREE.Vector3(0.36, 0.17, 0.11) };
const soft = THREE.ShaderChunk.shadowmap_pars_fragment.replace(/shadow = texture2DCompare\( shadowMap, shadowCoord\.xy, shadowCoord\.z \);/g, `{
    float turn = 6.2832 * fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715)))), sum = 0.0;
    for (int i = 0; i < 16; i++) { float r = sqrt((float(i) + 0.5) / 16.0), t = float(i) * 2.399963 + turn; sum += texture2DCompare(shadowMap, shadowCoord.xy + shadowRadius * r * vec2(cos(t), sin(t)), shadowCoord.z); }
    shadow = sum / 16.0; }`);

export function bambooMaterial(map) {
  map.colorSpace = THREE.SRGBColorSpace; map.wrapT = THREE.RepeatWrapping; map.anisotropy = 8;
  const m = new THREE.MeshPhysicalMaterial({ map, roughness: 0.42, clearcoat: 0.22, clearcoatRoughness: 0.3 });
  m.onBeforeCompile = (sh) => {
    sh.vertexShader = sh.vertexShader.replace("#include <common>", "#include <common>\n attribute float ao; varying float vAo;").replace("#include <begin_vertex>", "#include <begin_vertex>\n vAo = ao;");
    sh.fragmentShader = sh.fragmentShader.replace("#include <common>", "#include <common>\n varying float vAo;").replace("#include <shadowmap_pars_fragment>", soft)
      .replace("#include <aomap_fragment>", `#include <aomap_fragment>
        float open = clamp(vAo * 1.1, 0.0, 1.0); reflectedLight.indirectDiffuse *= mix(vec3(0.42, 0.26, 0.18), vec3(1.0), open); reflectedLight.indirectSpecular *= open * open; reflectedLight.directSpecular *= smoothstep(0.0, 0.5, open);`);
  };
  return m;
}
export function skinMaterial(map, normalMap, ortMap) {
  map.colorSpace = THREE.SRGBColorSpace;
  for (const t of [map, normalMap, ortMap]) { t.flipY = false; t.anisotropy = 8; }
  const m = new THREE.MeshPhysicalMaterial({ map, normalMap, normalScale: new THREE.Vector2(1, -1), roughness: 1, clearcoat: 0.12, clearcoatRoughness: 0.38, transparent: true });
  m.onBeforeCompile = (sh) => {
    const chunk = THREE.ShaderChunk;
    Object.assign(sh.uniforms, { uWrap: wrap, uSee: see, uOrt: { value: ortMap } });
    sh.vertexShader = sh.vertexShader.replace("#include <common>", "#include <common>\n attribute float ao, along, press, ring; varying float vAo, vAlong, vPress, vRing;").replace("#include <begin_vertex>", "#include <begin_vertex>\n vAo = ao; vAlong = along * 2.0; vPress = press; vRing = ring;");
    const direct = chunk.lights_physical_pars_fragment.replace(/reflectedLight\.directDiffuse \+= irradiance \* BRDF_Lambert\( material\.diffuseColor \);\s*\}/, `
      float nA = dot(geometryNormal, directLight.direction), nB = dot(gSoftN, directLight.direction);
      vec3 nl = vec3(mix(nA, nB, 0.92), mix(nA, nB, 0.55), mix(nA, nB, 0.12)), dw = clamp((nl + uWrap) / (1.0 + uWrap), 0.0, 1.0);
      reflectedLight.directDiffuse += dw * dw * (vec3(1.0) + 0.35 * uWrap) * directLight.color * BRDF_Lambert( material.diffuseColor );
    }`);
    sh.fragmentShader = sh.fragmentShader
      .replace("#include <common>", "#include <common>\n uniform vec3 uWrap; uniform float uSee; uniform sampler2D uOrt; varying float vAo, vAlong, vPress, vRing; vec3 gSoftN; vec3 gOrt;")
      .replace("#include <map_fragment>", "gOrt = texture2D(uOrt, vMapUv).rgb; diffuseColor.rgb = texture2D(map, vMapUv).rgb * mix(vec3(1.0), vec3(1.18, 1.25, 1.15), clamp(vPress, 0.0, 1.0)) * mix(vec3(1.0), vec3(1.03, 0.92, 0.92), clamp(vRing, 0.0, 1.0)); diffuseColor.a = uSee * (1.0 - smoothstep(206.0, 256.0, vAlong));")
      .replace("#include <roughnessmap_fragment>", "float roughnessFactor = clamp(gOrt.g, 0.2, 1.0);")
      .replace("#include <lights_physical_fragment>", `#include <lights_physical_fragment>
        float nail = step(vMapUv.x, 0.0655) * step(vMapUv.y, 0.321); material.clearcoat = mix(0.10, 0.60, nail); material.clearcoatRoughness = mix(0.40, 0.13, nail);`)
      .replace("#include <normal_fragment_maps>", `#include <normal_fragment_maps>
        vec3 eye = normalize(vViewPosition); normal = normalize(mix(normal, nonPerturbedNormal, 0.75 * (1.0 - smoothstep(0.1, 0.5, dot(nonPerturbedNormal, eye))))); normal = normalize(normal + eye * max(0.0, 0.1 - dot(normal, eye)));
        gSoftN = normalize(mix(nonPerturbedNormal, normal, 0.28));`)
      .replace("#include <lights_physical_pars_fragment>", direct).replace("#include <shadowmap_pars_fragment>", soft)
      .replace("#include <lights_fragment_begin>", chunk.lights_fragment_begin.replace(/directLight\.color \*= \( directLight\.visible && receiveShadow \) \? (getShadow\([^;]*\)) : 1\.0;/g, "directLight.color *= ( directLight.visible && receiveShadow ) ? pow( max( vec3( $1 ), vec3( 1e-5 ) ), vec3( 0.55, 0.95, 1.15 ) ) : vec3( 1.0 );"))
      .replace("#include <aomap_fragment>", `#include <aomap_fragment>
        float occ = clamp(vAo * 1.18, 0.0, 1.0) * mix(1.0, gOrt.r, 0.8); vec3 shade = pow(max(vec3(occ), vec3(1e-5)), vec3(0.72, 1.0, 1.16)); float gloss = clamp(occ * occ * 1.1, 0.0, 1.0);
        reflectedLight.indirectDiffuse *= shade; reflectedLight.directDiffuse *= mix(vec3(1.0), shade, 0.35); reflectedLight.indirectSpecular *= gloss; reflectedLight.directSpecular *= mix(1.0, gloss, 0.5);
        clearcoatSpecularIndirect *= gloss; clearcoatSpecularDirect *= mix(1.0, gloss, 0.5);`);
  };
  return m;
}
// 위는 밝고 아래는 어두운 방
export function studio(renderer) {
  const s = new THREE.Scene(), pm = new THREE.PMREMGenerator(renderer), c = document.createElement("canvas"); c.width = 4; c.height = 256;
  const x = c.getContext("2d"), g = x.createLinearGradient(0, 0, 0, 256);
  for (const [p, v] of [[0, "#eef1ee"], [0.25, "#c4cbc6"], [0.45, "#87918b"], [0.6, "#5e6259"], [0.8, "#83796a"], [1, "#958672"]]) g.addColorStop(p, v);
  x.fillStyle = g; x.fillRect(0, 0, 4, 256); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
  const temp = [];
  const domeGeo = new THREE.SphereGeometry(20, 32, 32), domeMat = new THREE.MeshBasicMaterial({ map: t, side: THREE.BackSide });
  temp.push(domeGeo, domeMat); s.add(new THREE.Mesh(domeGeo, domeMat));
  const panel = (w, h, color, k, at) => { const geo = new THREE.PlaneGeometry(w, h), mat = new THREE.MeshBasicMaterial({ color: new THREE.Color(color).multiplyScalar(k), side: THREE.DoubleSide }), p = new THREE.Mesh(geo, mat); temp.push(geo, mat); p.position.set(...at); p.lookAt(0, 0, 0); s.add(p); };
  panel(7, 6, 0xfff4e8, 4.6, [-6, 7, 6]); panel(3, 7, 0xe9f2ee, 2.0, [9, 3, 2]); panel(9, 3, 0xffffff, 1.8, [1, 8, -6]);
  const rt = pm.fromScene(s, 0.02); pm.dispose(); t.dispose(); for (const o of temp) o.dispose(); return rt.texture;
}
