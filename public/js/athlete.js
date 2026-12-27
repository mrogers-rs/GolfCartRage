/* A body that can actually play: two-bone arms and legs, shoulder and hip turn, running that matches the ground speed.
   Local axes match golfers.js: x left, y up, z forward. Writes the same 15 joints people.js draws. */
import { clamp, lerp } from './util.js';
const L = new Float32Array(45), put = (i, x, y, z) => { L[i * 3] = x; L[i * 3 + 1] = y; L[i * 3 + 2] = z; };
/* root r, target t, bone lengths a and b, bend direction p: fills joint m (middle) and e (end) */
function limb(r, t, a, b, p, m, e) {
  let dx = t[0] - r[0], dy = t[1] - r[1], dz = t[2] - r[2], d = Math.hypot(dx, dy, dz) || 1e-4; const q = clamp(d, Math.abs(a - b) + 0.05, (a + b) * 0.995); dx /= d; dy /= d; dz /= d;
  const u = (a * a - b * b + q * q) / (2 * q), h = Math.sqrt(Math.max(0, a * a - u * u)), k = p[0] * dx + p[1] * dy + p[2] * dz; let px = p[0] - dx * k, py = p[1] - dy * k, pz = p[2] - dz * k; const l = Math.hypot(px, py, pz) || 1; px /= l; py /= l; pz /= l;
  put(m, r[0] + dx * u + px * h, r[1] + dy * u + py * h, r[2] + dz * u + pz * h); put(e, r[0] + dx * q, r[1] + dy * q, r[2] + dz * q);
}
/* o: px,pz pelvis shift, cr crouch, lean, tilt, tw shoulder turn, hp hip turn, fl/fr feet, hl/hr hands, el/er elbow directions, face (local yaw of the head) */
export function build(g, o) {
  const cr = o.cr || 0, P = [o.px || 0, 0.93 - cr + (o.up || 0), o.pz || 0], ln = o.lean || 0, ti = o.tilt || 0, U = [Math.sin(ti), Math.cos(ti) * Math.cos(ln), Math.sin(ln)], tw = o.tw || 0, hp = o.hp || 0, S = [Math.cos(tw), 0, -Math.sin(tw)], H = [Math.cos(hp), 0, -Math.sin(hp)], at = (k, a, b, s) => [P[0] + U[0] * k + a[0] * s, P[1] + U[1] * k + b * s, P[2] + U[2] * k + a[2] * s], st = -Math.sin(ti);
  put(2, ...P); const sl = at(0.47, S, st, 0.21), sr = at(0.47, S, st, -0.21), hl = at(-0.02, H, 0, 0.11), hr = at(-0.02, H, 0, -0.11); put(1, ...at(0.51, S, 0, 0)); put(3, ...sl); put(4, ...sr); put(9, ...hl); put(10, ...hr);
  put(0, P[0] + U[0] * 0.7 + Math.sin(tw) * 0.02, P[1] + U[1] * 0.71, P[2] + U[2] * 0.62 + 0.04);
  limb(sl, o.hl, 0.3, 0.3, o.el || [0.5, -1, -0.4], 5, 7); limb(sr, o.hr, 0.3, 0.3, o.er || [-0.5, -1, -0.4], 6, 8);
  const kn = [Math.sin(hp), 0.05, Math.cos(hp)]; limb(hl, o.fl, 0.43, 0.44, [kn[0] + 0.12, kn[1], kn[2]], 11, 13); limb(hr, o.fr, 0.43, 0.44, [kn[0] - 0.12, kn[1], kn[2]], 12, 14);
  const s = Math.sin(g.h), c = Math.cos(g.h), k = g.sc, J = g.J; for (let i = 0; i < 15; i++) { const x = L[i * 3] * k, y = L[i * 3 + 1] * k, z = L[i * 3 + 2] * k; J[i * 3] = g.x + x * c + z * s; J[i * 3 + 1] = g.y + y; J[i * 3 + 2] = g.z - x * s + z * c; }
  g.face = o.face == null ? null : g.h + o.face;
}
/* feet for a body moving at local velocity vx, vz; ph is the stride phase in radians */
export function stride(vx, vz, ph, wide = 0.17) {
  const v = Math.hypot(vx, vz), k = clamp(v / 1.2, 0, 1), len = Math.min(0.62, 0.12 + v * 0.085) * k, ux = vx / (v || 1), uz = vz / (v || 1), lift = Math.min(0.34, 0.06 + v * 0.045) * k, f = (q, s) => { const a = Math.sin(q), b = Math.cos(q); return [s * lerp(wide, 0.1, clamp(v / 6, 0, 1)) + ux * a * len, 0.06 + Math.max(0, b) * lift * (uz > 0.3 && a < 0.2 ? 1.25 : 1), uz * a * len]; };
  return { fl: f(ph, 1), fr: f(ph + Math.PI, -1), up: Math.abs(Math.cos(ph)) * 0.05 * k * clamp(v / 5, 0, 1), k };
}
export function runPose(g, v, ph) {
  const q = clamp(v / 9, 0.3, 1), s = stride(0, v, ph, 0.12), a = Math.sin(ph), arm = 0.2 + 0.2 * q, y = 1.02 + 0.12 * q;
  build(g, { ...s, lean: 0.1 + q * 0.2, cr: 0.03 + q * 0.05, tw: a * 0.28 * q, hp: -a * 0.2 * q, hl: [0.24 - Math.max(0, -a) * 0.1, y - a * 0.14, 0.1 - a * arm], hr: [-0.24 + Math.max(0, a) * 0.1, y + a * 0.14, 0.1 + a * arm], el: [0.3, -0.5, -1], er: [-0.3, -0.5, -1] });
}
/* racket strokes for a right-hander: [time from contact, hand xyz, racket direction xyz, shoulder turn, crouch] */
const K = {
  fh: [[-0.42, -0.5, 1.14, -0.12, -0.45, 0.8, -0.35, -0.85, 0.08], [-0.13, -0.56, 0.78, -0.3, -0.55, -0.25, -0.8, -0.95, 0.15], [0, 0, 0, 0, 0, 0, 0, 0.05, 0.1], [0.12, -0.16, 1.3, 0.52, 0.2, 0.75, 0.6, 0.6, 0.04], [0.28, 0.24, 1.44, 0.2, 0.55, 0.05, -0.85, 0.85, 0.03]],
  bh: [[-0.42, 0.32, 1.06, 0.02, 0.5, 0.75, -0.4, 0.95, 0.08], [-0.13, 0.42, 0.74, -0.12, 0.55, -0.25, -0.8, 1.05, 0.15], [0, 0, 0, 0, 0, 0, 0, 0.3, 0.1], [0.12, 0.05, 1.3, 0.5, -0.25, 0.75, 0.55, -0.3, 0.04], [0.28, -0.3, 1.42, 0.15, -0.6, 0.1, -0.8, -0.6, 0.03]],
  sfh: [[-0.4, -0.42, 1.42, -0.15, -0.3, 0.9, -0.3, -0.75, 0.08], [-0.12, -0.5, 1.36, -0.2, -0.5, 0.75, -0.4, -0.75, 0.1], [0, 0, 0, 0, 0, 0, 0, -0.15, 0.14], [0.16, -0.05, 0.9, 0.55, -0.1, 0.35, 0.9, 0.2, 0.1], [0.3, 0.1, 0.92, 0.48, 0.3, 0.5, 0.8, 0.3, 0.05]],
  sbh: [[-0.4, 0.3, 1.38, -0.05, 0.3, 0.9, -0.3, 0.95, 0.08], [-0.12, 0.36, 1.32, -0.08, 0.5, 0.75, -0.4, 0.95, 0.1], [0, 0, 0, 0, 0, 0, 0, 0.5, 0.14], [0.16, -0.12, 0.92, 0.5, -0.1, 0.35, 0.9, 0.1, 0.1], [0.3, -0.42, 0.98, 0.4, -0.6, 0.4, 0.6, -0.1, 0.05]],
  ov: [[-0.6, -0.3, 1.1, 0.2, -0.1, 0.9, 0.3, -0.5, 0.05], [-0.26, -0.42, 1.52, -0.12, 0.1, 0.8, -0.5, -0.95, 0.16], [-0.09, -0.3, 1.62, -0.12, -0.1, -0.7, -0.6, -0.5, 0.05], [0, 0, 0, 0, 0, 0, 0, 0.15, -0.03], [0.14, 0.02, 1.2, 0.55, 0.15, -0.55, 0.75, 0.6, 0.06], [0.32, 0.3, 0.78, 0.2, 0.5, -0.65, -0.4, 0.75, 0.1]],
  un: [[-0.45, -0.28, 0.74, -0.38, -0.05, -0.2, -0.95, -0.6, 0.12], [-0.13, -0.3, 0.66, -0.3, -0.05, -0.45, -0.9, -0.45, 0.16], [0, 0, 0, 0, 0, 0, 0, 0.05, 0.1], [0.2, -0.08, 1.24, 0.5, 0.1, 0.8, 0.55, 0.35, 0.02]],
};
const READY = [0, -0.06, 1.02, 0.36, 0.3, 0.8, 0.45, 0, 0.1], mixk = (a, b, t) => a.map((v, i) => lerp(v, b[i], t));
/* c: contact point in local space. len: grip to sweet spot. Returns the hand and racket direction for people and racket to share. */
export function stroke(kind, t, c, len) {
  const keys = K[kind], hit = keys.findIndex(k => k[0] === 0), sx = c[0] < 0 ? -1 : 1, D = kind === 'ov' ? [sx * 0.12, 0.97, 0.14] : kind === 'un' ? [-0.3, -0.75, 0.35] : kind[0] === 's' ? [sx * 0.86, 0.42, 0.28] : [sx * 0.94, clamp((c[1] - 0.95) * 0.7, -0.6, 0.6), 0.28], dl = Math.hypot(...D), KC = [0, c[0] - D[0] / dl * len, c[1] - D[1] / dl * len, c[2] - D[2] / dl * len, D[0] / dl, D[1] / dl, D[2] / dl, keys[hit][7], keys[hit][8] + clamp(0.9 - c[1], 0, 0.5) * 0.45];
  const Q = keys.map((k, i) => i === hit ? KC : k); if (t <= Q[0][0]) { const a = clamp((t - Q[0][0] + 0.25) / 0.25, 0, 1); return mixk(READY, Q[0], a * a * (3 - 2 * a)); } const e = Q.at(-1); if (t >= e[0]) { const a = clamp((t - e[0]) / 0.35, 0, 1); return mixk(e, READY, a * a * (3 - 2 * a)); }
  let i = 0; while (t > Q[i + 1][0]) i++; let a = (t - Q[i][0]) / (Q[i + 1][0] - Q[i][0]); if (i + 1 === hit) a = a * a * (1.6 - 0.6 * a); else if (i === hit) a = 1 - (1 - a) ** 1.6; else a = a * a * (3 - 2 * a); return mixk(Q[i], Q[i + 1], a);
}
export { READY };
