/* The neighborhood itself, with no rendering, so Node can test it: map data, ground types, heights, roads, routes, colliders and yard clutter.
   Everything is at real scale in metres. x = east, z = south. Headings: 0 faces south (+z), and forward is (sin h, cos h). */
import { clamp, lerp, step, rng, noise2, wrapPi } from './util.js';

export const CH = 160;                                   // size of a streamed chunk
export const M = { gravel: 0, road: 1, path: 2, rough: 3, fair: 4, green: 5, sand: 6, water: 7, lot: 8, wash: 9, lawn: 10, dirt: 11, court: 12 };
const RC = 2, HC = 4;                                    // raster and height cells

/* Westbrook Lakes holes that the open map does not have yet, laid out by eye along the real corridors */
const LAKES = [[-1960, -2180, -1860, -2370], [-1800, -2375, -1510, -2215], [-1650, -1967, -1925, -1978], [-2110, -2140, -2340, -2015], [-2350, -1665, -2115, -1735], [-2290, -1470, -2262, -1080], [-1560, -1835, -1250, -1735], [-1480, -1600, -1640, -1425], [-1770, -1310, -1960, -1050], [-1690, -1320, -1500, -1185]];
/* stunt ramps: x, z, heading (degrees, compass-free: 0 = driving south), size */
const RAMPS = [[-1880, -1990, 270, 1], [-2230, -1790, 90, 1], [-1420, -1690, 60, 1], [-280, -1780, 0, 1.1], [78, -1552, 270, 1], [1150, 1240, 215, 1.3], [820, 1520, 45, 1.3], [1150, 1398, 270, 1.2], [1329, 512, 270, 1.2], [1500, 890, 270, 1.2], [430, -432, 270, 1.2], [560, 1080, 200, 1.2], [-2060, -1560, 270, 1], [1010, 1720, 60, 1.5]];

/* places the game adds by the two clubhouses: x, z, half width, half length, heading. pool cuts a hole in the ground. */
export const VENUES = {
  pool: { x: -1826, z: -1765, a: 17, b: 21, h: 0 }, tennis: { x: -1786, z: -1764, a: 9, b: 18, h: 0 }, pickle: { x: -1812, z: -1712, a: 17, b: 16, h: 0 }, bowls: { x: -1812, z: -1665, a: 19, b: 19, h: 0 },
  charlies: { x: -1962, z: -1682, a: 10, b: 11, h: 0 }, grill: { x: -228, z: -1562, a: 10, b: 11, h: 0 }, billiards: { x: -184, z: -1536, a: 8, b: 6, h: 0 },
};
export const hash = (i, k = 0) => { let h = Math.imul(i + 1, 374761393) ^ Math.imul(k + 11, 668265263); h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };

export function buildWorld(D) {
  const [X0, Z0, X1, Z1] = D.box.map(v => v / 10), W = { D, X0, Z0, X1, Z1, names: D.names };
  const pts = F => { const o = []; for (let i = 0; i < F.length; i += 2) o.push([F[i] / 10, F[i + 1] / 10]); return o; };
  const area = P => { let a = 0; P.forEach((p, i) => { const q = P[(i + 1) % P.length]; a += p[0] * q[1] - q[0] * p[1]; }); return a / 2; };
  /* ---------- roads ---------- */
  const half = (c, lanes, one) => c === 'r' ? 4.6 : c === 't' ? (one ? Math.max(4, (lanes || 2) * 1.8) : 6.4) : c === 's' || c === 'p' ? (one ? Math.max(4.4, (lanes || 2) * 1.85) : Math.max(7.5, (lanes || 4) * 1.8)) : { l: 3.7, m: 7.5, v: 3.1, a: 3, f: 1.1, c: 1.7 }[c];
  W.roads = D.roads.map(([c, n, lanes, one, br, F], i) => ({ i, c, n, lanes, one, br, P: pts(F), w: half(c, lanes, one) }));
  /* ---------- areas ---------- */
  for (const k of ['course', 'grass', 'lot', 'retail', 'school', 'dry', 'water', 'isle', 'pool', 'court', 'dirt', 'village', 'fairway', 'green', 'bunker', 'tee', 'wash', 'wall', 'scrub']) W[k] = (D[k] || []).map(pts);
  W.holes = D.hole.map(([ref, par, F]) => ({ ref, par, P: pts(F) }));
  LAKES.forEach(([a, b, c, d], i) => { const l = Math.hypot(c - a, d - b); W.holes.push({ ref: i + 2, par: l < 190 ? 3 : l < 420 ? 4 : 5, P: [[a, b], [lerp(a, c, 0.55) + (d - b) * 0.05, lerp(b, d, 0.55) - (c - a) * 0.05], [c, d]], lakes: 1 }); });
  W.holes = W.holes.filter(h => h.P.length > 1 && h.P.every(p => p[0] > X0 + 20 && p[0] < X1 - 20 && p[1] > Z0 + 20 && p[1] < Z1 - 20));
  W.holes.forEach((h, i) => {
    const e = h.P.at(-1), b = h.P.at(-2), a = Math.atan2(e[0] - b[0], e[1] - b[1]); h.pin = e; h.h = a; h.tee = h.P[0]; h.len = h.P.reduce((s, p, k) => k ? s + Math.hypot(p[0] - h.P[k - 1][0], p[1] - h.P[k - 1][1]) : 0, 0);
    h.traps = [0, 1, 2].map(k => { const an = a + [2.1, -1.5, 0.6][k] + hash(i, k) * 0.6; return { x: e[0] + Math.sin(an) * 17, z: e[1] + Math.cos(an) * 17, r: 4 + hash(i, k + 5) * 3 }; });
  });
  /* ---------- ground raster ---------- */
  const RW = Math.ceil((X1 - X0) / RC), RH = Math.ceil((Z1 - Z0) / RC), G = new Uint8Array(RW * RH);
  const fill = (P, c, only) => {
    let z0 = 1e9, z1 = -1e9; for (const p of P) { z0 = Math.min(z0, p[1]); z1 = Math.max(z1, p[1]); }
    for (let j = Math.max(0, Math.floor((z0 - Z0) / RC)); j <= Math.min(RH - 1, (z1 - Z0) / RC); j++) {
      const z = Z0 + (j + 0.5) * RC, xs = []; for (let i = 0, k = P.length - 1; i < P.length; k = i++) { const a = P[i], b = P[k]; if ((a[1] > z) !== (b[1] > z)) xs.push(a[0] + (z - a[1]) / (b[1] - a[1]) * (b[0] - a[0])); } xs.sort((a, b) => a - b);
      for (let q = 0; q + 1 < xs.length; q += 2) for (let i = Math.max(0, Math.ceil((xs[q] - X0) / RC - 0.5)); i <= Math.min(RW - 1, (xs[q + 1] - X0) / RC - 0.5); i++) if (only == null || G[j * RW + i] === only) G[j * RW + i] = c;
    }
  };
  const disc = (x, z, r, c) => { for (let j = Math.max(0, Math.floor((z - r - Z0) / RC)); j <= Math.min(RH - 1, (z + r - Z0) / RC); j++) for (let i = Math.max(0, Math.floor((x - r - X0) / RC)); i <= Math.min(RW - 1, (x + r - X0) / RC); i++) if ((X0 + (i + 0.5) * RC - x) ** 2 + (Z0 + (j + 0.5) * RC - z) ** 2 < r * r) G[j * RW + i] = c; };
  const stroke = (P, w, c) => { for (let k = 1; k < P.length; k++) { const [ax, az] = P[k - 1], [bx, bz] = P[k], L = Math.hypot(bx - ax, bz - az) || 1e-6, ux = (bx - ax) / L, uz = (bz - az) / L; for (let s = 0; s < L; s += 24) { const e = Math.min(L, s + 24), x0 = ax + ux * s, z0 = az + uz * s, x1 = ax + ux * e, z1 = az + uz * e; for (let j = Math.max(0, Math.floor((Math.min(z0, z1) - w - Z0) / RC)); j <= Math.min(RH - 1, (Math.max(z0, z1) + w - Z0) / RC); j++) for (let i = Math.max(0, Math.floor((Math.min(x0, x1) - w - X0) / RC)); i <= Math.min(RW - 1, (Math.max(x0, x1) + w - X0) / RC); i++) { const x = X0 + (i + 0.5) * RC, z = Z0 + (j + 0.5) * RC, t = clamp((x - x0) * ux + (z - z0) * uz, 0, e - s), dx = x - x0 - ux * t, dz = z - z0 - uz * t; if (dx * dx + dz * dz < w * w) G[j * RW + i] = c; } } } };
  W.grass.forEach(P => fill(P, M.lawn)); W.retail.forEach(P => fill(P, M.lot)); W.lot.forEach(P => fill(P, M.lot)); W.dirt.forEach(P => fill(P, M.dirt)); W.court.forEach(P => fill(P, M.court));
  W.wash.forEach(P => stroke(P, 13, M.wash)); W.course.forEach(P => fill(P, M.rough)); W.isle.forEach(P => fill(P, M.gravel));
  W.fairway.forEach(P => fill(P, M.fair)); W.holes.forEach(h => stroke(h.P, 14, M.fair));
  W.dry.forEach(P => fill(P, M.wash)); W.water.forEach(P => fill(P, M.water)); W.isle.forEach(P => fill(P, M.gravel, M.water));
  W.holes.forEach(h => { disc(...h.pin, 11, M.green); disc(...h.tee, 6, M.fair); h.traps.forEach(t => disc(t.x, t.z, t.r, M.sand)); }); W.green.forEach(P => fill(P, M.green)); W.bunker.forEach(P => fill(P, M.sand));
  for (const r of W.roads) if (!'m'.includes(r.c)) stroke(r.P, r.w, 'fc'.includes(r.c) ? M.path : 'va'.includes(r.c) ? M.lot : M.road);
  for (const v of Object.values(VENUES)) fill([[v.x - v.a, v.z - v.b], [v.x + v.a, v.z - v.b], [v.x + v.a, v.z + v.b], [v.x - v.a, v.z + v.b]], M.court); { const v = VENUES.pool; fill([[v.x - 6, v.z - 13], [v.x + 6, v.z - 13], [v.x + 6, v.z + 13], [v.x - 6, v.z + 13]], M.water); }
  W.mat = (x, z) => { const i = (x - X0) / RC | 0, j = (z - Z0) / RC | 0; return i < 0 || j < 0 || i >= RW || j >= RH ? 0 : G[j * RW + i]; };
  W.G = G; W.RW = RW; W.RH = RH; W.RC = RC;
  /* ---------- heights: flat valley floor, golf mounds, sunken lakes and washes ---------- */
  const GW = Math.ceil((X1 - X0) / HC) + 1, GH = Math.ceil((Z1 - Z0) / HC) + 1, HY = new Float32Array(GW * GH), mk = f => { let a = new Float32Array(GW * GH), b = new Float32Array(GW * GH); for (let j = 0; j < GH; j++) for (let i = 0; i < GW; i++) { const ri = Math.min(RW - 1, i * 2), rj = Math.min(RH - 1, j * 2); a[j * GW + i] = f(G[rj * RW + ri]); } for (let n = 0; n < 2; n++) { for (let j = 0; j < GH; j++) for (let i = 0; i < GW; i++) { const k = j * GW + i; b[k] = (a[k] * 2 + a[i ? k - 1 : k] + a[i < GW - 1 ? k + 1 : k]) / 4; } for (let j = 0; j < GH; j++) for (let i = 0; i < GW; i++) { const k = j * GW + i; a[k] = (b[k] * 2 + b[j ? k - GW : k] + b[j < GH - 1 ? k + GW : k]) / 4; } } return a; };
  const mW = mk(c => +(c === M.water)), mC = mk(c => +(c >= M.rough && c <= M.sand)), mR = mk(c => +(c === M.road || c === M.lot)), mD = mk(c => +(c === M.wash)), mG = mk(c => +(c === M.green)), mS = mk(c => +(c === M.sand)), LV = new Float32Array(GW * GH).fill(-99);
  const base = (x, z) => noise2(x / 430, z / 430, 3) * 1.3;
  W.lakes = W.water.map(P => { const cx = P.reduce((s, p) => s + p[0], 0) / P.length, cz = P.reduce((s, p) => s + p[1], 0) / P.length, lv = base(cx, cz) - 0.55; let a = [1e9, 1e9, -1e9, -1e9]; for (const p of P) a = [Math.min(a[0], p[0]), Math.min(a[1], p[1]), Math.max(a[2], p[0]), Math.max(a[3], p[1])]; for (let j = Math.max(0, Math.floor((a[1] - 14 - Z0) / HC)); j <= Math.min(GH - 1, (a[3] + 14 - Z0) / HC); j++) for (let i = Math.max(0, Math.floor((a[0] - 14 - X0) / HC)); i <= Math.min(GW - 1, (a[2] + 14 - X0) / HC); i++) LV[j * GW + i] = lv; return { P, lv, box: a, cx, cz }; });
  for (let j = 0; j < GH; j++) for (let i = 0; i < GW; i++) {
    const k = j * GW + i, x = X0 + i * HC, z = Z0 + j * HC; let h = base(x, z); const c = mC[k] * (1 - clamp(mR[k] * 3, 0, 1)) * (1 - clamp(mW[k] * 4, 0, 1));
    if (c > 0.02) h += c * (1 - mG[k] * 0.85) * (0.9 + 1.5 * noise2(x / 34, z / 34, 7) + 0.8 * noise2(x / 15, z / 15, 9)) - mS[k] * 0.7;
    h -= 2.7 * mD[k] * (1 - clamp(mR[k] * 2, 0, 1)) + 0.0; const w = mW[k]; if (w > 0.01 && LV[k] > -90) h = w < 0.5 ? lerp(h, LV[k] + 0.05, step(0, 0.5, w)) : lerp(LV[k] + 0.05, LV[k] - 1.5, (w - 0.5) * 2); HY[k] = h;
  }
  for (const [n, v] of Object.entries(VENUES)) { v.y = base(v.x, v.z) + 0.1; const pool = n === 'pool'; for (let j = 0; j < GH; j++) { const z = Z0 + j * HC; if (Math.abs(z - v.z) > v.b + 12) continue; for (let i = 0; i < GW; i++) { const x = X0 + i * HC, d = Math.max(Math.abs(x - v.x) - v.a, Math.abs(z - v.z) - v.b); if (d > 10) continue; const k = j * GW + i; HY[k] = lerp(v.y, HY[k], step(4, 10, d)); if (pool && Math.abs(x - v.x) < 6.5 && Math.abs(z - v.z) < 13.5) { HY[k] = v.y - 1.7; } if (pool && d < 0) LV[k] = v.y - 0.3; } } }
  W.HY = HY; W.GW = GW; W.GH = GH; W.HC = HC;
  W.Hg = (x, z) => { let u = (x - X0) / HC, v = (z - Z0) / HC; u = clamp(u, 0, GW - 1.001); v = clamp(v, 0, GH - 1.001); const i = u | 0, j = v | 0, a = u - i, b = v - j, k = j * GW + i; return a + b < 1 ? HY[k] + (HY[k + 1] - HY[k]) * a + (HY[k + GW] - HY[k]) * b : HY[k + GW + 1] + (HY[k + GW] - HY[k + GW + 1]) * (1 - a) + (HY[k + 1] - HY[k + GW + 1]) * (1 - b); };
  W.ramps = RAMPS.map(([x, z, d, s]) => ({ x, z, h: d * Math.PI / 180, w: 3 * s, l: 5 * s, t: 1.75 * s }));
  W.H = (x, z, y) => { let h = W.Hg(x, z); for (const r of W.ramps) { const dx = x - r.x, dz = z - r.z; if (dx * dx + dz * dz > 100) continue; const s = Math.sin(r.h), c = Math.cos(r.h), u = dx * c - dz * s, v = dx * s + dz * c; if (Math.abs(u) < r.w && Math.abs(v) < r.l) { const t = W.Hg(r.x, r.z) + (v + r.l) / (2 * r.l) * r.t; if (y == null || y > t - 0.8) h = Math.max(h, t); } } return h; };
  W.waterAt = (x, z) => { if (W.mat(x, z) !== M.water) return null; const i = clamp(Math.round((x - X0) / HC), 0, GW - 1), j = clamp(Math.round((z - Z0) / HC), 0, GH - 1), l = LV[j * GW + i]; return l > -90 ? l : null; };
  /* ---------- road graph: one node per map vertex ---------- */
  const N = [], id = new Map(), node = p => { const k = Math.round(p[0] * 10) + ',' + Math.round(p[1] * 10); let i = id.get(k); if (i == null) { i = N.length; id.set(k, i); N.push({ i, x: p[0], z: p[1], e: [], deg: 0, w: 0 }); } return N[i]; };
  const COST = { r: 1.1, t: 1, s: 1, p: 1, v: 1.7 };
  for (const r of W.roads) { if (!COST[r.c]) continue; for (let k = 1; k < r.P.length; k++) { const a = node(r.P[k - 1]), b = node(r.P[k]), l = Math.hypot(a.x - b.x, a.z - b.z); if (l < 0.05) continue; a.e.push({ to: b.i, l, r, ok: r.one >= 0 }); b.e.push({ to: a.i, l, r, ok: r.one <= 0 }); if (r.c !== 'v') { a.deg++; b.deg++; a.w = Math.max(a.w, r.w); b.w = Math.max(b.w, r.w); } } }
  // keep the largest connected piece for routing
  const comp = new Int32Array(N.length).fill(-1); let best = 0, bc = 0; for (let s = 0, c = 0; s < N.length; s++) { if (comp[s] >= 0) continue; const st = [s]; comp[s] = c; let n = 0; while (st.length) { const u = st.pop(); n++; for (const e of N[u].e) if (comp[e.to] < 0) { comp[e.to] = c; st.push(e.to); } } if (n > best) { best = n; bc = c; } c++; }
  W.nodes = N; W.main = i => comp[i] === bc;
  const ng = new Map(), gk = (x, z) => Math.floor((x - X0) / 40) * 1000 + Math.floor((z - Z0) / 40); for (const n of N) if (comp[n.i] === bc) { const k = gk(n.x, n.z); (ng.get(k) || ng.set(k, []).get(k)).push(n); }
  /* closest point on a road. cls limits the road classes */
  W.near = (x, z, cls = 'rtsp', R = 3) => { let bd = 1e9, o = null; for (let r = 0; r <= R; r++) { for (let a = -r; a <= r; a++) for (let b = -r; b <= r; b++) { if (Math.max(Math.abs(a), Math.abs(b)) !== r) continue; for (const n of ng.get(gk(x + a * 40, z + b * 40)) || []) for (const e of n.e) { if (!cls.includes(e.r.c)) continue; const m = N[e.to], dx = m.x - n.x, dz = m.z - n.z, t = clamp(((x - n.x) * dx + (z - n.z) * dz) / (e.l * e.l), 0, 1), px = n.x + dx * t, pz = n.z + dz * t, d = Math.hypot(px - x, pz - z); if (d < bd) { bd = d; o = { x: px, z: pz, d, r: e.r, h: Math.atan2(dx, dz), a: n.i, b: e.to }; } } } if (o && bd < r * 40) break; } return o; };
  W.street = (x, z) => { const n = W.near(x, z, 'rtsp', 2); return n && n.d < 45 ? W.names[n.r.n] : ''; };
  /* A* along the streets, returning points from (x,z) to (tx,tz) */
  W.route = (x, z, tx, tz) => {
    const s = W.near(x, z, 'rtspv', 12), t = W.near(tx, tz, 'rtspv', 12); if (!s || !t) return [[x, z], [tx, tz]]; const g = new Map(), from = new Map(), H = []; const push = (f, i) => { H.push([f, i]); let k = H.length - 1; while (k) { const p = (k - 1) >> 1; if (H[p][0] <= H[k][0]) break; [H[p], H[k]] = [H[k], H[p]]; k = p; } }, pop = () => { const r = H[0], l = H.pop(); if (H.length) { H[0] = l; let k = 0; for (;;) { let c = k * 2 + 1; if (c >= H.length) break; if (c + 1 < H.length && H[c + 1][0] < H[c][0]) c++; if (H[k][0] <= H[c][0]) break; [H[c], H[k]] = [H[k], H[c]]; k = c; } } return r; };
    for (const i of [s.a, s.b]) { g.set(i, Math.hypot(N[i].x - s.x, N[i].z - s.z)); push(g.get(i), i); } const T = new Set([t.a, t.b]); let end = -1, it = 0;
    while (H.length && it++ < 60000) { const [, u] = pop(); if (T.has(u)) { end = u; break; } const gu = g.get(u); for (const e of N[u].e) { const c = gu + e.l * COST[e.r.c] * (e.ok ? 1 : 1.15); if (c < (g.get(e.to) ?? 1e12)) { g.set(e.to, c); from.set(e.to, u); push(c + Math.hypot(N[e.to].x - tx, N[e.to].z - tz), e.to); } } }
    const P = [[t.x, t.z]]; for (let u = end, k = 0; u != null && u >= 0 && k < 5000; u = from.get(u), k++) P.push([N[u].x, N[u].z]); P.push([s.x, s.z]); P.reverse(); if (Math.hypot(t.x - tx, t.z - tz) > 6) P.push([tx, tz]); return P;
  };
  /* ---------- houses ---------- */
  W.houses = D.houses.map(([x, z, w, d, h, kind, dr], i) => { h /= 100; const r = k => hash(i, k), o = { i, x: x / 10, z: z / 10, w: w / 10, d: d / 10, h, kind, dr: dr / 10, s: Math.sin(h), c: Math.cos(h) }; if (!kind) { o.g = r(1) < 0.5 ? -1 : 1; o.gw = Math.min(5.8, o.w * 0.45); o.gx = o.g * (o.w / 2 - o.gw / 2 - 0.1); o.wall = r(2) * 7 | 0; o.roof = r(3) < 0.16 ? 'flat' : r(3) < 0.62 ? 'tile' : 'shingle'; o.rc = r(4) * 4 | 0; o.door = r(5) * 6 | 0; o.lawn = r(6) < 0.16; o.yard = r(7) * 5 | 0; o.pool = r(8) < 0.24 && o.d > 10; } return o; });
  W.loc = (o, x, z) => [o.x + x * o.c + z * o.s, o.z - x * o.s + z * o.c];
  W.blds = D.blds.map(([bt, am, lv, rx, rz, F], i) => { const P = pts(F), a = Math.abs(area(P)); let b = [1e9, 1e9, -1e9, -1e9]; for (const p of P) b = [Math.min(b[0], p[0]), Math.min(b[1], p[1]), Math.max(b[2], p[0]), Math.max(b[3], p[1])]; const ht = am === 'stadium' ? 11 : am === 'theatre' ? 12 : bt === 'apar' || bt === 'terr' ? Math.max(6.4, lv * 3.1) : lv ? lv * 3.6 + 1 : a > 9000 ? 10 : a > 2500 ? 8.5 : a > 700 ? 6 : 4.6; return { i, bt, am, P, a, ht, box: b, x: (b[0] + b[2]) / 2, z: (b[1] + b[3]) / 2, rx: rx / 10, rz: rz / 10 }; });
  /* ---------- chunk index ---------- */
  const NX = Math.ceil((X1 - X0) / CH), NZ = Math.ceil((Z1 - Z0) / CH), chunks = Array.from({ length: NX * NZ }, (_, i) => ({ i, cx: i % NX, cz: i / NX | 0, x: X0 + (i % NX) * CH, z: Z0 + (i / NX | 0) * CH, houses: [], blds: [], roads: [], walls: [], areas: [], holes: [], items: null })); W.NX = NX; W.NZ = NZ; W.chunks = chunks;
  W.chunkAt = (x, z) => { const a = Math.floor((x - X0) / CH), b = Math.floor((z - Z0) / CH); return a < 0 || b < 0 || a >= NX || b >= NZ ? null : chunks[b * NX + a]; };
  const span = (b, m, f) => { for (let j = Math.max(0, Math.floor((b[1] - m - Z0) / CH)); j <= Math.min(NZ - 1, Math.floor((b[3] + m - Z0) / CH)); j++) for (let i = Math.max(0, Math.floor((b[0] - m - X0) / CH)); i <= Math.min(NX - 1, Math.floor((b[2] + m - X0) / CH)); i++) f(chunks[j * NX + i]); }, bb = P => { let a = [1e9, 1e9, -1e9, -1e9]; for (const p of P) a = [Math.min(a[0], p[0]), Math.min(a[1], p[1]), Math.max(a[2], p[0]), Math.max(a[3], p[1])]; return a; };
  W.houses.forEach(o => W.chunkAt(o.x, o.z)?.houses.push(o)); W.blds.forEach(o => W.chunkAt(o.x, o.z)?.blds.push(o)); W.roads.forEach(r => span(bb(r.P), r.w + 3, c => c.roads.push(r))); W.holes.forEach(h => span(bb(h.P), 30, c => c.holes.push(h)));
  for (const k of ['village', 'retail', 'school', 'grass', 'lot', 'dirt', 'court', 'course', 'dry', 'water', 'isle', 'fairway', 'green', 'bunker', 'tee', 'pool', 'scrub']) W[k].forEach(P => span(bb(P), 2, c => c.areas.push([k, P]))); W.wash.forEach(P => span(bb(P), 16, c => c.areas.push(['wash', P])));
  /* ---------- block walls behind the houses that back on to big streets ---------- */
  const HG = new Map(); for (const o of W.houses) { const k = gk(o.x, o.z); (HG.get(k) || HG.set(k, []).get(k)).push(o); }
  W.houseNear = (x, z, f = () => true, R = 6) => { let b = null, bd = 1e9; for (let r = 0; r <= R; r++) { for (let a = -r; a <= r; a++) for (let c = -r; c <= r; c++) if (Math.max(Math.abs(a), Math.abs(c)) === r) for (const o of HG.get(gk(x + a * 40, z + c * 40)) || []) { const d = Math.hypot(o.x - x, o.z - z); if (d < bd && !o.kind && f(o)) { bd = d; b = o; } } if (b && bd < r * 40) break; } return b; };
  for (const r of W.roads) { if (!'spt'.includes(r.c)) continue; for (let k = 1, car = 0; k < r.P.length; k++) { const [ax, az] = r.P[k - 1], [bx, bz] = r.P[k], L = Math.hypot(bx - ax, bz - az), ux = (bx - ax) / L, uz = (bz - az) / L; for (let s = 4 - car; s < L; s += 8) for (const q of r.one ? [1] : [-1, 1]) { const off = r.w + 5.2, x = ax + ux * s - uz * q * off, z = az + uz * s + ux * q * off, m = W.mat(x, z); if (m !== M.gravel) continue; let bad = false; for (const e of [-6, -3, 0, 3, 6]) for (const f of [-2, 2.5]) { const c = W.mat(x + ux * e - uz * q * f, z + uz * e + ux * q * f); if (c === M.road || c === M.lot || c === M.path || c === M.water) bad = true; } if (bad) continue; const hn = W.houseNear(x, z, () => true, 1); if (!hn || Math.hypot(hn.x - x, hn.z - z) > 26) continue; if (hn.s * (x - hn.x) + hn.c * (z - hn.z) > Math.abs(hn.c * (x - hn.x) - hn.s * (z - hn.z)) && hn.dr > 0 && hn.dr < 12) continue; const u = (x - hn.x) * hn.c - (z - hn.z) * hn.s, v = (x - hn.x) * hn.s + (z - hn.z) * hn.c; if (Math.abs(u) < hn.w / 2 + 2 && Math.abs(v) < hn.d / 2 + 2) continue; W.chunkAt(x, z)?.walls.push({ x, z, h: Math.atan2(ux, uz), l: 8.1 }); } car = 0; } }
  /* ---------- solid things ---------- */
  const SC = 24, SH = new Map(), sk = (x, z) => Math.floor((x - X0) / SC) * 4096 + Math.floor((z - Z0) / SC), put = (b, o) => { for (let a = Math.floor((b[0] - 2 - X0) / SC); a <= Math.floor((b[2] + 2 - X0) / SC); a++) for (let c = Math.floor((b[1] - 2 - Z0) / SC); c <= Math.floor((b[3] + 2 - Z0) / SC); c++) { const k = a * 4096 + c; (SH.get(k) || SH.set(k, []).get(k)).push(o); } };
  const obb = (x, z, h, a, b, extra) => { const r = Math.hypot(a, b), o = { t: 1, x, z, s: Math.sin(h), c: Math.cos(h), a, b, ...extra }; put([x - r, z - r, x + r, z + r], o); return o; };
  W.houses.forEach(o => { if (o.kind !== 9) obb(o.x, o.z, o.h, o.w / 2, o.d / 2, { ht: 4 }); }); chunks.forEach(c => c.walls.forEach(w => obb(w.x, w.z, w.h, 0.15, w.l / 2, { ht: 1.9 })));
  W.blds.forEach(o => { if (o.am === 'stadium' && o.a > 3000) { /* the seating bowl is still solid */ } o.P.forEach((p, i) => { const q = o.P[(i + 1) % o.P.length]; put([Math.min(p[0], q[0]), Math.min(p[1], q[1]), Math.max(p[0], q[0]), Math.max(p[1], q[1])], { t: 2, x: p[0], z: p[1], x2: q[0], z2: q[1], ht: o.ht }); }); });
  W.addBox = obb; W.venues = VENUES; for (const [n, x, z, a, b] of [['charlies', 0, -4, 7, 5], ['grill', 0, -4, 7, 5]]) { const v = VENUES[n]; obb(v.x + x, v.z + z, 0, a, b, { ht: 5 }); }
  obb(VENUES.billiards.x, VENUES.billiards.z, 0, 0.9, 1.6, { ht: 1 }); for (const n of ['tennis', 'pickle']) { const v = VENUES[n]; for (const q of n === 'tennis' ? [[0, 0]] : [[-8, -8], [8, -8], [-8, 8], [8, 8]]) obb(v.x + q[0], v.z + q[1], 0, n === 'tennis' ? 6.4 : 3.4, 0.08, { ht: 1 }); }
  /* freeway piers */
  W.piers = []; for (const r of W.roads) if (r.c === 'm') { let acc = 0; for (let k = 1; k < r.P.length; k++) { const [ax, az] = r.P[k - 1], [bx, bz] = r.P[k], L = Math.hypot(bx - ax, bz - az); for (let s = 30 - acc; s < L; s += 30) { const x = lerp(ax, bx, s / L), z = lerp(az, bz, s / L); acc = L - s; const m = W.mat(x, z); if (m === M.road || m === M.path) continue; W.piers.push({ x, z, h: Math.atan2(bx - ax, bz - az) }); put([x - 1.2, z - 1.2, x + 1.2, z + 1.2], { t: 0, x, z, r: 1.2, ht: 8 }); } if (L < 30 - acc) acc += L; } }
  /* push a circle out of everything solid; cb(nx, nz, depth, what) */
  W.collide = (x, z, r, y, cb) => {
    for (const o of SH.get(sk(x, z)) || []) {
      if (y != null && y > W.Hg(o.x, o.z) + o.ht) continue;
      if (o.t === 1) { const dx = x - o.x, dz = z - o.z, u = dx * o.c - dz * o.s, v = dx * o.s + dz * o.c, cu = clamp(u, -o.a, o.a), cv = clamp(v, -o.b, o.b); let nu = u - cu, nv = v - cv, d = Math.hypot(nu, nv); if (d > r) continue; let p; if (d < 1e-4) { const pu = o.a - Math.abs(u), pv = o.b - Math.abs(v); if (pu < pv) { nu = Math.sign(u) || 1; nv = 0; p = pu + r; } else { nu = 0; nv = Math.sign(v) || 1; p = pv + r; } } else { nu /= d; nv /= d; p = r - d; } cb(nu * o.c + nv * o.s, -nu * o.s + nv * o.c, p, o); }
      else if (o.t === 2) { const ex = o.x2 - o.x, ez = o.z2 - o.z, t = clamp(((x - o.x) * ex + (z - o.z) * ez) / (ex * ex + ez * ez || 1), 0, 1), dx = x - o.x - ex * t, dz = z - o.z - ez * t, d = Math.hypot(dx, dz); if (d < r) cb(dx / (d || 1), dz / (d || 1), r - d, o); }
      else { const dx = x - o.x, dz = z - o.z, d = Math.hypot(dx, dz), R = r + o.r; if (d < R) cb(dx / (d || 1), dz / (d || 1), R - d, o); }
    }
    const c0 = Math.floor((x - 3 - X0) / CH), c1 = Math.floor((x + 3 - X0) / CH), d0 = Math.floor((z - 3 - Z0) / CH), d1 = Math.floor((z + 3 - Z0) / CH);
    for (let a = c0; a <= c1; a++) for (let b = d0; b <= d1; b++) { const c = a >= 0 && b >= 0 && a < NX && b < NZ && chunks[b * NX + a]; if (!c || !c.items) continue; for (const e of c.cells.get(Math.floor(x / 8) * 9973 + Math.floor(z / 8)) || []) { if (e.off) continue; const K = KIND[e.k], dx = x - e.x, dz = z - e.z, R = r + K.r * (K.fix ? 1 : e.s), d2 = dx * dx + dz * dz; if (d2 < R * R && (y == null || y < e.y + K.h)) { const d = Math.sqrt(d2) || 1; cb(dx / d, dz / d, R - d, e); } } }
  };
  W.free = (x, z, r = 1.5) => { let ok = W.waterAt(x, z) == null; W.collide(x, z, r, null, () => { ok = false; }); return ok; };
  /* ---------- plants, yard art and street furniture for one chunk ---------- */
  const poi = {}; for (const [k, x, z] of D.poi) { const c = W.chunkAt(x / 10, z / 10); if (c) (c.poi ||= []).push([k, x / 10, z / 10]); (poi[k] ||= []).push([x / 10, z / 10]); } W.poi = poi;
  W.items = c => {
    if (c.items) return c.items; const R = rng(c.i * 7919 + 13), L = c.items = [], cells = c.cells = new Map();
    const add = (k, x, z, s = 1, r = R() * 6.28, o) => { if (x < c.x - 30 || z < c.z - 30 || x > c.x + CH + 30 || z > c.z + CH + 30) return null; const e = { k, x, z, y: W.Hg(x, z), s, r, c: R(), off: 0, ch: c, ...o }; L.push(e); if (KIND[k].r) { const q = KIND[k].r * s + 2; for (let a = Math.floor((x - q) / 8); a <= Math.floor((x + q) / 8); a++) for (let b = Math.floor((z - q) / 8); b <= Math.floor((z + q) / 8); b++) { const key = a * 9973 + b; (cells.get(key) || cells.set(key, []).get(key)).push(e); } } return e; };
    const soft = (x, z, r = 1) => { for (const [a, b] of [[0, 0], [r, 0], [-r, 0], [0, r], [0, -r]]) { const m = W.mat(x + a, z + b); if (m === M.road || m === M.lot || m === M.path || m === M.water || m === M.green || m === M.court) return false; } return true; }, clear = (x, z, r) => { let ok = true; W.collide(x, z, r, null, () => { ok = false; }); return ok; };
    for (const o of c.houses) {
      if (o.kind) continue; const at = (x, z) => W.loc(o, x, z), F = o.d / 2, fr = Math.min(o.dr, 9), yd = -o.g, tryAdd = (k, x, z, s, r, ex) => { const [a, b] = at(x, z); if (soft(a, b, 0.6)) return add(k, a, b, s, r, ex); };
      if (fr > 2) {
        { const [a, b] = at(o.gx - o.g * (o.gw / 2 + 0.9), F + o.dr - 0.3); if (W.mat(a, b) !== M.road) add('mailbox', a, b, 1, o.h); }
        const big = R(), bx = yd * o.w * 0.28; if (big < 0.2) tryAdd('saguaro', bx, F + fr * 0.55, R.range(0.8, 1.3)); else if (big < 0.42) tryAdd('paloverde', bx, F + fr * 0.6, R.range(0.6, 0.85)); else if (big < 0.6) tryAdd('fanpalm', bx, F + fr * 0.55, R.range(0.45, 0.95)); else if (big < 0.72) tryAdd('citrus', bx, F + fr * 0.55, R.range(0.7, 0.95)); else if (big < 0.84) tryAdd('datepalm', bx, F + fr * 0.55, R.range(0.55, 0.8)); else tryAdd('ocotillo', bx, F + fr * 0.5, R.range(0.8, 1.1));
        for (let i = 0, n = 2 + R() * 4 | 0; i < n; i++) tryAdd(R.pick(['barrel', 'agave', 'agave', 'boulder', 'bush', 'pear', 'bush']), yd * R.range(0.02, 0.48) * o.w, F + R.range(0.9, fr - 0.6), R.range(0.7, 1.2));
        const art = R(); if (art < 0.17) for (let i = 0; i < 3; i++) tryAdd('flamingo', yd * o.w * (0.12 + i * 0.07), F + fr * 0.8, R.range(0.9, 1.1), o.h + R.range(-1, 1)); else if (art < 0.34) for (let i = 0; i < 2; i++) tryAdd('gnome', yd * o.w * (0.1 + i * 0.1), F + fr * 0.75, 1, o.h + R.range(-0.4, 0.4)); else if (art < 0.42) tryAdd('flag', yd * o.w * 0.12, F + fr * 0.6, 1, 0); else if (art < 0.48) tryAdd('windmill', yd * o.w * 0.3, F + fr * 0.75, 1, o.h);
        if (R() < 0.13) { const [a, b] = at(o.gx + o.g * 0.2, F + o.dr * 0.72); if (o.dr > 3.5) for (const q of [-0.45, 0.45]) { const [a2, b2] = at(o.gx - o.g * (o.gw / 2 + 0.2) + q, F + o.dr - 0.6); add('bin', a2, b2, 1, o.h, { c: q < 0 ? 0 : 0.9 }); } }
        if (R() < 0.3 && o.dr > 4.8) { const [a, b] = at(o.gx - 1.2, F + 2.6); add(R() < 0.45 ? 'pcart' : 'pcar', a, b, 1, o.h + (R() < 0.5 ? Math.PI : 0)); }
      }
      if (R() < 0.5) tryAdd(R.pick(['citrus', 'fanpalm', 'paloverde', 'bush', 'citrus']), R.range(-0.4, 0.4) * o.w, -F - R.range(3, 6), R.range(0.6, 0.9)); if (o.pool) tryAdd('umbrella', o.w * 0.34, -F - 3.4, 1);
    }
    for (const r of c.roads) {
      const big = 'spt'.includes(r.c), gap = big ? 21 : r.c === 'r' ? 58 : r.c === 'l' ? 34 : 0; if (!gap && r.c !== 'v' && r.c !== 'a' && r.c !== 'c') continue; let k = 0, acc = r.i % 5 * 3;
      for (let i = 1; i < r.P.length; i++) { const [ax, az] = r.P[i - 1], [bx, bz] = r.P[i], l = Math.hypot(bx - ax, bz - az), st = gap || (r.c === 'a' ? 26 : r.c === 'c' ? 16 : 40), ux = (bx - ax) / l, uz = (bz - az) / l; let s = acc; for (; s < l; s += st) { k++; const x0 = ax + ux * s, z0 = az + uz * s; if (x0 < c.x || z0 < c.z || x0 >= c.x + CH || z0 >= c.z + CH) continue; const q = r.one ? 1 : k & 1 ? 1 : -1, P = o => [x0 - uz * q * o, z0 + ux * q * o];
        if (r.c === 'a') { if (R() < 0.6) for (const w of [-1, 1]) for (let n = 0; n < 5; n++) if (R() < 0.42) { const o = w * 5.4, e = n * 2.85 + 1.4, x = x0 - uz * o + ux * e, z = z0 + ux * o + uz * e; if (W.mat(x, z) === M.lot && clear(x, z, 2.2)) add(R() < 0.09 ? 'pcart' : 'pcar', x, z, 1, Math.atan2(ux, uz) + Math.PI / 2 + (R() < 0.5 ? Math.PI : 0)); } continue; }
        if (r.c === 'c') { const [x, z] = P(r.w + 2 + R() * 4); if (soft(x, z) && clear(x, z, 1.5)) add(R.pick(['bush', 'paloverde', 'saguaro', 'bush', 'boulder', 'mesquite']), x, z, R.range(0.6, 1)); continue; }
        if (r.c === 'v') { const [x, z] = P(r.w + 1.8); if (soft(x, z) && clear(x, z, 1.5)) add('fanpalm', x, z, R.range(0.6, 0.9)); continue; }
        const lamp = big ? k % 3 === 0 : true, [x, z] = P(lamp ? r.w + 0.9 : r.w + 3.1); if (W.mat(x, z) === M.road || W.mat(x, z) === M.lot || !clear(x, z, 1.2)) continue; if (lamp) add('lamp', x, z, big ? 1.25 : 0.9, Math.atan2(x0 - x, z0 - z)); else if (soft(x, z, 0.8)) { const kd = ['fanpalm', 'fanpalm', 'datepalm', 'paloverde', 'mesquite'][r.n * 7 % 5]; add(kd, x, z, R.range(0.75, 1.05)); const [x2, z2] = P(r.w + 2.6), e = 5; if (soft(x2 + ux * e, z2 + uz * e)) add(R.pick(['agave', 'bush', 'barrel', 'boulder']), x2 + ux * e, z2 + uz * e, 1); } } acc = s - l; }
    }
    for (const [k, x, z] of c.poi || []) { if (k === 'stop') { const n = W.near(x, z, 'rtsp', 1); if (n) { const d = n.r.w + 0.9, s = Math.sin(n.h), q = Math.cos(n.h); const [a, b] = [n.x + q * d, n.z - s * d]; if (W.mat(a, b) !== M.road) add('stop', a, b, 1, n.h); } } else if (k === 'traffic_sign') { const n = W.near(x, z, 'tsp', 1); if (n) for (const q of [-1, 1]) { const d = n.r.w + 1.2, a = n.x - Math.cos(n.h) * d * q, b = n.z + Math.sin(n.h) * d * q; if (W.mat(a, b) !== M.road && !L.some(e => e.k === 'signal' && Math.hypot(e.x - a, e.z - b) < 9)) { add('signal', a, b, 1, Math.atan2(n.x - a, n.z - b)); break; } } } else if (k === 'tree') { if (soft(x, z) && clear(x, z, 1)) add(R.pick(['mesquite', 'paloverde', 'fanpalm']), x, z, R.range(0.8, 1.1)); } else if (k === 'bus_stop') { if (soft(x, z) && clear(x, z, 1.4)) add('bench', x, z, 1); } }
    /* open ground: desert scrub, course trees, washes */
    for (let n = 0; n < 150; n++) { const x = c.x + R() * CH, z = c.z + R() * CH, m = W.mat(x, z); if (m === M.rough) { if (R() < 0.42 && soft(x, z, 2) && [W.mat(x + 5, z), W.mat(x - 5, z), W.mat(x, z + 5), W.mat(x, z - 5)].every(q => q !== M.fair && q !== M.sand) && clear(x, z, 3)) add(R.pick(['mesquite', 'eucalyptus', 'fanpalm', 'mesquite', 'datepalm', 'bush', 'paloverde']), x, z, R.range(0.8, 1.25)); } else if (m === M.wash) { if (R() < 0.5) add(R.pick(['bush', 'bush', 'boulder', 'mesquite']), x, z, R.range(0.6, 1.1)); } else if (m === M.gravel && soft(x, z, 2)) { const hn = W.houseNear(x, z, () => true, 1); if ((!hn || Math.hypot(hn.x - x, hn.z - z) > 24) && clear(x, z, 2)) add(R.pick(['bush', 'saguaro', 'bush', 'barrel', 'paloverde', 'ocotillo', 'boulder', 'pear', 'agave', 'bush']), x, z, R.range(0.7, 1.25)); } }
    for (const h of c.holes) { const [x, z] = h.pin; if (W.chunkAt(x, z) === c) add('pin', x, z, 1, h.h); for (const s of [-2, 2]) { const [a, b] = h.tee, nx = Math.cos(h.h) * s, nz = -Math.sin(h.h) * s; if (W.chunkAt(a, b) === c) add('teemark', a + nx, b + nz, 1); } if (hash(h.ref, c.i) < 0.5 && W.chunkAt(...h.tee) === c) add('pcart', h.tee[0] + 9, h.tee[1] + 4, 1, R() * 6); }
    return L;
  };
  return W;
}
/* r: collision radius (0 = none), h: height for jumping over, hp: speed needed to break it loose (0 = never moves), far: draw distance, pts: property damage in dollars, name: for the damage report */
export const KIND = {
  fanpalm: { r: 0.3, h: 9, far: 620 }, datepalm: { r: 0.42, h: 6, far: 520 }, paloverde: { r: 0.3, h: 5, far: 480 }, mesquite: { r: 0.35, h: 6, far: 520 }, eucalyptus: { r: 0.4, h: 9, far: 560 }, citrus: { r: 0.3, h: 3, far: 320 },
  saguaro: { r: 0.4, h: 4, far: 380 }, ocotillo: { r: 0.3, h: 2, far: 240, hp: 5, pts: 40, name: 'Ocotillo' }, barrel: { r: 0.4, h: 0.6, far: 150, hp: 4, pts: 25, name: 'Barrel cactus' }, agave: { r: 0, h: 0.6, far: 150 }, pear: { r: 0, h: 0.8, far: 170 }, bush: { r: 0, h: 1, far: 260 }, boulder: { r: 0.6, h: 0.7, far: 190 },
  mailbox: { r: 0.25, h: 1.2, far: 190, hp: 4, pts: 60, name: 'Mailbox' }, flamingo: { r: 0.3, h: 1, far: 150, hp: 1, pts: 20, name: 'Lawn flamingo' }, gnome: { r: 0.3, h: 0.7, far: 120, hp: 1, pts: 35, name: 'Garden gnome' }, flag: { r: 0.12, h: 6, far: 300, hp: 8, pts: 90, name: 'Flagpole' }, windmill: { r: 0.3, h: 2.4, far: 200, hp: 3, pts: 45, name: 'Decorative windmill' }, bin: { r: 0.4, h: 1.1, far: 180, hp: 2, pts: 15, name: 'Recycling bin' }, umbrella: { r: 0.3, h: 2.2, far: 220, hp: 3, pts: 30, name: 'Patio set' },
  lamp: { r: 0.16, h: 6, far: 380, fix: 1 }, stop: { r: 0.1, h: 2.4, far: 200, hp: 5, pts: 110, name: 'Stop sign' }, signal: { r: 0.25, h: 7, far: 420, fix: 1 }, bench: { r: 0.8, h: 0.8, far: 200, hp: 6, pts: 70, name: 'Bus bench' }, pin: { r: 0.08, h: 2.6, far: 420, hp: 2, pts: 25, name: 'Flagstick' }, teemark: { r: 0, h: 0.2, far: 90 },
  pcar: { r: 1.25, h: 1.5, far: 330, fix: 1 }, pcart: { r: 0.95, h: 1.9, far: 260, fix: 1 }, cone: { r: 0.25, h: 0.7, far: 160, hp: 1, pts: 5, name: 'Traffic cone' },
};
export { wrapPi };
