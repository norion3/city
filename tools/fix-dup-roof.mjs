// 屋上面の重複ポリゴン (同一高さ・同一範囲に2マテリアルの上面が重なり
// z-fighting でノイズになる) を除去する。keepMat の上面範囲に含まれる
// dropMat の上面三角形をインデックスから落とすだけの最小手術。
// usage: node fix-dup-roof.mjs <glb> <dropMat> <keepMat> <y>
import { readFileSync, writeFileSync } from 'fs';
const [path, dropMat, keepMat, yArg] = process.argv.slice(2);
const Y = parseFloat(yArg), TOL = 0.012;
const buf = readFileSync(path);
const jsonLen = buf.readUInt32LE(12);
const gltf = JSON.parse(buf.subarray(20, 20 + jsonLen).toString('utf8'));
const binOff = 20 + jsonLen + 8;
const bin = buf.subarray(binOff, binOff + gltf.buffers[0].byteLength);
function accArr(ai) {
  const a = gltf.accessors[ai]; const bv = gltf.bufferViews[a.bufferView];
  const s = (bv.byteOffset || 0) + (a.byteOffset || 0);
  const comp = { SCALAR: 1, VEC3: 3 }[a.type]; const el = { 5123: 2, 5125: 4, 5126: 4 }[a.componentType];
  const st = bv.byteStride || el * comp; const o = new Float32Array(a.count * comp);
  for (let i = 0; i < a.count; i++) for (let c = 0; c < comp; c++) { const off = s + i * st + c * el; o[i * comp + c] = a.componentType === 5126 ? bin.readFloatLE(off) : a.componentType === 5123 ? bin.readUInt16LE(off) : bin.readUInt32LE(off); }
  return o;
}
// keepMat up-tris bbox at level Y
const kb = { mn: [1e9, 1e9], mx: [-1e9, -1e9] };
const primData = [];
for (const mesh of gltf.meshes) for (const prim of mesh.primitives) {
  const pos = accArr(prim.attributes.POSITION), nor = accArr(prim.attributes.NORMAL), idx = accArr(prim.indices);
  primData.push({ prim, pos, nor, idx });
  if (gltf.materials[prim.material].name !== keepMat) continue;
  for (let t = 0; t < idx.length; t += 3) {
    const c = [0, 1, 2].map(k => idx[t + k]);
    const ny = (nor[c[0]*3+1] + nor[c[1]*3+1] + nor[c[2]*3+1]) / 3; if (ny < 0.99) continue;
    const cy = (pos[c[0]*3+1] + pos[c[1]*3+1] + pos[c[2]*3+1]) / 3; if (Math.abs(cy - Y) > TOL) continue;
    for (const vi of c) { kb.mn[0] = Math.min(kb.mn[0], pos[vi*3]); kb.mx[0] = Math.max(kb.mx[0], pos[vi*3]); kb.mn[1] = Math.min(kb.mn[1], pos[vi*3+2]); kb.mx[1] = Math.max(kb.mx[1], pos[vi*3+2]); }
  }
}
console.log('keep bbox', kb);
// rebuild: replace index data for dropMat prims
const newIndexData = new Map(); // accessorIdx -> Uint32Array
let dropped = 0;
for (const { prim, pos, nor, idx } of primData) {
  if (gltf.materials[prim.material].name !== dropMat) continue;
  const keep = [];
  for (let t = 0; t < idx.length; t += 3) {
    const c = [0, 1, 2].map(k => idx[t + k]);
    const ny = (nor[c[0]*3+1] + nor[c[1]*3+1] + nor[c[2]*3+1]) / 3;
    const cy = (pos[c[0]*3+1] + pos[c[1]*3+1] + pos[c[2]*3+1]) / 3;
    const cx = (pos[c[0]*3] + pos[c[1]*3] + pos[c[2]*3]) / 3, cz = (pos[c[0]*3+2] + pos[c[1]*3+2] + pos[c[2]*3+2]) / 3;
    const drop = ny > 0.99 && Math.abs(cy - Y) <= TOL && cx >= kb.mn[0] - 0.01 && cx <= kb.mx[0] + 0.01 && cz >= kb.mn[1] - 0.01 && cz <= kb.mx[1] + 0.01;
    if (drop) dropped++; else keep.push(c[0], c[1], c[2]);
  }
  newIndexData.set(prim.indices, new Uint32Array(keep));
}
console.log('dropped tris:', dropped);
if (!dropped) { console.log('nothing to do'); process.exit(0); }
// assemble new BIN: copy bufferViews in order, swapping replaced index views
const chunks = []; let off = 0;
const viewBytes = gltf.bufferViews.map((bv, vi) => {
  const accIdx = gltf.accessors.findIndex(a => a.bufferView === vi && newIndexData.has(gltf.accessors.indexOf(a)));
  return null;
});
// map: accessor index -> which bufferView it uses
const replacedView = new Map();
for (const [accIdx, data] of newIndexData) {
  const bvIdx = gltf.accessors[accIdx].bufferView;
  replacedView.set(bvIdx, { accIdx, data });
}
gltf.bufferViews.forEach((bv, vi) => {
  while (off % 4) { chunks.push(Buffer.alloc(1)); off++; }
  bv.byteOffset = off;
  if (replacedView.has(vi)) {
    const { accIdx, data } = replacedView.get(vi);
    const acc = gltf.accessors[accIdx];
    let bytes;
    if (acc.componentType === 5123) { const u = new Uint16Array(data.length); u.set(data); bytes = Buffer.from(u.buffer); }
    else bytes = Buffer.from(data.buffer);
    acc.count = data.length;
    bv.byteLength = bytes.length;
    chunks.push(bytes); off += bytes.length;
  } else {
    const start = (bv.byteOffset === off) ? 0 : 0; // offsets already reassigned above; use original slice below
    chunks.push(null); // placeholder, filled after
    off += bv.byteLength;
  }
});
// simpler: second pass building with original bytes
const chunks2 = []; let off2 = 0;
const origViews = JSON.parse(JSON.stringify(gltf.bufferViews));
gltf.bufferViews.forEach((bv, vi) => {
  while (off2 % 4) { chunks2.push(Buffer.alloc(1)); off2++; }
  const orig = origViews[vi];
  bv.byteOffset = off2;
  if (replacedView.has(vi)) {
    const { accIdx, data } = replacedView.get(vi);
    const acc = gltf.accessors[accIdx];
    let bytes;
    if (acc.componentType === 5123) { const u = new Uint16Array(data.length); u.set(data); bytes = Buffer.from(u.buffer); }
    else bytes = Buffer.from(data.buffer);
    bv.byteLength = bytes.length;
    chunks2.push(bytes); off2 += bytes.length;
  } else {
    const s = (orig.byteOffset || 0);
    chunks2.push(Buffer.from(bin.subarray(s, s + orig.byteLength))); off2 += orig.byteLength;
  }
});
const newBin = Buffer.concat(chunks2);
gltf.buffers[0].byteLength = newBin.length;
let jb = Buffer.from(JSON.stringify(gltf), 'utf8');
while (jb.length % 4) jb = Buffer.concat([jb, Buffer.from(' ')]);
const head = Buffer.alloc(12); head.writeUInt32LE(0x46546C67, 0); head.writeUInt32LE(2, 4); head.writeUInt32LE(12 + 8 + jb.length + 8 + newBin.length, 8);
const jh = Buffer.alloc(8); jh.writeUInt32LE(jb.length, 0); jh.writeUInt32LE(0x4E4F534A, 4);
const bh = Buffer.alloc(8); bh.writeUInt32LE(newBin.length, 0); bh.writeUInt32LE(0x004E4942, 4);
writeFileSync(path, Buffer.concat([head, jh, jb, bh, newBin]));
console.log('rewritten', path, 'new size', 12 + 8 + jb.length + 8 + newBin.length);
