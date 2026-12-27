/* Terrain, the painted ground, water, mountains and the freeway deck. */
import { THREE, noiseTexture, uTime, Geo, solidMaterial, boxG, cyl } from './geo.js';
import { clamp, lerp, fbm, noise2 } from './util.js';
import { CH, M, hash } from './world.js';

const YARD = ['#d9b48c', '#cdaE92', '#c9a27e', '#dcc3a0', '#b98f72'], TAU = Math.PI * 2;
const ASPH = '#6d6a6a', ASPH2 = '#7a7675', CURB = '#cfc6b6', LINE = '#f2efe4', YEL = '#e8b62c';

/* paints the square x0..x0+size into g, which is px pixels wide. lod 0 = street level, 1 = middle distance, 2 = whole valley */
export function paint(W, g, x0, z0, size, px, list, lod) {
  const k = px / size; g.setTransform(k, 0, 0, k, -x0 * k, -z0 * k); g.lineJoin = 'round'; g.lineCap = 'butt';
  g.fillStyle = '#d6b893'; g.fillRect(x0, z0, size, size);
  const poly = P => { g.beginPath(); for (const p of P) g.lineTo(p[0], p[1]); g.closePath(); }, line = P => { g.beginPath(); for (const p of P) g.lineTo(p[0], p[1]); }, area = (kind, col) => { g.fillStyle = col; for (const [q, P] of list.areas) if (q === kind) { poly(P); g.fill(); } };
  if (lod < 2) { // sun-baked blotches so open desert is not flat colour
    for (let i = 0; i < 26; i++) { const a = hash(i, x0 | 0), b = hash(i, z0 | 0), r = 6 + 22 * hash(i, 5), x = x0 + a * size, z = z0 + b * size, q = g.createRadialGradient(x, z, 0, x, z, r); q.addColorStop(0, i % 2 ? 'rgba(186,140,100,.35)' : 'rgba(240,214,176,.4)'); q.addColorStop(1, 'rgba(214,184,147,0)'); g.fillStyle = q; g.fillRect(x - r, z - r, r * 2, r * 2); }
  }
  area('village', 'rgba(214,176,138,.5)'); area('retail', '#a9a29a'); area('school', '#cdbb9c'); area('grass', '#86b04c'); area('scrub', '#c7a77c'); area('dirt', '#c98a5a'); area('court', '#3f8f86'); area('lot', ASPH2);
  for (const [q, P] of list.areas) if (q === 'wash') { line(P); g.strokeStyle = '#b99a72'; g.lineWidth = 34; g.stroke(); g.strokeStyle = '#d9c6a0'; g.lineWidth = 20; g.stroke(); g.strokeStyle = '#c7ae86'; g.lineWidth = 6; g.stroke(); }
  area('course', '#7fae45'); area('isle', '#d6b893');
  /* golf */
  g.lineCap = 'round'; for (const h of list.holes) { line(h.P); g.strokeStyle = '#74a83f'; g.lineWidth = 36; g.stroke(); g.strokeStyle = '#69b43c'; g.lineWidth = 28; g.stroke(); if (lod < 2) { g.save(); g.lineWidth = 28; g.setLineDash([9, 9]); g.lineCap = 'butt'; g.strokeStyle = 'rgba(140,208,84,.55)'; g.stroke(); g.restore(); } }
  area('fairway', '#69b43c'); area('dry', '#a9a468'); area('water', '#7d7a58'); if (lod < 2) for (const [q, P] of list.areas) if (q === 'water') { poly(P); g.strokeStyle = '#c9b48a'; g.lineWidth = 3; g.stroke(); } for (const [q, P] of list.areas) if (q === 'isle') { poly(P); g.fillStyle = '#d6b893'; g.fill(); }
  const blob = (x, z, r, s) => { g.beginPath(); for (let i = 0; i <= 24; i++) { const a = i / 24 * TAU, q = r * (1 + 0.16 * Math.sin(a * 3 + s) + 0.08 * Math.sin(a * 5 + s * 2)); g.lineTo(x + Math.cos(a) * q, z + Math.sin(a) * q); } g.closePath(); };
  for (const h of list.holes) { const [x, z] = h.pin; blob(x, z, 13.5, h.ref); g.fillStyle = '#5da637'; g.fill(); blob(x, z, 11, h.ref); g.fillStyle = '#8fd860'; g.fill(); for (const t of h.traps) { blob(t.x, t.z, t.r + 0.5, h.ref + t.x); g.fillStyle = '#5a8f35'; g.fill(); blob(t.x, t.z, t.r, h.ref + t.x); g.fillStyle = '#f3e4bd'; g.fill(); } g.save(); g.translate(...h.tee); g.rotate(-h.h); g.fillStyle = '#7fcf52'; g.fillRect(-4, -5, 8, 10); g.restore(); }
  area('green', '#8fd860'); area('tee', '#7fcf52'); area('bunker', '#f3e4bd');
  /* yards: every lot picks its own gravel, a few holdouts still water a lawn */
  if (lod < 2) for (const o of list.houses) { if (o.kind) continue; g.save(); g.translate(o.x, o.z); g.rotate(-o.h); const a = o.w / 2 + 2.2, f = o.d / 2 + o.dr + 0.2; g.fillStyle = YARD[o.yard]; g.globalAlpha = 0.85; g.fillRect(-a, -o.d / 2 - 7, a * 2, f + o.d / 2 + 7); g.globalAlpha = 1; if (o.lawn) { const s = -o.g; g.fillStyle = '#79b548'; g.beginPath(); g.ellipse(s * o.w * 0.24, o.d / 2 + o.dr * 0.5, o.w * 0.25, Math.max(1.5, o.dr * 0.4), 0, 0, TAU); g.fill(); } if (o.pool) { g.fillStyle = '#d9cbb4'; g.fillRect(-o.w * 0.34, -o.d / 2 - 6.6, o.w * 0.68, 6.2); } else { g.fillStyle = '#cbbba3'; g.fillRect(-o.w * 0.25, -o.d / 2 - 3.4, o.w * 0.5, 3.4); } g.restore(); }
  /* kerbs and sidewalks, then asphalt */
  const R = list.roads; g.lineCap = 'round'; g.lineJoin = 'round';
  for (const r of R) if ('rtsp'.includes(r.c)) { line(r.P); g.strokeStyle = CURB; g.lineWidth = r.w * 2 + (r.c === 'r' ? 2.2 : 4.6); g.stroke(); }
  for (const r of R) if ('fc'.includes(r.c)) { line(r.P); g.strokeStyle = r.c === 'c' ? '#b9b2a8' : '#dad0be'; g.lineWidth = r.w * 2; g.stroke(); }
  for (const r of R) if ('va'.includes(r.c)) { line(r.P); g.strokeStyle = ASPH2; g.lineWidth = r.w * 2; g.stroke(); }
  if (lod === 0) for (const r of R) if (r.c === 'a') { g.strokeStyle = LINE; g.lineWidth = 0.13; g.beginPath(); for (let i = 1; i < r.P.length; i++) { const [ax, az] = r.P[i - 1], [bx, bz] = r.P[i], l = Math.hypot(bx - ax, bz - az), ux = (bx - ax) / l, uz = (bz - az) / l; for (let s = 1; s < l; s += 2.85) for (const q of [-1, 1]) { const x = ax + ux * s, z = az + uz * s; if (W.mat(x - uz * q * 6, z + ux * q * 6) !== M.lot) continue; g.moveTo(x - uz * q * 3, z + ux * q * 3); g.lineTo(x - uz * q * 8, z + ux * q * 8); } } g.stroke(); }
  if (lod < 2) for (const r of R) if ('rtsp'.includes(r.c)) { line(r.P); g.strokeStyle = '#e4dccd'; g.lineWidth = r.w * 2 + 0.55; g.stroke(); }
  for (const r of R) if ('lrtsp'.includes(r.c)) { line(r.P); g.strokeStyle = r.c === 'r' ? '#777372' : ASPH; g.lineWidth = r.w * 2; g.stroke(); }
  if (lod < 2) {
    g.lineCap = 'butt'; for (const r of R) { if (!'tsp'.includes(r.c)) continue; if (!r.one) { for (const o of [-0.16, 0.16]) { line(off(r.P, o)); g.strokeStyle = YEL; g.lineWidth = 0.13; g.stroke(); } if (r.w > 7) for (const o of [-3.7, 3.7]) { line(off(r.P, o)); g.setLineDash([3, 6]); g.strokeStyle = LINE; g.lineWidth = 0.14; g.stroke(); g.setLineDash([]); } for (const o of [-r.w + 1.4, r.w - 1.4]) { line(off(r.P, o)); g.strokeStyle = LINE; g.lineWidth = 0.13; g.stroke(); } } else { const n = Math.max(1, Math.round(r.w / 1.85)); for (let i = 1; i < n; i++) { line(off(r.P, -r.w + i * 2 * r.w / n)); g.setLineDash([3, 6]); g.strokeStyle = LINE; g.lineWidth = 0.15; g.stroke(); g.setLineDash([]); } } }
    // wipe the lane paint where streets meet
    for (const r of R) if ('tsp'.includes(r.c)) for (const p of r.P) { const n = W.junction(p); if (n) { g.beginPath(); g.arc(p[0], p[1], n, 0, TAU); g.fillStyle = ASPH; g.fill(); } }
    if (lod === 0) { // tar snakes and oil
      g.strokeStyle = 'rgba(40,36,38,.35)'; g.lineWidth = 0.09; for (const r of R) if ('rts'.includes(r.c)) for (let i = 1; i < r.P.length; i++) { const [ax, az] = r.P[i - 1], [bx, bz] = r.P[i], l = Math.hypot(bx - ax, bz - az), ux = (bx - ax) / l, uz = (bz - az) / l; for (let s = 7; s < l; s += 23) { const w = r.w * 0.95, x = ax + ux * s, z = az + uz * s; g.beginPath(); for (let q = -4; q <= 4; q++) { const j = Math.sin(q * 2.1 + s + i) * 0.45; g.lineTo(x - uz * q / 4 * w + ux * j, z + ux * q / 4 * w + uz * j); } g.stroke(); } }
    }
  }
  /* driveways, pools, contact shadows */
  for (const o of list.houses) { g.save(); g.translate(o.x, o.z); g.rotate(-o.h); if (!o.kind) { if (o.dr > 0.5) { g.fillStyle = o.i % 3 ? '#d8cdbb' : '#c4a994'; g.fillRect(o.gx - o.gw / 2, o.d / 2 - 0.3, o.gw, o.dr + 1.1); if (lod === 0) { g.strokeStyle = 'rgba(110,95,80,.5)'; g.lineWidth = 0.07; for (let s = 3; s < o.dr; s += 3) { g.beginPath(); g.moveTo(o.gx - o.gw / 2, o.d / 2 + s); g.lineTo(o.gx + o.gw / 2, o.d / 2 + s); g.stroke(); } g.fillStyle = '#d2c5b0'; const dx = o.gx - o.g * (o.gw / 2 + 1.5); g.fillRect(dx - 0.6, o.d / 2 - 0.4, 1.2, Math.min(2.4, o.dr)); } }
      if (o.pool && lod < 2) { g.beginPath(); g.ellipse(-o.w * 0.06, -o.d / 2 - 3.4, o.w * 0.2, 1.9, 0, 0, TAU); g.ellipse(o.w * 0.06, -o.d / 2 - 3.8, o.w * 0.15, 1.5, 0, 0, TAU); g.fillStyle = '#eef3f0'; g.lineWidth = 0.5; g.strokeStyle = '#eef3f0'; g.stroke(); g.fillStyle = '#3cc4e4'; g.fill(); } }
    if (lod < 2) for (const [e, a] of [[1.5, 0.1], [0.9, 0.13], [0.4, 0.18]]) { g.fillStyle = `rgba(50,30,20,${a})`; g.fillRect(-o.w / 2 - e, -o.d / 2 - e, o.w + e * 2, o.d + e * 2); } else { g.fillStyle = '#b0805f'; g.fillRect(-o.w / 2, -o.d / 2, o.w, o.d); } g.restore(); }
  for (const b of list.blds) { poly(b.P); if (lod < 2) { g.strokeStyle = 'rgba(50,30,20,.16)'; g.lineWidth = 3; g.stroke(); g.lineWidth = 1.4; g.stroke(); } g.fillStyle = '#9c8d7c'; g.fill(); }
  if (Math.hypot(clamp(960, x0, x0 + size) - 960, clamp(1372, z0, z0 + size) - 1372) < 70) ballpark(g, lod);
}
function ballpark(g, lod) { g.save(); g.translate(938, 1392); g.rotate(-0.72); g.beginPath(); g.moveTo(0, 14); g.arc(0, 0, 76, -Math.PI * 0.8, -Math.PI * 0.2); g.closePath(); g.fillStyle = '#5fae3e'; g.fill(); if (lod < 2) { g.save(); g.clip(); for (let i = 0; i < 9; i++) { g.beginPath(); g.arc(0, 0, 16 + i * 14, 0, TAU); g.lineWidth = 7; g.strokeStyle = 'rgba(150,220,100,.4)'; g.stroke(); } g.restore(); } g.beginPath(); g.moveTo(0, 6); g.arc(0, -13, 24, -Math.PI * 0.95, -Math.PI * 0.05); g.closePath(); g.fillStyle = '#c4814f'; g.fill(); g.save(); g.translate(0, -13); g.rotate(Math.PI / 4); g.fillStyle = '#6cba48'; g.fillRect(-10, -10, 20, 20); g.fillStyle = '#fff'; for (const [a, b] of [[-11, -11], [11, -11], [11, 11], [-11, 11]]) g.fillRect(a - 0.5, b - 0.5, 1, 1); g.restore(); g.beginPath(); g.arc(0, -13, 2.6, 0, TAU); g.fillStyle = '#c4814f'; g.fill(); g.strokeStyle = '#fff'; g.lineWidth = 0.2; g.beginPath(); g.moveTo(-52, -52); g.lineTo(0, 2); g.lineTo(52, -52); g.stroke(); g.restore(); }
export function off(P, o) { return P.map((p, i) => { const a = P[Math.max(0, i - 1)], b = P[Math.min(P.length - 1, i + 1)], l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1; return [p[0] - (b[1] - a[1]) / l * o, p[1] + (b[0] - a[0]) / l * o]; }); }

function groundMaterial(map) {
  const m = new THREE.MeshStandardMaterial({ map, roughness: 0.95, metalness: 0, envMapIntensity: 0.3 });
  m.onBeforeCompile = s => {
    s.uniforms.tN = { value: noiseTexture() }; s.uniforms.uTime = uTime;
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vW;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvW=(modelMatrix*vec4(position,1.)).xyz;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vW;uniform sampler2D tN;uniform float uTime;vec3 gN;')
      .replace('#include <map_fragment>', `#include <map_fragment>
      vec2 p=vW.xz;vec3 c0=diffuseColor.rgb;float mx=max(c0.r,max(c0.g,c0.b)),mn=min(c0.r,min(c0.g,c0.b)),sat=(mx-mn)/(mx+.001);
      float green=smoothstep(.02,.12,c0.g-max(c0.r,c0.b)),grey=(1.-smoothstep(.1,.24,sat)),dst=clamp(length(vW-cameraPosition)/70.,0.,1.);
      vec4 n1=texture2D(tN,p*.42),n2=texture2D(tN,p*.051+.3),n3=texture2D(tN,p*.0075);
      float fine=mix(mix(.62+n1.r*.76,.72+.56*n1.r,green),.86+.28*n1.r,grey);
      c0*=mix(fine,1.,dst*.75);c0*=.86+.28*mix(n2.g,n2.r,.4);c0*=mix(1.,.9+.2*n3.g,1.-grey*.6);
      float peb=smoothstep(.66,.72,texture2D(tN,p*1.7).r)*(1.-green)*(1.-grey)*(1.-dst);c0=mix(c0,c0*vec3(.62,.58,.56),peb*.6);
      float cs=texture2D(tN,p*.0014+vec2(uTime*.0009,uTime*.0004)).g;c0*=mix(1.,.86,smoothstep(.56,.7,cs));
      gN=vec3(n1.b-.5,0.,n1.a-.5)*mix(.5,.12,grey)*(1.-dst);diffuseColor.rgb=c0;`)
      .replace('#include <normal_fragment_maps>', 'normal=normalize(normal+(viewMatrix*vec4(gN,0.)).xyz);');
  };
  m.customProgramCacheKey = () => 'ground'; return m;
}

export function makeGround(W, R, hq) {
  const grp = new THREE.Group(), { X0, Z0, NX, NZ, chunks, Hg } = W, aniso = Math.min(8, R.capabilities.getMaxAnisotropy());
  const deg = new Map(); for (const n of W.nodes) if (n.deg > 2 && n.w) deg.set(n.x.toFixed(1) + ',' + n.z.toFixed(1), n.w * 1.08); W.junction = p => deg.get(p[0].toFixed(1) + ',' + p[1].toFixed(1));
  const tex = c => { const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.flipY = false; t.anisotropy = aniso; return t; };
  /* the whole valley in one texture, for the distance and for the map screen */
  const whole = document.createElement('canvas'), S = Math.max(NX, NZ) * CH; whole.width = whole.height = 2048; paint(W, whole.getContext('2d', { willReadFrequently: false }), X0, Z0, S, 2048, { areas: Object.entries({ village: 1, retail: 1, school: 1, grass: 1, dirt: 1, court: 1, lot: 1, wash: 1, course: 1, isle: 1, fairway: 1, dry: 1, water: 1, green: 1, bunker: 1 }).flatMap(([k]) => W[k].map(P => [k, P])), holes: W.holes, houses: W.houses, blds: W.blds, roads: W.roads.filter(r => r.c !== 'm') }, 2);
  const wt = tex(whole), farM = groundMaterial(wt); W.whole = whole; W.wholeS = S;
  /* distant ground, with the near chunks cut out of it */
  const D = 4, nx = NX * D + 1, nz = NZ * D + 1, P = [], N = [], U = [], st = CH / D; const q = (x, z) => Hg(clamp(x, X0, W.X1), clamp(z, Z0, W.Z1));
  for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) { const x = X0 + i * st, z = Z0 + j * st; P.push(x, q(x, z) - 0.05, z); N.push(0, 1, 0); U.push(i * st / S, j * st / S); }
  const fg = new THREE.BufferGeometry(); fg.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); fg.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3)); fg.setAttribute('uv', new THREE.Float32BufferAttribute(U, 2)); const fi = new THREE.BufferAttribute(new Uint32Array(NX * NZ * D * D * 6), 1); fg.setIndex(fi); const far = new THREE.Mesh(fg, farM); far.frustumCulled = false; far.receiveShadow = false; grp.add(far);
  /* the desert keeps going */
  { const F = 14000, a = [X0, Z0, X0 + NX * CH, Z0 + NZ * CH], pp = [], ii = [], add = (x, z, x2, z2) => { const k = pp.length / 3; pp.push(x, -0.4, z, x, -0.4, z2, x2, -0.4, z, x2, -0.4, z2); ii.push(k, k + 1, k + 2, k + 2, k + 1, k + 3); }; add(a[0] - F, a[1] - F, a[2] + F, a[1]); add(a[0] - F, a[3], a[2] + F, a[3] + F); add(a[0] - F, a[1], a[0], a[3]); add(a[2], a[1], a[2] + F, a[3]); const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pp, 3)); g.setIndex(ii); g.computeVertexNormals(); const m = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ color: 0xc9a67e, roughness: 1, envMapIntensity: 0.3 })); m.frustumCulled = false; grp.add(m); }
  /* near chunks */
  const live = new Map(), queue = [], pool = [];
  const geom = (c, n) => { const s = CH / n, w = n + 1, P = [], N = [], U = [], I = []; const vert = (i, j, dy) => { const x = c.x + i * s, z = c.z + j * s, h = q(x, z); P.push(x, h - dy, z); const e = 4, ax = q(x - e, z) - q(x + e, z), az = q(x, z - e) - q(x, z + e), l = Math.hypot(ax, 2 * e, az); N.push(ax / l, 2 * e / l, az / l); U.push(i / n, j / n); }; for (let j = 0; j <= n; j++) for (let i = 0; i <= n; i++) vert(i, j, 0); for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { const k = j * w + i; I.push(k, k + w, k + 1, k + 1, k + w, k + w + 1); }
    const rim = []; for (let i = 0; i <= n; i++) rim.push([i, 0]); for (let j = 1; j <= n; j++) rim.push([n, j]); for (let i = n - 1; i >= 0; i--) rim.push([i, n]); for (let j = n - 1; j >= 0; j--) rim.push([0, j]); const b0 = P.length / 3; rim.forEach(([i, j]) => vert(i, j, 1.2)); for (let r = 0; r < rim.length - 1; r++) { const a = rim[r][1] * w + rim[r][0], b = rim[r + 1][1] * w + rim[r + 1][0]; I.push(a, b, b0 + r, b, b0 + r + 1, b0 + r); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(U, 2)); g.setIndex(I); g.computeBoundingSphere(); return g; };
  const near9 = c => { const a = { areas: [], houses: [], blds: [], roads: c.roads, holes: c.holes }; a.areas = c.areas; for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) { const x = c.cx + i, z = c.cz + j; if (x < 0 || z < 0 || x >= NX || z >= NZ) continue; const d = chunks[z * NX + x]; a.houses = a.houses.concat(d.houses); a.blds = a.blds.concat(d.blds); } return a; };
  const make = (c, lod) => { const px = lod ? 256 : hq ? 1024 : 512, cv = pool.find(p => p.width === px) || document.createElement('canvas'); const ix = pool.indexOf(cv); if (ix >= 0) pool.splice(ix, 1); cv.width = cv.height = px; paint(W, cv.getContext('2d'), c.x, c.z, CH, px, near9(c), lod); const t = tex(cv), m = new THREE.Mesh(geom(c, lod ? 20 : 40), groundMaterial(t)); m.receiveShadow = true; m.userData = { t, cv, lod }; return m; };
  const drop = m => { grp.remove(m); m.geometry.dispose(); m.material.dispose(); m.userData.t.dispose(); if (pool.length < 6) pool.push(m.userData.cv); };
  const cut = () => { let n = 0; const A = fi.array; for (const c of chunks) { if (live.has(c.i)) continue; for (let j = 0; j < D; j++) for (let i = 0; i < D; i++) { const k = (c.cz * D + j) * nx + c.cx * D + i; A[n++] = k; A[n++] = k + nx; A[n++] = k + 1; A[n++] = k + 1; A[n++] = k + nx; A[n++] = k + nx + 1; } } fg.setDrawRange(0, n); fi.needsUpdate = true; };
  const want = (c, x, z) => { const dx = Math.max(c.x - x, x - c.x - CH, 0), dz = Math.max(c.z - z, z - c.z - CH, 0), d = Math.hypot(dx, dz); return d < 95 ? 0 : d < 420 ? 1 : 9; };
  function update(x, z, max = 1) {
    let done = 0, ch = false; for (const [i, m] of live) { const c = chunks[i], dx = Math.max(c.x - x, x - c.x - CH, 0), dz = Math.max(c.z - z, z - c.z - CH, 0); if (Math.hypot(dx, dz) > 500) { drop(m); live.delete(i); ch = true; } }
    const cx = Math.floor((x - X0) / CH), cz = Math.floor((z - Z0) / CH), todo = []; for (let j = -3; j <= 3; j++) for (let i = -3; i <= 3; i++) { const a = cx + i, b = cz + j; if (a < 0 || b < 0 || a >= NX || b >= NZ) continue; const c = chunks[b * NX + a], w = want(c, x, z), m = live.get(c.i); if (w === 9) continue; if (!m || m.userData.lod > w) todo.push([w * 10 + (m ? 5 : 0) + Math.hypot(i, j), c, w]); else if (m.userData.lod < w && Math.hypot(Math.max(c.x - x, x - c.x - CH, 0), Math.max(c.z - z, z - c.z - CH, 0)) > 150) todo.push([99, c, w]); }
    todo.sort((a, b) => a[0] - b[0]); for (const [, c, w] of todo) { if (done >= max) break; const o = live.get(c.i), m = make(c, w); grp.add(m); live.set(c.i, m); if (o) drop(o); done++; ch = true; } if (ch) cut(); return todo.length - done;
  }
  /* water */
  const wm = waterMaterial(); for (const l of W.lakes) { const V = l.P.map(p => new THREE.Vector2(p[0], p[1])), g = new THREE.BufferGeometry(), O = off2(V, 3.5), tri = THREE.ShapeUtils.triangulateShape(O, []), pos = []; for (const v of O) pos.push(v.x, l.lv, v.y); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); const I = tri.flat(); for (let i = 0; i < I.length; i += 3) { const [a, b, c] = [O[I[i]], O[I[i + 1]], O[I[i + 2]]]; if ((b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x) > 0) [I[i + 1], I[i + 2]] = [I[i + 2], I[i + 1]]; } g.setIndex(I); g.computeBoundingSphere(); const m = new THREE.Mesh(g, wm); m.renderOrder = 2; grp.add(m); }
  mountains(grp); freeway(W, grp);
  return { grp, update, water: wm, live, setSky(T, sun) { const u = wm.uniforms; u.top.value.set(T.sky[0]); u.hor.value.set(T.sky[1]); u.sun.value.copy(sun); u.sunC.value.set(T.sunC); u.nt.value = T.night ? 1 : 0; MU.tint.value.set(T.sky[1]); MU.nt.value = T.night ? 1 : 0; } };
}
function off2(V, d) { let a = 0; V.forEach((p, i) => { const q = V[(i + 1) % V.length]; a += p.x * q.y - q.x * p.y; }); const s = a > 0 ? 1 : -1; return V.map((p, i) => { const a2 = V[(i + V.length - 1) % V.length], b = V[(i + 1) % V.length], l = Math.hypot(b.x - a2.x, b.y - a2.y) || 1; return new THREE.Vector2(p.x + (b.y - a2.y) / l * d * s, p.y - (b.x - a2.x) / l * d * s); }); }
function waterMaterial() {
  const c = h => ({ value: new THREE.Color(h) }), m = new THREE.ShaderMaterial({ transparent: true, fog: true, uniforms: THREE.UniformsUtils.merge([THREE.UniformsLib.fog, { top: c(0x2178d2), hor: c(0xf2dcb6), sun: { value: new THREE.Vector3(0, 1, 0) }, sunC: c(0xffffff), nt: { value: 0 } }]),
    vertexShader: 'varying vec3 vW;\n#include <fog_pars_vertex>\nvoid main(){vW=(modelMatrix*vec4(position,1.)).xyz;vec4 mvPosition=viewMatrix*vec4(vW,1.);gl_Position=projectionMatrix*mvPosition;\n#include <fog_vertex>\n}',
    fragmentShader: `varying vec3 vW;uniform sampler2D tN;uniform float uTime,nt;uniform vec3 top,hor,sun,sunC;\n#include <fog_pars_fragment>
    void main(){vec2 p=vW.xz;vec3 v=cameraPosition-vW;float d=length(v);v/=d;vec2 a=texture2D(tN,p*.045+uTime*vec2(.012,.008)).ba-.5,b=texture2D(tN,p*.11-uTime*vec2(.016,-.011)).ab-.5;vec3 n=normalize(vec3((a+b)*.42/(1.+d*.012),1.).xzy);
    float fr=.04+.96*pow(1.-max(dot(n,v),0.),4.);vec3 r=reflect(-v,n);r.y=abs(r.y);vec3 sk=mix(hor,top,smoothstep(0.,.8,sqrt(r.y)));vec3 c=mix(vec3(.05,.3,.34),vec3(.04,.2,.28),n.x*2.+.5)*(nt>.5?.35:1.);
    c=mix(c,sk,clamp(fr*1.1+.06,0.,.88));c+=sunC*pow(max(dot(r,sun),0.),240.)*3.;gl_FragColor=vec4(c,max(.86,fr));
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
    #include <fog_fragment>
    }` }); m.uniforms.uTime = uTime; m.uniforms.tN = { value: noiseTexture() }; return m;
}
const MU = { tint: { value: new THREE.Color(0xf2dcb6) }, nt: { value: 0 } };
function mountains(grp) { // layered desert ranges; the near ones to the north are the Peoria foothills
  const P = [], C = [], I = [], n = 320, tmp = new THREE.Color(); for (const [q, rad, hi, fog] of [[0, 9200, 620, 0.62], [1, 7000, 420, 0.42], [2, 5200, 250, 0.2]]) { const b0 = P.length / 3; for (let i = 0; i <= n; i++) { const a = i / n * TAU, u = Math.cos(a) * 6 + q * 9, v = Math.sin(a) * 6, north = clamp(0.35 + 0.75 * Math.cos(a - Math.PI + (q - 1) * 0.5), 0.12, 1); let h = (0.35 + Math.abs(fbm(u, v, 77 + q)) * 1.3) * (0.55 + 0.6 * Math.abs(noise2(u * 3.1, v * 3.1, 5))) * hi * north * (q === 2 ? clamp(noise2(u * 0.5, v * 0.5, 21) * 2.4 + 0.25, 0, 1) : 1); [[0, -40], [1, h * 0.4], [2, h * 0.75], [3, h]].forEach(([f, y]) => { const jag = 1 + 0.16 * noise2(i * 0.9, f * 3.1 + q, 4); P.push(Math.sin(a) * (rad + f * 160), y * jag, Math.cos(a) * (rad + f * 160)); tmp.set([0x8d7290, 0x94695c, 0x8e5d45][q]).multiplyScalar(0.72 + 0.34 * (0.5 + 0.5 * noise2(i * 0.7, f * 1.9 + q * 5, 3)) + f * 0.05); C.push(tmp.r, tmp.g, tmp.b, clamp(fog + 0.3 * (1 - f / 3), 0, 1)); }); } for (let i = 0; i < n; i++) for (let f = 0; f < 3; f++) { const k = b0 + i * 4 + f; I.push(k, k + 1, k + 4, k + 1, k + 5, k + 4); } }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('col', new THREE.Float32BufferAttribute(C, 4)); g.setIndex(I);
  const m = new THREE.Mesh(g, new THREE.ShaderMaterial({ side: THREE.DoubleSide, uniforms: MU, vertexShader: 'attribute vec4 col;varying vec4 c;void main(){c=col;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}', fragmentShader: 'varying vec4 c;uniform vec3 tint;uniform float nt;void main(){gl_FragColor=vec4(mix(c.rgb*(nt>.5?.16:1.),tint*(nt>.5?.8:1.),c.a),1.);\n#include <tonemapping_fragment>\n#include <colorspace_fragment>\n}' })); m.renderOrder = -5; m.frustumCulled = false; grp.add(m);
}
export const DECK = 7.2;
function freeway(W, grp) { // the 101: carts are strictly forbidden, so it stays up on its piers
  const mat = solidMaterial(), tiles = new Map(); const T = (x, z) => { const k = Math.floor(x / 700) + '|' + Math.floor(z / 700); return tiles.get(k) || tiles.set(k, new Geo()).get(k); };
  for (const r of W.roads) { if (r.c !== 'm') continue; const L = off(r.P, r.w), Q = off(r.P, -r.w), y = DECK; for (let i = 1; i < r.P.length; i++) { const b = T(...r.P[i]), a0 = L[i - 1], a1 = L[i], b0 = Q[i - 1], b1 = Q[i], v = (p, h) => [p[0], h, p[1]]; b.quad(v(a0, y), v(a1, y), v(b1, y), v(b0, y), 0x6f6c6c, { r: 0.95 }); b.quad(v(b0, y - 1.1), v(b1, y - 1.1), v(a1, y - 1.1), v(a0, y - 1.1), 0x9c8b78, { r: 0.95 }); for (const [p, q, s] of [[a0, a1, 1], [b1, b0, 1]]) { b.quad(v(p, y - 1.1), v(q, y - 1.1), v(q, y + 0.95), v(p, y + 0.95), 0xcbb394, { r: 0.95 }); b.quad(v(q, y), v(p, y), v(p, y + 0.95), v(q, y + 0.95), 0xb9a488, { r: 0.95 }); }
      for (const o of [-1.9, 1.9]) { const c = off(r.P, o - 0.08), d = off(r.P, o + 0.08); b.quad(v(d[i - 1], y + 0.02), v(d[i], y + 0.02), v(c[i], y + 0.02), v(c[i - 1], y + 0.02), 0xf2efe4); } } }
  for (const p of W.piers) { const y = W.Hg(p.x, p.z), b = T(p.x, p.z); b.add(cyl(0.85, 0.95, DECK - y, 12), 0xc4a98a, { pos: [p.x, (DECK - 1 + y) / 2, p.z], r: 0.95 }); b.add(boxG(9, 0.9, 1.5), 0xb99c7c, { pos: [p.x, DECK - 1.5, p.z], rot: [0, p.h, 0], r: 0.95 }); }
  mat.side = THREE.DoubleSide; for (const b of tiles.values()) { const m = new THREE.Mesh(b.build(), mat); m.castShadow = m.receiveShadow = true; grp.add(m); }
}
export { lerp };
