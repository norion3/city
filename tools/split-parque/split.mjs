// kc-parque.glb を「地面ベース」と「アトラクション単位のクラスタ」に分割する。
// 元モデルは Blender の join で 1 メッシュ化されているが、頂点アイランド
// (位置共有コンポーネント) と AABB 近接クラスタで意味のある単位に戻す。
import { readFileSync, writeFileSync } from 'fs';

const SRC = '/home/hatch/workspace/city-prototype/assets/buildings/kc-parque.glb';
const OUTDIR = '/home/hatch/workspace/city-prototype/assets/buildings';
const buf = readFileSync(SRC);
const jsonLen = buf.readUInt32LE(12);
const gltf = JSON.parse(buf.subarray(20, 20 + jsonLen).toString('utf8'));
const binOff = 20 + jsonLen + 8;

function accArr(accIdx) {
  const acc = gltf.accessors[accIdx];
  const bv = gltf.bufferViews[acc.bufferView];
  const start = binOff + (bv.byteOffset || 0) + (acc.byteOffset || 0);
  const comp = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4 }[acc.type];
  const el = { 5120: 1, 5121: 1, 5122: 2, 5123: 2, 5125: 4, 5126: 4 }[acc.componentType];
  const stride = bv.byteStride || el * comp;
  const out = new Float32Array(acc.count * comp);
  for (let i = 0; i < acc.count; i++) for (let c = 0; c < comp; c++) {
    const off = start + i * stride + c * el;
    if (acc.componentType === 5126) out[i * comp + c] = buf.readFloatLE(off);
    else if (acc.componentType === 5123) out[i * comp + c] = buf.readUInt16LE(off);
    else if (acc.componentType === 5125) out[i * comp + c] = buf.readUInt32LE(off);
    else if (acc.componentType === 5121) out[i * comp + c] = buf.readUInt8(off);
  }
  return out;
}
function nodeMat(n) {
  const t = n.translation || [0, 0, 0], q = n.rotation || [0, 0, 0, 1], s = n.scale || [1, 1, 1];
  const [x, y, z, w] = q;
  const R = [1 - 2 * (y * y + z * z), 2 * (x * y + z * w), 2 * (x * z - y * w),
             2 * (x * y - z * w), 1 - 2 * (x * x + z * z), 2 * (y * z + x * w),
             2 * (x * z + y * w), 2 * (y * z - x * w), 1 - 2 * (x * x + y * y)];
  return { R, t, s };
}
function xform(m, v, isN) {
  const p = [v[0] * m.s[0], v[1] * m.s[1], v[2] * m.s[2]];
  const r = [
    m.R[0] * p[0] + m.R[1] * p[1] + m.R[2] * p[2],
    m.R[3] * p[0] + m.R[4] * p[1] + m.R[5] * p[2],
    m.R[6] * p[0] + m.R[7] * p[1] + m.R[8] * p[2],
  ];
  return isN ? r : [r[0] + m.t[0], r[1] + m.t[1], r[2] + m.t[2]];
}
// ---- collect triangles (model space) ----
const tris = [];
for (const node of gltf.nodes) {
  if (node.mesh === undefined) continue;
  const m = nodeMat(node);
  const mesh = gltf.meshes[node.mesh];
  for (const prim of mesh.primitives) {
    const pos = accArr(prim.attributes.POSITION);
    const nor = accArr(prim.attributes.NORMAL);
    const idx = accArr(prim.indices);
    for (let t = 0; t < idx.length; t += 3) {
      const P = [], N = [];
      for (let k = 0; k < 3; k++) {
        const vi = idx[t + k];
        P.push(xform(m, [pos[vi * 3], pos[vi * 3 + 1], pos[vi * 3 + 2]], false));
        N.push(xform(m, [nor[vi * 3], nor[vi * 3 + 1], nor[vi * 3 + 2]], true));
      }
      tris.push({ mat: prim.material, P, N });
    }
  }
}
console.log('triangles:', tris.length);
// ---- connected components by shared quantized position ----
const parent = tris.map((_, i) => i);
const find = a => { while (parent[a] !== a) { parent[a] = parent[parent[a]]; a = parent[a]; } return a; };
const union = (a, b) => { const ra = find(a), rb = find(b); if (ra !== rb) parent[ra] = rb; };
const vmap = new Map();
const keyOf = v => `${Math.round(v[0] * 200)},${Math.round(v[1] * 200)},${Math.round(v[2] * 200)}`;
tris.forEach((t, i) => { for (const v of t.P) { const k = keyOf(v); if (vmap.has(k)) union(i, vmap.get(k)); else vmap.set(k, i); } });
function bboxOf(list) {
  const mn = [1e9, 1e9, 1e9], mx = [-1e9, -1e9, -1e9];
  for (const t of list) for (const v of t.P) for (let a = 0; a < 3; a++) { mn[a] = Math.min(mn[a], v[a]); mx[a] = Math.max(mx[a], v[a]); }
  return { mn, mx };
}
const compMap = new Map();
tris.forEach((t, i) => { const r = find(i); if (!compMap.has(r)) compMap.set(r, []); compMap.get(r).push(t); });
let comps = [...compMap.values()].map(list => ({ tris: list, bb: bboxOf(list) }));
console.log('components:', comps.length);
// ---- ground classification: slab + flat patches + north fence bars -> base ----
const isGround = c => (c.bb.mx[1] <= 0.10 && (c.bb.mx[1] - c.bb.mn[1]) <= 0.03) || c.tris.length === 44;
const isFence = c => Math.abs(c.bb.mn[2] + 2.92) < 0.06 && (c.bb.mx[1] - c.bb.mn[1]) <= 0.17 && c.bb.mn[1] <= 0.09;
const groundComps = comps.filter(c => isGround(c) || isFence(c));
let rest = comps.filter(c => !isGround(c) && !isFence(c));
console.log('ground comps:', groundComps.length, 'tris', groundComps.reduce((a, c) => a + c.tris.length, 0));
// ---- rule-based clusters (model-space XZ centers measured from components) ----
function take(pred, name, clusters) {
  const mine = [], keep = [];
  for (const c of rest) (pred(c) ? mine : keep).push(c);
  rest = keep;
  if (mine.length) clusters.push({ name, tris: mine.flatMap(c => c.tris) });
  return mine.length;
}
const ctr = c => [(c.bb.mn[0] + c.bb.mx[0]) / 2, (c.bb.mn[2] + c.bb.mx[2]) / 2];
const near = (c, x, z, r) => { const [cx, cz] = ctr(c); return Math.hypot(cx - x, cz - z) <= r; };
const clusters = [];
take(c => near(c, 1.45, 1.52, 1.32), 'pqWheel', clusters);
take(c => near(c, -1.55, 1.35, 1.05), 'pqCarousel', clusters);
for (const bx of [-0.95, -1.65, -2.35]) take(c => { const [cx, cz] = ctr(c); return Math.abs(cx - bx) <= 0.42 && cz >= -1.65 && cz <= -0.75; }, 'pqStall' + Math.round(-bx * 100), clusters);
take(c => near(c, -1.00, -2.45, 0.58), 'pqTicket', clusters);
take(c => ctr(c)[1] <= -0.85, 'pqCoaster', clusters);
rest.forEach((c, i) => clusters.push({ name: 'pqPiece' + i, tris: c.tris }));
for (const cl of clusters) { cl.bb = bboxOf(cl.tris); console.log(cl.name, 'tris', cl.tris.length, 'size', cl.bb.mx.map((v, a) => (v - cl.bb.mn[a]).toFixed(2)).join('x'), 'y', cl.bb.mn[1].toFixed(2), '..', cl.bb.mx[1].toFixed(2)); }
// ---- GLB writer ----
function writeGlb(triList, center, path) {
  const matsUsed = [...new Set(triList.map(t => t.mat))].sort((a, b) => a - b);
  const matRemap = new Map(matsUsed.map((m, i) => [m, i]));
  const chunks = []; let binLen = 0;
  const prims = [];
  const views = [], accessors = [];
  function pushView(arr, target) {
    while (binLen % 4) { chunks.push(Buffer.alloc(1)); binLen++; }
    const off = binLen;
    chunks.push(arr); binLen += arr.length;
    views.push({ buffer: 0, byteOffset: off, byteLength: arr.length, target });
    return views.length - 1;
  }
  for (const m of matsUsed) {
    const ts = triList.filter(t => t.mat === m);
    const nv = ts.length * 3;
    const P = new Float32Array(nv * 3), N = new Float32Array(nv * 3);
    const I = new Uint32Array(nv);
    const mn = [1e9, 1e9, 1e9], mx = [-1e9, -1e9, -1e9];
    ts.forEach((t, ti) => {
      for (let k = 0; k < 3; k++) {
        const vi = ti * 3 + k;
        const p = [t.P[k][0] - center[0], t.P[k][1], t.P[k][2] - center[2]];
        P.set(p, vi * 3); N.set(t.N[k], vi * 3); I[vi] = vi;
        for (let a = 0; a < 3; a++) { mn[a] = Math.min(mn[a], p[a]); mx[a] = Math.max(mx[a], p[a]); }
      }
    });
    const pv = pushView(Buffer.from(P.buffer), 34962);
    accessors.push({ bufferView: pv, componentType: 5126, count: nv, type: 'VEC3', min: mn, max: mx });
    const nvv = pushView(Buffer.from(N.buffer), 34962);
    accessors.push({ bufferView: nvv, componentType: 5126, count: nv, type: 'VEC3' });
    const iv = pushView(Buffer.from(I.buffer), 34963);
    accessors.push({ bufferView: iv, componentType: 5125, count: nv, type: 'SCALAR' });
    prims.push({ attributes: { POSITION: accessors.length - 3, NORMAL: accessors.length - 2 }, indices: accessors.length - 1, material: matRemap.get(m) });
  }
  while (binLen % 4) { chunks.push(Buffer.alloc(1)); binLen++; }
  const bin = Buffer.concat(chunks);
  const json = {
    asset: { version: '2.0', generator: 'city split-parque' },
    scene: 0, scenes: [{ nodes: [0] }], nodes: [{ mesh: 0, name: 'part' }],
    meshes: [{ primitives: prims }],
    materials: matsUsed.map(m => gltf.materials[m]),
    buffers: [{ byteLength: bin.length }],
    bufferViews: views, accessors,
  };
  let jb = Buffer.from(JSON.stringify(json), 'utf8');
  while (jb.length % 4) jb = Buffer.concat([jb, Buffer.from(' ')]);
  const head = Buffer.alloc(12); head.writeUInt32LE(0x46546C67, 0); head.writeUInt32LE(2, 4); head.writeUInt32LE(12 + 8 + jb.length + 8 + bin.length, 8);
  const jh = Buffer.alloc(8); jh.writeUInt32LE(jb.length, 0); jh.writeUInt32LE(0x4E4F534A, 4);
  const bh = Buffer.alloc(8); bh.writeUInt32LE(bin.length, 0); bh.writeUInt32LE(0x004E4942, 4);
  writeFileSync(path, Buffer.concat([head, jh, jb, bh, bin]));
  return bin.length + jb.length;
}
// base: keep original coordinates (placed at park center as before)
const groundTris = groundComps.flatMap(c => c.tris);
writeGlb(groundTris, [0, 0, 0], `${OUTDIR}/parque-base.glb`);
console.log('wrote parque-base.glb tris', groundTris.length);
const table = [];
for (const cl of clusters) {
  const cx = (cl.bb.mn[0] + cl.bb.mx[0]) / 2, cz = (cl.bb.mn[2] + cl.bb.mx[2]) / 2;
  writeGlb(cl.tris, [cx, 0, cz], `${OUTDIR}/parque-${cl.name}.glb`);
  table.push({ key: cl.name, tris: cl.tris.length, cx: +cx.toFixed(3), cz: +cz.toFixed(3),
    sx: +(cl.bb.mx[0] - cl.bb.mn[0]).toFixed(2), sz: +(cl.bb.mx[2] - cl.bb.mn[2]).toFixed(2),
    h: +cl.bb.mx[1].toFixed(2), y0: +cl.bb.mn[1].toFixed(2) });
}
console.log(JSON.stringify(table));
