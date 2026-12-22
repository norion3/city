import { readFileSync } from 'fs';
const buf = readFileSync('/home/hatch/workspace/city-prototype/assets/buildings/kc-parque.glb');
const jsonLen = buf.readUInt32LE(12);
const gltf = JSON.parse(buf.subarray(20, 20 + jsonLen).toString('utf8'));
const binOff = 20 + jsonLen + 8;
function accArr(accIdx) {
  const acc = gltf.accessors[accIdx]; const bv = gltf.bufferViews[acc.bufferView];
  const start = binOff + (bv.byteOffset || 0) + (acc.byteOffset || 0);
  const comp = { SCALAR: 1, VEC3: 3 }[acc.type]; const el = { 5123: 2, 5125: 4, 5126: 4 }[acc.componentType];
  const stride = bv.byteStride || el * comp; const out = new Float32Array(acc.count * comp);
  for (let i = 0; i < acc.count; i++) for (let c = 0; c < comp; c++) { const off = start + i * stride + c * el;
    out[i*comp+c] = acc.componentType === 5126 ? buf.readFloatLE(off) : acc.componentType === 5123 ? buf.readUInt16LE(off) : buf.readUInt32LE(off); }
  return out;
}
function nodeMat(n) { const t = n.translation || [0,0,0], q = n.rotation || [0,0,0,1], s = n.scale || [1,1,1];
  const [x,y,z,w] = q; const R = [1-2*(y*y+z*z), 2*(x*y+z*w), 2*(x*z-y*w), 2*(x*y-z*w), 1-2*(x*x+z*z), 2*(y*z+x*w), 2*(x*z+y*w), 2*(y*z-x*w), 1-2*(x*x+y*y)]; return { R, t, s }; }
function xf(m, v) { const p = [v[0]*m.s[0], v[1]*m.s[1], v[2]*m.s[2]]; return [m.R[0]*p[0]+m.R[1]*p[1]+m.R[2]*p[2]+m.t[0], m.R[3]*p[0]+m.R[4]*p[1]+m.R[5]*p[2]+m.t[1], m.R[6]*p[0]+m.R[7]*p[1]+m.R[8]*p[2]+m.t[2]]; }
const tris = [];
for (const node of gltf.nodes) { if (node.mesh === undefined) continue; const m = nodeMat(node); const mesh = gltf.meshes[node.mesh];
  for (const prim of mesh.primitives) { const pos = accArr(prim.attributes.POSITION); const idx = accArr(prim.indices);
    for (let t = 0; t < idx.length; t += 3) { const P = []; for (let k = 0; k < 3; k++) { const vi = idx[t+k]; P.push(xf(m, [pos[vi*3], pos[vi*3+1], pos[vi*3+2]])); } tris.push({ mat: prim.material, P }); } } }
const parent = tris.map((_, i) => i); const find = a => { while (parent[a] !== a) { parent[a] = parent[parent[a]]; a = parent[a]; } return a; };
const union = (a, b) => { const ra = find(a), rb = find(b); if (ra !== rb) parent[ra] = rb; };
const vmap = new Map(); const keyOf = v => `${Math.round(v[0]*200)},${Math.round(v[1]*200)},${Math.round(v[2]*200)}`;
tris.forEach((t, i) => { for (const v of t.P) { const k = keyOf(v); if (vmap.has(k)) union(i, vmap.get(k)); else vmap.set(k, i); } });
function bboxOf(list) { const mn = [1e9,1e9,1e9], mx = [-1e9,-1e9,-1e9]; for (const t of list) for (const v of t.P) for (let a = 0; a < 3; a++) { mn[a] = Math.min(mn[a], v[a]); mx[a] = Math.max(mx[a], v[a]); } return { mn, mx }; }
const compMap = new Map(); tris.forEach((t, i) => { const r = find(i); if (!compMap.has(r)) compMap.set(r, []); compMap.get(r).push(t); });
const comps = [...compMap.values()].map(list => ({ tris: list, bb: bboxOf(list) }));
comps.sort((a, b) => a.bb.mn[1] - b.bb.mn[1] || b.tris.length - a.tris.length);
for (const c of comps) console.log(`tris=${c.tris.length} y=${c.bb.mn[1].toFixed(2)}..${c.bb.mx[1].toFixed(2)} size=${c.bb.mx.map((v,a)=>(v-c.bb.mn[a]).toFixed(2)).join('x')} c=${c.bb.mn.map((v,a)=>((v+c.bb.mx[a])/2).toFixed(2)).join(',')}`);
