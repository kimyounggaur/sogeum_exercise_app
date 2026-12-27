// 성긴 손을 화면에서 한 번 더 나눈다(Loop 방식). 받는 파일은 그대로 두고 윤곽의 각을 없앤다.
// 자리가 같은 정점(그림의 이음새)을 하나로 보고 이웃을 찾은 뒤, 새 정점마다 어떤 정점을 얼마씩 섞을지 적어 둔다
export function subdivide(pos, index) {
  const n = pos.length / 3, weld = new Int32Array(n), seen = new Map();
  for (let i = 0; i < n; i++) { const k = `${pos[i * 3]},${pos[i * 3 + 1]},${pos[i * 3 + 2]}`; if (!seen.has(k)) seen.set(k, i); weld[i] = seen.get(k); }
  const edge = new Map(), key = (a, b) => (a < b ? a * 65536 + b : b * 65536 + a);
  for (let t = 0; t < index.length; t += 3) for (let c = 0; c < 3; c++) { const a = weld[index[t + c]], b = weld[index[t + (c + 1) % 3]], o = weld[index[t + (c + 2) % 3]]; if (a === b) continue; const k = key(a, b); let e = edge.get(k); if (!e) edge.set(k, e = { a, b, o: [] }); e.o.push(o); }
  const near = new Map(), rim = new Set(), add = (a, b) => { let s = near.get(a); if (!s) near.set(a, s = []); s.push(b); };
  for (const e of edge.values()) { add(e.a, e.b); add(e.b, e.a); if (e.o.length !== 2) { rim.add(e.a); rim.add(e.b); } }
  const start = [0], from = [], much = [], push = (l) => { for (const [i, w] of l) { from.push(i); much.push(w); } start.push(from.length); };
  for (let i = 0; i < n; i++) { const w = weld[i], s = near.get(w); if (!s || rim.has(w)) { push([[i, 1]]); continue; } const m = s.length, b = m > 3 ? 3 / (8 * m) : 3 / 16; push([[w, 1 - m * b], ...s.map((j) => [j, b])]); }
  const made = new Map(), pair = []; let count = n;
  const mid = (i, j) => { const k = key(i, j); if (made.has(k)) return made.get(k); const e = edge.get(key(weld[i], weld[j])); push(e && e.o.length === 2 ? [[weld[i], 0.375], [weld[j], 0.375], [e.o[0], 0.125], [e.o[1], 0.125]] : [[i, 0.5], [j, 0.5]]); pair.push(i, j); made.set(k, count); return count++; };
  const out = new Uint32Array(index.length * 4); let o = 0;
  for (let t = 0; t < index.length; t += 3) { const [a, b, c] = [index[t], index[t + 1], index[t + 2]], ab = mid(a, b), bc = mid(b, c), ca = mid(c, a); out.set([a, ab, ca, ab, b, bc, ca, bc, c, ab, bc, ca], o); o += 12; }
  const S = Uint32Array.from(start), F = Uint16Array.from(from), W = Float32Array.from(much);
  return { count, index: out, n,
    // 자리처럼 이웃을 섞어 매끈하게
    smooth(src, dst, size) { for (let v = 0, q = 0; v < count; v++, q += size) for (let c = 0; c < size; c++) { let s = 0; for (let k = S[v]; k < S[v + 1]; k++) s += src[F[k] * size + c] * W[k]; dst[q + c] = s; } },
    // 자리: 매끈한 자리로 옮기되 노멀 방향으로만 움직인다. 옆으로 밀리면 피부결이 물결친다
    round(src, nor, dst) {
      for (let v = 0; v < count; v++) {
        let x = 0, y = 0, z = 0; for (let k = S[v]; k < S[v + 1]; k++) { const f = F[k] * 3, w = W[k]; x += src[f] * w; y += src[f + 1] * w; z += src[f + 2] * w; }
        const q = v * 3; let a = q, b = q; if (v >= n) { a = pair[(v - n) * 2] * 3; b = pair[(v - n) * 2 + 1] * 3; }
        const X = (src[a] + src[b]) / 2, Y = (src[a + 1] + src[b + 1]) / 2, Z = (src[a + 2] + src[b + 2]) / 2, i = nor[q], j = nor[q + 1], l = nor[q + 2], d = ((x - X) * i + (y - Y) * j + (z - Z) * l) / (i * i + j * j + l * l || 1);
        dst[q] = X + i * d; dst[q + 1] = Y + j * d; dst[q + 2] = Z + l * d;
      } },
    // 그림 좌표나 노멀처럼 제 값을 지키고 사이만 잇는다
    keep(src, dst, size) { dst.set(src.subarray ? src.subarray(0, n * size) : src); for (let k = 0; k < pair.length; k += 2) { const v = (n + k / 2) * size; for (let c = 0; c < size; c++) dst[v + c] = (src[pair[k] * size + c] + src[pair[k + 1] * size + c]) / 2; } } };
}
