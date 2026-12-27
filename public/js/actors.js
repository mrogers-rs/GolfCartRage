/* Everything that moves: the player's cart (handling from Golf Cart Racing, retuned for open streets), walking, traffic, seniors and the HOA. No rendering. */
import { runPose } from './athlete.js';
import { clamp, lerp, rng, wrapPi } from './util.js';
import { CARTS } from './carts.js';
import { KIND, M, CH } from './world.js';
import { NJ, pose, knock, stepGolfer } from './golfers.js';
import { QUIPS } from './quips.js';

const G = 20, R = rng((Math.random() * 1e9) | 0);
export const newCart = (spec, x, z, h) => ({ spec, x, z, h, y: 0, vx: 0, vz: 0, vy: 0, w: 0, air: 0, pg: 0, rz: 0, roll: 0, rv: 0, pitch: 0, pv: 0, dv: 0, dvv: 0, fw: 0, lt: 0, aL: 0, cd: 0, gh0: 0, resp: 0, boost: 0, steer: 0, hurt: 0 });
/* which model a parked cart is */
export const PARKED = [0, 1, 2, 3, 5, 0, 1, 4], parkedCart = e => PARKED[(e.c * 997 | 0) % PARKED.length];
export const newPed = (x, z, h, kind, o) => Object.assign({ x, z, y: 0, h, kind, ph: R() * 20, sc: R.range(0.92, 1.06), panic: 0, down: 0, J: new Float32Array(NJ * 3), V: new Float32Array(NJ * 3), C: new Float32Array(6), rest: null, club: kind === 'swing' || kind === 'putt', bag: false, props: [], look: (R() * 1e6) | 0, bx: -0.95, bz: -0.35, bh: 0, off: 1.6, said: 0 }, o);

export function createSim(W) {
  const S = { W, me: null, foot: null, onFoot: false, traffic: [], peds: [], posse: [], fx: [], ev: [], heat: 0, busted: 0, seen: 0, rage: 30, fuel: 100, wear: 0, clock: 0, freeze: false, calm: false, combo: 0, comboT: 0, dist: 0, left: null, maxTraffic: 26, maxPeds: 26 };
  const emit = (t, o) => S.ev.push({ t, ...o }); S.emit = emit;
  const place = o => { o.y = o.gh0 = W.H(o.x, o.z); o.vy = o.air = 0; }; S.place = place;
  S.spawnMe = (spec, x, z, h) => { S.me = newCart(spec, x, z, h); place(S.me); S.foot ||= newPed(x, z, h, 'idle', { sc: 1, look: 0, me: 1 }); S.onFoot = false; };

  /* ---------- cart physics ---------- */
  function vertical(o, dt, f0, f1) {
    const gp = Math.atan2(W.H(o.x - f0 * 1.2, o.z - f1 * 1.2, o.y) - W.H(o.x + f0 * 1.2, o.z + f1 * 1.2, o.y), 2.4), gr = Math.atan2(W.H(o.x + f1 * 0.8, o.z - f0 * 0.8, o.y) - W.H(o.x - f1 * 0.8, o.z + f0 * 0.8, o.y), 1.6); o.vy -= G * dt; o.y += o.vy * dt; const gh = W.H(o.x, o.z, o.y + 0.6); let land = 0;
    if (o.y <= gh || (o.air === 0 && o.y - gh < 0.09)) { if (o.air > 0.22) land = o.air; const gv = (gh - o.gh0) / Math.max(dt, 1e-3); o.y = gh; o.vy = clamp(gv, -22, 11); o.air = 0; o.pg += (gp - o.pg) * Math.min(1, 12 * dt); o.rz += (gr - o.rz) * Math.min(1, 10 * dt); } else { o.air += dt; o.rz *= Math.exp(-2 * dt); } o.gh0 = gh; return land;
  }
  S.stepCart = (o, dt, c) => { // c: s(teer) -1..1 right positive, g(as), b(rake), l(ean), boost
    if (o.resp > 0) { o.resp -= dt; if (o.resp <= 0) { const n = W.near(o.x, o.z, 'rtspv', 12); if (n) { o.x = n.x; o.z = n.z; o.h = Math.abs(wrapPi(n.h - o.h)) < 1.6 ? n.h : n.h + Math.PI; } Object.assign(o, { vx: 0, vz: 0, w: 0, fw: 0 }); place(o); if (o === S.me) emit('respawn'); } return; }
    const sp = o.spec, f0 = Math.sin(o.h), f1 = Math.cos(o.h); let fw = o.vx * f0 + o.vz * f1, lt = o.vx * f1 - o.vz * f0; const m = W.mat(o.x, o.z); o.mat = m; const b = c.boost ? 0.42 : 0; o.boost = c.boost ? 1 : 0;
    const pen = m === M.sand ? 0.55 * (1 - sp.sand) : m === M.gravel ? 0.17 * (1 - sp.rough) : m === M.wash ? 0.3 * (1 - sp.rough) : m === M.rough || m === M.lawn ? 0.2 * (1 - sp.rough) : m === M.dirt ? 0.08 : 0, top = sp.top * 0.8 * (1 - pen) * (1 + b) * (o.slow || 1);
    if (o.air < 0.12) {
      let a = 0; const u = clamp(fw / top, 0, 1); if (c.g || b) a += (sp.acc * 0.82 * (sp.ev ? (1 - u ** 1.7) * (1 + 0.3 * Math.max(0, 1 - fw / 12)) : (1 - u ** 2.6) * (0.78 + 0.22 * clamp(fw / 9, 0, 1))) + b * 40 * (1 - u * u)) * (typeof c.g === 'number' ? Math.max(c.g, b ? 0.8 : 0) : 1); if (c.b) a -= fw > 0.5 ? 27 : 9; a -= fw * 0.03 + (c.g || c.b ? 0 : Math.sign(fw) * 2.2) + Math.max(0, fw - top) * (pen > 0.1 ? 1.5 : 0.8); a += G * 0.6 * Math.sin(o.pg);
      fw += a * dt; if (fw < -8) fw = -8; if (!c.g && !c.b && !b && Math.abs(fw) < 0.4) fw = 0; o.aL = a; const sf = clamp(fw / 4.2, -1, 1) / (1 + Math.abs(fw) / 17), tgt = -c.s * sp.steer * 1.12 * sf * (c.b && fw > 7 ? 1.35 : 1); o.w += (tgt - o.w) * Math.min(1, 13 * dt);
      const gr = sp.grip * (m === M.sand ? 0.7 : m === M.gravel || m === M.wash ? 0.78 : m === M.rough || m === M.lawn || m === M.fair ? 0.85 : 1) * (c.b && fw > 7 ? 0.42 : 1); lt *= Math.exp(-gr * dt); fw -= Math.sign(fw) * Math.min(Math.abs(fw), Math.abs(lt) * 0.1 * dt);
    } else { o.w *= Math.exp(-4 * dt); o.pg += ((c.l || 0) * 2.4 + 0.1) * dt; o.aL = 0; }
    o.vx = f0 * fw + f1 * lt; o.vz = f1 * fw - f0 * lt; o.fw = fw; o.lt = o.air < 0.12 ? lt : 0; o.h += o.w * dt; o.x = clamp(o.x + o.vx * dt, W.X0 + 6, W.X1 - 6); o.z = clamp(o.z + o.vz * dt, W.Z0 + 6, W.Z1 - 6);
    const was = o.air, pre = o.pg, land = vertical(o, dt, f0, f1); if (land) { emit('land', { o, air: land }); o.pv += 2 * Math.min(1.2, land); const hv = Math.atan2(o.vx, o.vz), d = wrapPi(o.h - hv); if (fw > 3) { o.h = hv + d * 0.3; o.dv += d * 0.7; } if (Math.abs(pre) > 0.9) { o.vx *= 0.6; o.vz *= 0.6; } } if (was === 0 && o.air > 0) o.jx = o.x, o.jz = o.z;
    const wl = W.waterAt(o.x, o.z); if (wl != null && o.y < wl - 0.25) { emit('splash', { o, x: o.x, y: wl, z: o.z }); o.resp = 1.3; o.vx = o.vz = 0; return; }
    if ((m === M.lawn || m === M.green) && Math.abs(fw) > 5 && o === S.me) S.cite(m === M.green ? 'Operating a cart on a putting green' : 'Tire marks on common-area turf', m === M.green ? 85 : 40); o.cd -= dt; for (const e of [0.55, -0.75]) { const px = o.x + Math.sin(o.h) * e, pz = o.z + Math.cos(o.h) * e; W.collide(px, pz, 0.72, o.y, (nx, nz, pen2, t) => {
      const K = t.k && KIND[t.k], v = Math.hypot(o.vx, o.vz); if (K && K.hp && v > K.hp) { t.off = 1; t.offT = S.clock; const q = 1 - Math.min(0.09, 0.012 * K.hp); o.vx *= q; o.vz *= q; fling(t, o); emit('smash', { o, e: t, K }); return; }
      o.x += nx * pen2; o.z += nz * pen2; const vn = o.vx * nx + o.vz * nz; if (vn < 0) { o.vx -= nx * vn * 1.35; o.vz -= nz * vn * 1.35; if (vn < -3.5 && o.cd <= 0) { o.cd = 0.4; o.w += (R() - 0.5) * 2.4; emit('crash', { o, v: -vn, e: t }); } } }); }
    const rT = clamp(o.w * fw * 0.024, -0.3, 0.3); o.rv += ((rT - o.roll) * 30 - o.rv * 1.9) * dt; o.roll += o.rv * dt; const pT = clamp(-o.aL * 0.012, -0.16, 0.14); o.pv += ((pT - o.pitch) * 28 - o.pv * 2.6) * dt; o.pitch = clamp(o.pitch + o.pv * dt, -0.3, 0.3); const dT = clamp(o.w * clamp(Math.abs(fw), 0, 28) * 0.024 + o.lt * 0.03, -0.5, 0.5); o.dvv += ((dT - o.dv) * 22 - o.dvv * 6.5) * dt; o.dv += o.dvv * dt; o.steer = c.s;
  };
  const fling = (e, o) => { S.fx.push({ e, x: e.x, y: e.y, z: e.z, vx: o.vx * 0.75 + (R() - 0.5) * 6, vy: 4 + R() * 5, vz: o.vz * 0.75 + (R() - 0.5) * 6, rx: 0, ry: e.r, rz: 0, wx: (R() - 0.5) * 14, wz: (R() - 0.5) * 14, t: 0 }); if (S.fx.length > 46) S.fx.shift(); };
  S.autopilot = (o, tx, tz, dt, want = 99) => { // steer a cart at a point; backs out when stuck
    const dx = tx - o.x, dz = tz - o.z, dh = wrapPi(Math.atan2(dx, dz) - o.h), sp = Math.hypot(o.vx, o.vz); o.stk = sp < 1.6 ? (o.stk || 0) + dt : 0; if (o.stk > 1.1) { o.bk = 0.9; o.stk = 0; o.bs = R.sign(); } if (o.bk > 0) { o.bk -= dt; return { s: o.bs * 0.8, g: 0, b: 1 }; } const max = Math.min(want, Math.abs(dh) > 1.1 ? 5 : Math.abs(dh) > 0.5 ? 10 : 99); return { s: clamp(-dh * 2.3, -1, 1), g: sp < max ? 1 : 0, b: sp > max + 3 ? 1 : 0 };
  };
  S.follow = (o, tx, tz, dt, want) => { // along the streets to a far target
    o.rt = (o.rt || 0) - dt; let lost = !o.path || Math.hypot(o.ptx - tx, o.ptz - tz) > 40; if (!lost && o.rt <= 0) { const q = o.path[o.pi], p = o.path[Math.max(0, o.pi - 1)], ex = q[0] - p[0], ez = q[1] - p[1], t = clamp(((o.x - p[0]) * ex + (o.z - p[1]) * ez) / (ex * ex + ez * ez || 1), 0, 1); o.rt = 1; lost = Math.hypot(o.x - p[0] - ex * t, o.z - p[1] - ez * t) > 26; } if (lost) { o.path = W.route(o.x, o.z, tx, tz); o.pi = 0; o.rt = 5 + R() * 2; o.ptx = tx; o.ptz = tz; } const P = o.path; while (o.pi < P.length - 1 && Math.hypot(P[o.pi][0] - o.x, P[o.pi][1] - o.z) < 9) o.pi++; const q = P[o.pi], n = P[Math.min(P.length - 1, o.pi + 1)], p = P[Math.max(0, o.pi - 1)], t = Math.abs(wrapPi(Math.atan2(n[0] - q[0], n[1] - q[1]) - Math.atan2(q[0] - o.x, q[1] - o.z))), d = Math.hypot(q[0] - o.x, q[1] - o.z), lim = t > 0.6 && d < 24 ? 10 : 99; let ax = q[0] - p[0], az = q[1] - p[1]; const l = Math.hypot(ax, az) || 1; return S.autopilot(o, q[0] - az / l * 1.8, q[1] + ax / l * 1.8, dt, Math.min(want ?? 99, lim));
  };

  /* ---------- traffic ---------- */
  const okRoad = (v, r) => v.cart ? 'rt'.includes(r.c) : 'tsp'.includes(r.c) || (r.c === 'r' && v.home);
  const inVillage = (x, z) => x < 580 && z < -900;
  function spawnVehicle(px, pz) {
    for (let t = 0; t < 14; t++) { const a = R() * 6.28, d = R.range(95, 270), n = W.near(px + Math.sin(a) * d, pz + Math.cos(a) * d, 'rtsp', 2); if (!n || Math.hypot(n.x - px, n.z - pz) < 80) continue; const cart = 'rt'.includes(n.r.c) && R() < (inVillage(n.x, n.z) ? 0.85 : 0.4); let [i, j] = R() < 0.5 && n.r.one === 0 ? [n.b, n.a] : [n.a, n.b]; if (n.r.one) { const e = W.nodes[i].e.find(q => q.to === j); if (!e || !e.ok) [i, j] = [j, i]; } const A = W.nodes[i], B = W.nodes[j], h = Math.atan2(B.x - A.x, B.z - A.z), v = { cart, a: i, b: j, r: n.r, h, v: 0, cs: cart ? R.range(6.5, 10) : R.range(11, 17) * (n.r.c === 'r' ? 0.6 : 1), home: n.r.c === 'r', x: n.x, z: n.z, kx: 0, kz: 0, spin: 0, k: cart ? (R() * 5) | 0 : (R() * 3) | 0, tint: (R() * 8) | 0, hoa: cart && inVillage(n.x, n.z) && S.traffic.filter(q => q.hoa).length < 2 && R() < 0.4, ln: R(), honk: 0, y: 0 }; const o = lane(v); v.x -= Math.cos(h) * o; v.z += Math.sin(h) * o; if (S.traffic.some(q => Math.hypot(q.x - v.x, q.z - v.z) < 12)) continue; S.traffic.push(v); return; }
  }
  const lane = v => v.r.one ? lerp(-v.r.w + 2.1, v.r.w - 2.1, v.ln < 0.5 ? 0.12 : 0.88) : v.r.c === 'r' ? 2.1 : v.r.w > 7 ? (v.ln < 0.5 ? 1.9 : 5.4) : 2.6;
  function stepTraffic(dt, px, pz) {
    if (S.traffic.length < S.maxTraffic && R() < dt * 9) spawnVehicle(px, pz);
    for (let i = S.traffic.length - 1; i >= 0; i--) {
      const v = S.traffic[i], d = Math.hypot(v.x - px, v.z - pz); if (d > 330 && !v.keep) { S.traffic.splice(i, 1); continue; } v.honk -= dt; const kk = Math.hypot(v.kx, v.kz); v.nm = Math.max(0, (v.nm || 0) - dt);
      if (kk > 0.4 || Math.abs(v.spin) > 0.3) { v.x += v.kx * dt; v.z += v.kz * dt; v.h += v.spin * dt; const q = Math.exp(-1.9 * dt); v.kx *= q; v.kz *= q; v.spin *= q; W.collide(v.x, v.z, 1, null, (nx, nz, p) => { v.x += nx * p; v.z += nz * p; const vn = v.kx * nx + v.kz * nz; if (vn < 0) { v.kx -= nx * vn * 1.4; v.kz -= nz * vn * 1.4; } }); v.v = 0; v.y = W.H(v.x, v.z); v.daze = 1.2; continue; }
      if (v.daze > 0) { v.daze -= dt; continue; }
      const A = W.nodes[v.a], B = W.nodes[v.b], L = Math.hypot(B.x - A.x, B.z - A.z) || 1, ux = (B.x - A.x) / L, uz = (B.z - A.z) / L, s = (v.x - A.x) * ux + (v.z - A.z) * uz, o = lane(v), look = s + 4 + v.v * 0.45;
      if (s > L - 0.5 || look > L + 6) { let c = B.e.filter(e => e.ok && e.to !== v.a && okRoad(v, e.r) && W.nodes[e.to].e.length); if (!c.length) c = B.e.filter(e => e.ok && okRoad(v, e.r)); if (!c.length) { S.traffic.splice(i, 1); continue; } const hh = Math.atan2(ux, uz); c.sort((a, b) => ang(a, v.b, hh) - ang(b, v.b, hh)); const e = R() < 0.62 ? c[0] : R.pick(c); v.a = v.b; v.b = e.to; v.r = e.r; continue; }
      const t = Math.min(look, L), tx = A.x + ux * t - uz * o * 1 , tz = A.z + uz * t + ux * o, dh = wrapPi(Math.atan2(tx - v.x, tz - v.z) - v.h), f0 = Math.sin(v.h), f1 = Math.cos(v.h); let want = v.cs * (Math.abs(dh) > 0.35 ? 0.5 : 1); if (L - s < 16) { const c = B.deg > 2; if (c) want = Math.min(want, v.cart ? 6 : 8); }
      const block = (x, z, r) => { const dx = x - v.x, dz = z - v.z, q = dx * f0 + dz * f1; return q > 0.5 && q < 6 + v.v * 0.7 + r && Math.abs(dx * f1 - dz * f0) < 1.5 + r * 0.4; }; let st = false; if (!S.onFoot && block(S.me.x, S.me.z, 1)) st = 1; else if (S.onFoot && block(S.foot.x, S.foot.z, 0)) st = 1; if (!st) for (const q of S.traffic) if (q !== v && block(q.x, q.z, 1.5) && Math.cos(q.h - v.h) > -0.3) { st = 2; break; }
      if (st) { want = 0; if (st === 1 && v.honk <= 0 && d < 40) { v.honk = 5 + R() * 5; emit('honk', { v, x: v.x, z: v.z, cart: v.cart }); } v.wait = (v.wait || 0) + dt; if (v.wait > 9 && st === 2 && d > 60) { S.traffic.splice(i, 1); continue; } } else v.wait = 0;
      v.v += clamp(want - v.v, -14 * dt, 5 * dt); v.h += clamp(dh * 3.4, -2.2, 2.2) * dt * clamp(v.v / 3, 0, 1); v.x += Math.sin(v.h) * v.v * dt; v.z += Math.cos(v.h) * v.v * dt; v.y = W.H(v.x, v.z);
    }
  }
  const ang = (e, from, h) => Math.abs(wrapPi(Math.atan2(W.nodes[e.to].x - W.nodes[from].x, W.nodes[e.to].z - W.nodes[from].z) - h));

  /* ---------- seniors ---------- */
  function spawnPed(px, pz) {
    const a = R() * 6.28, d = R.range(55, 125), x = px + Math.sin(a) * d, z = pz + Math.cos(a) * d; for (const h of W.holes) if (R() < 0.5 && Math.hypot(h.pin[0] - px, h.pin[1] - pz) < 130 && !S.peds.some(p => p.hole === h)) { const y = h.pin; S.peds.push(newPed(y[0] + 1.6, y[1] + 0.6, Math.atan2(-1.6, -0.6), 'putt', { hole: h }), newPed(y[0] - 1.4, y[1] - 1.2, R() * 6, 'chat', { hole: h })); return; } else if (R() < 0.4 && Math.hypot(h.tee[0] - px, h.tee[1] - pz) < 130 && !S.peds.some(p => p.hole === h)) { S.peds.push(newPed(h.tee[0], h.tee[1], h.h + Math.PI / 2, 'swing', { hole: h, bag: true })); return; }
    const n = W.near(x, z, 'rt', 2); if (!n || Math.hypot(n.x - px, n.z - pz) < 45) return; const q = R.sign(), off = n.r.w + 1.7, X = n.x - Math.cos(n.h) * off * q, Z = n.z + Math.sin(n.h) * off * q; if (!W.free(X, Z, 0.5) || W.mat(X, Z) === M.road) return; const k = R();
    if (k < 0.62) S.peds.push(newPed(X, Z, n.h, 'walk', { h0: n.h, dir: 1, cx: X, cz: Z, lim: R.range(14, 40), t: 0 })); else { const g = newPed(X, Z, n.h, 'chat'); S.peds.push(g); if (R() < 0.7) S.peds.push(newPed(X + Math.sin(n.h) * 1.3, Z + Math.cos(n.h) * 1.3, n.h + Math.PI, 'chat')); }
  }
  const bark = (g, list, dur = 2.6) => { if (g.said > S.clock) return; g.said = S.clock + 4; emit('bark', { g, text: R.pick(QUIPS[list]), dur }); }; S.bark = bark;
  function stepPeds(dt, px, pz) {
    const act = S.onFoot ? S.foot : S.me, vx = S.onFoot ? 0 : act.vx, vz = S.onFoot ? 0 : act.vz, sp = Math.hypot(vx, vz); if (S.peds.filter(p => !p.keep).length < S.maxPeds && R() < dt * 8) spawnPed(px, pz);
    for (let i = S.peds.length - 1; i >= 0; i--) {
      const g = S.peds[i], d = Math.hypot(g.x - px, g.z - pz); if (d > 170 && !g.keep) { S.peds.splice(i, 1); continue; }
      if (g.down) { stepGolfer(g, dt, W, S.clock, 1); if (g.down > 3.4 && g.settled > 0.2 || g.down > 7) { g.x = g.J[6]; g.z = g.J[8]; g.down = 0; g.settled = 0; g.panic = 3; g.props.length = 0; g.club = false; g.bag = false; if (g.kind !== 'walk' && !g.keep) g.kind = 'chat'; if (g.kind === 'walk') { g.cx = g.x; g.cz = g.z; } if (d < 60) bark(g, 'up', 3); } if (g.down) continue; }
      if (g.panic > 0) g.panic -= dt; const dx = g.x - act.x, dz = g.z - act.z;
      if (!S.onFoot && sp > 2.6 && d < 2.6 && Math.abs(S.me.y - g.y) < 1.6) { const f0 = Math.sin(act.h), f1 = Math.cos(act.h), u = dx * f0 + dz * f1, v = dx * f1 - dz * f0; if (Math.abs(u) < 1.7 && Math.abs(v) < 0.95) { knock(g, vx * 0.9, vz * 0.9, R); act.vx *= 0.88; act.vz *= 0.88; g.said = 0; emit('ped', { g, v: sp }); bark(g, 'hit', 2.2); continue; } }
      if (!S.onFoot && sp > 7 && d < 9 && dx * vx + dz * vz > 0) { if (g.panic <= 0) { g.panic = 1.4; bark(g, 'scare'); } if (d < 6 && !g.keep) { const s = Math.sign(dx * vz - dz * vx) || 1; g.x += vz / sp * s * 2.6 * dt; g.z -= vx / sp * s * 2.6 * dt; } if (d < 2.6 && !g.nm) { g.nm = 1; emit('near', { x: g.x, z: g.z }); } } else if (d > 12) g.nm = 0;
      if (g.kind === 'walk' && g.panic <= 0) { const s = Math.sin(g.h0) * g.dir, c = Math.cos(g.h0) * g.dir, nx = g.x + s * 0.95 * dt, nz = g.z + c * 0.95 * dt, m = W.mat(nx + s, nz + c); if ((nx - g.cx) * s + (nz - g.cz) * c > g.lim || m === M.water || !W.free(nx + s * 0.7, nz + c * 0.7, 0.3)) g.dir = -g.dir; else { g.x = nx; g.z = nz; } g.h = g.h0 + (g.dir < 0 ? Math.PI : 0); }
      if (d < 7 && g.panic <= 0 && sp < 5 && !g.keep && R() < dt * 0.25) bark(g, S.onFoot ? 'greet' : 'idle'); g.y = W.H(g.x, g.z); pose(g, S.clock * (g.kind === 'walk' ? 0.8 : 1));
    }
  }

  /* ---------- the HOA: inspectors in purple-roofed carts who write you up. Fines pile up until somebody calls the Posse. ---------- */
  S.fines = 0; S.notices = 0; S.cite = (what, amt) => { if (S.calm || S.clock < (S.citeT || 0)) return; const T = S.onFoot ? S.foot : S.me, saw = S.traffic.some(v => v.hoa && Math.hypot(v.x - T.x, v.z - T.z) < 60); if (!saw && R() > 0.4) return; S.citeT = S.clock + 5; if (saw) amt = Math.round(amt * 1.5 / 5) * 5; S.fines += amt; S.notices++; emit('cite', { what, amt, saw }); if (S.fines >= 750 && S.heat < 1) { S.crime(1, 'Unpaid HOA fines'); } };
  /* ---------- the Westbrook Posse: volunteers in black and white SUVs who come for real mayhem ---------- */
  const PATROL = { ...CARTS[2], id: 'posse', body: 'suv', top: 30, acc: 13, grip: 3.3, steer: 2.2, rough: 0.6, sand: 0.4, mass: 2.6 };
  S.crime = (n, why) => { if (S.calm) return; const a = Math.floor(S.heat); S.heat = Math.min(5, S.heat + n); S.seen = 0; if (Math.floor(S.heat) > a) emit('heat', { up: 1, why }); };
  function stepPosse(dt) {
    const T = S.onFoot ? S.foot : S.me, lv = Math.floor(S.heat), want = lv ? Math.min(6, lv + (lv > 3 ? 1 : 0)) : 0;
    if (S.posse.length < want && R() < dt * (S.lenient ? 0.8 : 2.5)) { for (let t = 0; t < 12; t++) { const a = R() * 6.28, q = S.lenient ? 115 : 85, n = W.near(T.x + Math.sin(a) * q, T.z + Math.cos(a) * q, 'rtsp', 2); if (!n || Math.hypot(n.x - T.x, n.z - T.z) < q * 0.62) continue; const o = newCart({ ...PATROL, top: 26.5 + lv * 1.3 }, n.x, n.z, Math.atan2(T.x - n.x, T.z - n.z)); place(o); S.posse.push(o); emit('siren', { o }); break; } }
    let close = 1e9; for (let i = S.posse.length - 1; i >= 0; i--) {
      const o = S.posse[i], d = Math.hypot(o.x - T.x, o.z - T.z); o.lost = lv && d > 24 && d > (o.pd ?? 1e9) - 3 * dt ? (o.lost || 0) + dt : Math.max(0, (o.lost || 0) - dt); o.pd = d; if (d > 200 || (!lv && d > 60) || (o.lost > 4.5 && !S.lenient)) { S.posse.splice(i, 1); continue; } close = Math.min(close, d); if (o.daze > 0) { o.daze -= dt; S.stepCart(o, dt, { s: 0, g: 0, b: 0 }); continue; }
      const c = !lv ? S.follow(o, o.x + Math.sin(o.h) * 80, o.z + Math.cos(o.h) * 80, dt, 7) : d < 42 ? S.autopilot(o, T.x + (T.vx || 0) * 0.35, T.z + (T.vz || 0) * 0.35, dt, d < 5 && S.onFoot ? 2 : 99) : S.follow(o, T.x, T.z, dt); S.stepCart(o, dt, c); if (d < 30 && R() < dt * 0.22) emit('bark', { g: o, text: R.pick(QUIPS.posse), dur: 2.4, posse: 1 });
      for (const q of S.posse) if (q !== o) { const dx = o.x - q.x, dz = o.z - q.z, e = Math.hypot(dx, dz); if (e < 3 && e > 0) { o.x += dx / e * 0.06; o.z += dz / e * 0.06; } }
    }
    const sp = S.onFoot ? 0 : Math.hypot(T.vx, T.vz); const grab = !lv ? 0 : S.lenient ? (close < 6.5 && sp < 3.2 ? 0.53 : 0) : S.onFoot ? (close < 7 ? 1.5 : 0) : close < 9 && sp < 5 ? 1.3 : close < 6.5 && sp < 10 ? 0.55 : close < 4.6 ? 0.22 : 0;
    if (grab) { S.busted += dt * grab; if (S.busted >= 1) { S.busted = 0; emit('busted', { lv }); } } else S.busted = Math.max(0, S.busted - dt * 0.6);
    if (S.heat > 0) { S.seen = close < 62 ? 0 : S.seen + dt; if (S.seen > (lv ? 6 : 14)) { S.seen = lv ? 1.5 : 10; S.heat = Math.max(0, lv ? lv - 0.01 : 0); if (lv === 1 || !lv) S.heat = 0; emit('heat', { up: 0 }); } }
  }

  /* ---------- cart against cart ---------- */
  function bump() {
    const m = S.me; if (S.onFoot || m.resp > 0) return; const sp = Math.hypot(m.vx, m.vz);
    const hit = (o, rad, mass, f) => { const dx = o.x - m.x, dz = o.z - m.z, d = Math.hypot(dx, dz) || 1; if (Math.abs((o.y || 0) - m.y) > 1.7) return; if (d < rad) { const nx = dx / d, nz = dz / d, p = rad - d, ov = f(o), rel = (m.vx - ov[0]) * nx + (m.vz - ov[1]) * nz; m.x -= nx * p * 0.6; m.z -= nz * p * 0.6; o.x += nx * p * 0.4; o.z += nz * p * 0.4; if (rel > 0) { const mm = m.spec.mass * (m.boost ? 1.8 : 1), j = rel * 1.35 / (1 / mm + 1 / mass); m.vx -= nx * j / mm; m.vz -= nz * j / mm; ov[2](nx * j / mass, nz * j / mass, rel); if (rel > 2.5 && m.cd <= 0) { m.cd = 0.35; return rel; } } } };
    for (const v of S.traffic) { const rel = hit(v, v.cart ? 1.75 : 2.15, v.cart ? 1 : 2.4, o => [Math.sin(o.h) * o.v + o.kx, Math.cos(o.h) * o.v + o.kz, (x, z, r) => { if (r > 2.5) { o.kx += x + Math.sin(o.h) * o.v; o.kz += z + Math.cos(o.h) * o.v; o.spin += (R() - 0.5) * r * 0.35; } }]); if (rel) emit('bump', { v, rel, x: v.x, z: v.z, kind: v.cart ? 'cart' : 'car' }); const d = Math.hypot(v.x - m.x, v.z - m.z); if (d < 3.3 && sp > 11 && !v.nm && !rel) { v.nm = 3; emit('near', { x: v.x, z: v.z }); } }
    for (const o of S.posse.concat(S.rivals || [])) { const rel = hit(o, o.spec.id === 'posse' ? 2.1 : 1.75, o.spec.mass, q => [q.vx, q.vz, (x, z, r) => { q.vx += x; q.vz += z; if (r > 7) { q.daze = q.spec.id === 'posse' ? 0.6 : 0.9; q.w += (R() - 0.5) * 6; } }]); if (rel) emit('bump', { v: o, rel, x: o.x, z: o.z, kind: S.posse.includes(o) ? 'posse' : 'rival' }); }
  }

  /* ---------- on foot ---------- */
  S.exit = () => { if (S.onFoot || Math.hypot(S.me.vx, S.me.vz) > 6 || S.me.resp > 0) return false; const m = S.me, f = S.foot; for (const q of [1, -1]) { const x = m.x + Math.cos(m.h) * 1.7 * q, z = m.z - Math.sin(m.h) * 1.7 * q; if (W.free(x, z, 0.4) || q < 0) { f.x = x; f.z = z; break; } } f.h = m.h; f.kind = 'idle'; f.y = W.H(f.x, f.z); m.vx = m.vz = 0; m.fw = 0; S.onFoot = true; emit('exit'); return true; };
  S.nearCart = () => { const f = S.foot; let b = null, bd = 3.6; const t = (d, o) => { if (d < bd) { bd = d; b = o; } }; t(Math.hypot(S.me.x - f.x, S.me.z - f.z), { mine: 1 }); for (const v of S.traffic) if (v.cart) t(Math.hypot(v.x - f.x, v.z - f.z) - 1, { v }); for (let a = -1; a <= 1; a++) for (let c = -1; c <= 1; c++) { const k = W.chunkAt(f.x + a * 6, f.z + c * 6); if (k?.items) for (const e of k.items) if (e.k === 'pcart' && !e.off) t(Math.hypot(e.x - f.x, e.z - f.z), { e }); } return b; };
  S.enter = () => { const c = S.nearCart(); if (!c) return false; if (c.mine) { S.onFoot = false; emit('enter', { mine: 1 }); return true; } const spec = c.v ? c.v.hoa ? CARTS[2] : CARTS[c.v.k] : CARTS[parkedCart(c.e)], o = c.v || c.e, m = newCart(spec, o.x, o.z, c.v ? o.h : o.r); if (c.v) { S.traffic.splice(S.traffic.indexOf(c.v), 1); const g = newPed(o.x - Math.cos(o.h) * 2, o.z + Math.sin(o.h) * 2, o.h, 'chat', { panic: 4 }); S.peds.push(g); bark(g, 'stolen', 3); S.crime(1, 'Unauthorized borrowing'); } else { c.e.off = 1; c.e.offT = S.clock + 200; S.crime(0.5, 'Unauthorized borrowing'); } S.me = m; place(m); S.onFoot = false; emit('enter', { spec }); return true; };
  S.stepFoot = (dt, c, camH) => { const f = S.foot, l = Math.hypot(c.s, c.f); if (f.down) { stepGolfer(f, dt, W, S.clock, 1); if (f.down > 2.4) { f.x = f.J[6]; f.z = f.J[8]; f.down = 0; f.props.length = 0; } return; } if (l > 0.15) { const h = camH + Math.atan2(-c.s, c.f); let sp = (c.run ? 10.2 : 5.4) * Math.min(1, l); f.sp = (f.sp || 0) + (sp - (f.sp || 0)) * Math.min(1, 7 * dt); sp = f.sp; f.h += wrapPi(h - f.h) * Math.min(1, 12 * dt); f.x += Math.sin(h) * sp * dt; f.z += Math.cos(h) * sp * dt; f.kind = 'walk'; f.stp = (f.stp || 0) + dt * (5 + sp * 1.25); } else { f.kind = 'idle'; f.sp = 0; } W.collide(f.x, f.z, 0.35, f.y, (nx, nz, p) => { f.x += nx * p; f.z += nz * p; }); const wl = W.waterAt(f.x, f.z); if (wl != null && W.H(f.x, f.z) < wl - 0.7) { const n = W.near(f.x, f.z, 'rtspv', 12); if (n) { f.x = n.x; f.z = n.z; } emit('splash', { o: f, x: f.x, y: wl, z: f.z }); } f.y = W.H(f.x, f.z, f.y + 0.6); if (f.kind === 'walk') runPose(f, f.sp, f.stp); else pose(f, S.clock); f.face = null; for (const v of S.traffic) if (v.v > 4 && Math.hypot(v.x - f.x, v.z - f.z) < 1.5) { f.club = false; knock(f, Math.sin(v.h) * v.v, Math.cos(v.h) * v.v, R); v.v = 0; emit('flat'); } };

  S.step = (dt, c, camH) => {
    S.clock += dt; if (!S.freeze) { if (S.onFoot) { S.stepFoot(dt, c, camH); if (S.me) S.stepCart(S.me, dt, { s: 0, g: 0, b: 0 }); } else { const m = S.me, bo = c.boost && S.rage > 0 && m.resp <= 0; if (bo) S.rage = Math.max(0, S.rage - 24 * dt); m.slow = (S.fuel <= 0 ? 0.42 : 1) * (S.wear >= 100 ? 0.6 : 1); S.stepCart(m, dt, { ...c, boost: bo }); const d = Math.hypot(m.vx, m.vz) * dt; S.dist += d; S.fuel = Math.max(0, S.fuel - d / 95); } }
    const T = S.onFoot ? S.foot : S.me; stepTraffic(dt, T.x, T.z); stepPeds(dt, T.x, T.z); stepPosse(dt); if (!S.freeze) bump(); if (S.comboT > 0) { S.comboT -= dt; if (S.comboT <= 0) S.combo = 0; }
    for (const p of S.fx) { if (p.done) continue; p.t += dt; p.vy -= 20 * dt; p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt; p.rx += p.wx * dt; p.rz += p.wz * dt; const y = W.H(p.x, p.z) + 0.1; if (p.y < y) { p.y = y; p.vy = Math.abs(p.vy) * 0.35; p.vx *= 0.6; p.vz *= 0.6; p.wx *= 0.5; p.wz *= 0.5; if (p.vy < 0.8) { p.done = 1; p.rx = Math.PI / 2; } } }
    S.regrow = (S.regrow || 0) + dt; if (S.regrow > 4) { S.regrow = 0; for (const k of W.chunks) if (k.items && Math.hypot(k.x + CH / 2 - T.x, k.z + CH / 2 - T.z) > 260) for (const e of k.items) if (e.off && S.clock - e.offT > 60) e.off = 0; S.fx = S.fx.filter(p => p.t < 40); }
  };
  return S;
}
