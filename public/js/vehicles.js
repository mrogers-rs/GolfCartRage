/* Draws everything on wheels, flying yard art, soft particles, mission markers and thrown things. */
import { THREE, Geo, solidMaterial, cyl, sph, boxG, rbox } from './geo.js';
import { clamp, wrapPi } from './util.js';
import { CARTS } from './carts.js';
import { KIND } from './world.js';
import { buildCart, makeWheels, person } from './cartmodel.js';
import { headGeo, capGeo, mergeInto } from './people.js';
import { carGeo, bakeCart, TINT } from './town.js';
import { board } from './venues.js';

const C = new THREE.Color(), O = new THREE.Object3D(); O.rotation.order = 'YXZ';
const FOLK = [{ skin: 0xf3cda8, shirt: 0x3b8df0 }, { skin: 0xc98d62, shirt: 0xf6c22f }, { skin: 0xe6b088, shirt: 0xff9ac0 }, { skin: 0x9a6440, shirt: 0x35b37e }, { skin: 0xf0c8a0, shirt: 0x7a5bd6 }];

/* the Westbrook Posse's black and white */
function posseGeo() {
  const b = new Geo(), K = 0x16171b, Wt = 0xf4f5f2, P = { r: 0.22, m: 0.15 }, G = { r: 0.06, m: 0.4 };
  b.add(rbox(1.92, 0.62, 4.7, 0.14), K, { pos: [0, 0.78, 0], ...P }); b.add(rbox(1.84, 0.2, 1.5, 0.09), K, { pos: [0, 1.12, 1.5], ...P }); b.add(rbox(1.95, 0.6, 1.95, 0.06), Wt, { pos: [0, 0.8, -0.1], ...P }); b.add(rbox(1.72, 0.66, 2.95, 0.16), Wt, { pos: [0, 1.42, -0.75], ...P }); b.add(rbox(1.76, 0.42, 2.6, 0.06), 0x1d2a33, { pos: [0, 1.43, -0.78], ...G }); b.add(rbox(1.5, 0.44, 0.1, 0.03), 0x1d2a33, { pos: [0, 1.42, 0.74], rot: [-0.42, 0, 0], ...G }); b.add(rbox(1.5, 0.4, 0.08, 0.03), 0x1d2a33, { pos: [0, 1.42, -2.24], ...G });
  for (const x of [-0.89, 0.89]) for (const z of [0.55, -0.4, -1.4]) b.add(boxG(0.03, 0.44, 0.09), Wt, { pos: [x, 1.43, z] });
  for (const x of [-0.7, 0.7]) { b.add(rbox(0.4, 0.17, 0.1, 0.04, 1), 0xfff6d8, { pos: [x, 0.92, 2.34], r: 0.1 }); b.add(rbox(0.22, 0.34, 0.08, 0.03, 1), 0xd8261c, { pos: [x * 1.15, 1, -2.36], r: 0.2 }); b.add(boxG(0.08, 0.62, 0.08), 0x2a2c30, { pos: [x * 0.55, 0.74, 2.52] }); b.add(rbox(0.26, 0.16, 0.12, 0.04, 1), K, { pos: [x * 1.5, 1.24, 0.72] }); } b.add(boxG(1.3, 0.09, 0.09), 0x2a2c30, { pos: [0, 0.98, 2.53] }); b.add(boxG(1.7, 0.13, 0.12), 0x2a2c30, { pos: [0, 0.5, 2.42] }); b.add(boxG(1.7, 0.13, 0.12), 0x2a2c30, { pos: [0, 0.5, -2.42] }); b.add(rbox(1.35, 0.07, 0.34, 0.03, 1), 0x2a2c30, { pos: [0, 1.79, -0.3] });
  for (const x of [-0.85, 0.85]) for (const z of [1.45, -1.5]) { b.add(cyl(0.4, 0.4, 0.26, 18), 0x1b1b1e, { pos: [x, 0.4, z], rot: [0, 0, Math.PI / 2], r: 0.95 }); b.add(cyl(0.23, 0.23, 0.28, 14), 0xb8bec4, { pos: [x, 0.4, z], rot: [0, 0, Math.PI / 2], r: 0.3, m: 0.6 }); }
  return b.build();
}

export function makeVehicles(W, scene, town) {
  const grp = new THREE.Group(), mat = solidMaterial(); scene.add(grp); const inst = (g, n, m = mat) => { const I = new THREE.InstancedMesh(g, m, n); I.frustumCulled = false; I.castShadow = I.receiveShadow = true; I.count = 0; I.setColorAt(0, C.set(0xffffff)); grp.add(I); return I; };
  const carts = [0, 1, 2, 3, 5].map((k, i) => inst(bakeCart(CARTS[k], { ...FOLK[i], on: true }), 26)), hoa = inst(bakeCart({ ...CARTS[0], c1: 0x6a4a8c, c2: 0xf2e6c8, roof: 0x5a3a7c }, { skin: 0xf3cda8, shirt: 0xe9dcc0, on: true }), 6), cars = [0, 1, 2].map(k => inst(carGeo(k), 26)), wheels = makeWheels(40); grp.add(wheels.grp);
  const pg = posseGeo(), lg = new THREE.BoxGeometry(0.5, 0.14, 0.24), posse = Array.from({ length: 7 }, () => { const g = new THREE.Group(), m = new THREE.Mesh(pg, mat); m.castShadow = true; g.add(m); const L = [0xff2a1a, 0x2a62ff].map((c, i) => { const q = new THREE.Mesh(lg, new THREE.MeshBasicMaterial({ color: c, fog: false })); q.position.set(i ? 0.36 : -0.36, 1.88, -0.3); g.add(q); return q; }); for (const q of [-1, 1]) { const s = board('POSSE', 1.5, 0.36, '#f4f5f2', '#16171b'); s.position.set(q * 0.99, 0.86, -0.1); s.rotation.y = q * Math.PI / 2; g.add(s); } g.rotation.order = 'YXZ'; g.visible = false; grp.add(g); return { g, L }; });
  const put = (I, x, y, z, h, p, c, s) => { if (I.count >= I.instanceMatrix.count) return; O.position.set(x, y, z); O.rotation.set(p, h, 0); O.scale.setScalar(s || 1); O.updateMatrix(); I.setMatrixAt(I.count, O.matrix); I.setColorAt(I.count++, C.set(c ?? 0xffffff)); };
  const views = new Map(), FX = {};
  function view(o, look, me) { let v = views.get(o); if (!v) { v = buildCart(o.spec, look, me); v.o = o; v.pass = {}; views.set(o, v); scene.add(v.root); } return v; }
  function seat(o, look) { const v = views.get(o); if (!v) return; if (v.rider) { v.body.remove(v.rider); v.rider.geometry.dispose(); v.rider = null; } if (!look || ['buggy', 'hotrod'].includes(v.spec.body) && 0) return; const d = new Geo(); person(d, -0.27, v.fz - 0.02, v.seatY + 0.06, look, false); const h = headGeo(new Geo(), { skin: look.skin }); capGeo(h, { pos: [0, 0.05, 0], color: look.hat ?? look.shirt }); mergeInto(d, h, [-0.27, v.seatY + 0.92, v.fz], [0, 0.25, 0], 1.12); v.rider = new THREE.Mesh(d.build(), mat); v.rider.castShadow = true; v.body.add(v.rider); }
  function drawCart(c, dt, clock, steer) {
    const o = c.o; c.root.visible = !(o.resp > 0); if (o.resp > 0) return; c.root.position.set(o.x, o.y, o.z); c.root.rotation.set(o.pg, o.h + (o.dv || 0), o.rz, 'YXZ'); const fw = o.fw, idle = o.spec.ev ? 0 : Math.sin(clock * 34) * 0.004; c.body.rotation.set(o.pitch, 0, o.roll); c.body.position.y = idle + (o.mat !== 1 && o.air === 0 ? Math.abs(Math.sin(clock * 21)) * 0.035 * Math.min(1, Math.abs(fw) / 9) : 0);
    const w = clamp(o.w * 0.35, -0.3, 0.3); c.driver.rotation.z = w * 0.35; c.driver.position.x = w * 0.12; c.head.rotation.set(-o.pitch * 0.6, w * 1.6, w * 0.5); const tx = clamp(-o.pitch * 1.4 + (o.air > 0 ? 0.12 : 0), -0.35, 0.35), tz = clamp(-o.roll * 1.3 - w * 0.5, -0.35, 0.35); c.cv += ((tx - c.cx) * 130 - c.cv * 5) * dt; c.cw += ((tz - (c.cz || 0)) * 130 - c.cw * 5) * dt; c.cx += c.cv * dt; c.cz = (c.cz || 0) + c.cw * dt; c.clubs.rotation.set(clamp(c.cx, -0.4, 0.4), 0, clamp(c.cz, -0.4, 0.4)); for (const q of c.wheels) q.a += fw / q.r * dt; wheels.put(c, clamp(-steer * 0.45 - (o.dv || 0) * 0.8, -0.55, 0.55));
  }
  return { grp, view, seat, drop(o) { const v = views.get(o); if (v) { scene.remove(v.root); v.dispose(); views.delete(o); } }, views,
    update(S, dt, clock) {
      for (const I of [...carts, hoa, ...cars]) I.count = 0; const tilt = v => Math.atan2(W.Hg(v.x - Math.sin(v.h), v.z - Math.cos(v.h)) - W.Hg(v.x + Math.sin(v.h), v.z + Math.cos(v.h)), 2);
      for (const v of S.traffic) { const p = tilt(v); if (v.hoa) put(hoa, v.x, v.y, v.z, v.h, p); else if (v.cart) put(carts[v.k], v.x, v.y, v.z, v.h, p); else put(cars[v.k], v.x, v.y, v.z, v.h, p, TINT.pcar[v.tint]); }
      for (const I of [...carts, hoa, ...cars]) { I.instanceMatrix.needsUpdate = I.instanceColor.needsUpdate = true; I.visible = I.count > 0; }
      wheels.begin(); for (const [o, v] of views) drawCart(v, dt, clock, o.steer || 0); wheels.end();
      posse.forEach((p, i) => { const o = S.posse[i]; p.g.visible = !!o; if (!o) return; p.g.position.set(o.x, o.y, o.z); p.g.rotation.set(o.pg + o.pitch * 0.6, o.h + o.dv, o.rz + o.roll * 0.6); const on = S.heat > 0 && Math.sin(clock * 11 + i) > 0; p.L[0].material.color.set(on ? 0xff5a3a : 0x4a0f0a); p.L[1].material.color.set(!on && S.heat > 0 ? 0x5a8aff : 0x0f1a4a); });
      for (const k in FX) FX[k].count = 0; for (const p of S.fx) { const k = p.e.k; if (!FX[k]) { FX[k] = inst(town.geos[k], 46); } const I = FX[k]; if (I.count >= 46) continue; O.position.set(p.x, p.y, p.z); O.rotation.set(p.rx, p.ry, p.rz); O.scale.setScalar(p.e.s); O.updateMatrix(); I.setMatrixAt(I.count, O.matrix); I.setColorAt(I.count++, TINT[k] ? C.setRGB(...(p.e.t || [1, 1, 1])) : C.set(0xffffff)); } for (const k in FX) { FX[k].instanceMatrix.needsUpdate = FX[k].instanceColor.needsUpdate = true; FX[k].visible = FX[k].count > 0; }
    } };
}

/* soft round particles */
export function makePuffs(scene) {
  const N = 460, x = new Float32Array(N * 3), c = new Float32Array(N * 4), s = new Float32Array(N), P = Array.from({ length: N }, () => ({ t: 1, l: 0 })), g = new THREE.BufferGeometry(); let k = 0; g.setAttribute('position', new THREE.BufferAttribute(x, 3)); g.setAttribute('col', new THREE.BufferAttribute(c, 4)); g.setAttribute('sz', new THREE.BufferAttribute(s, 1));
  const m = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, uniforms: { h: { value: 800 } }, vertexShader: 'attribute vec4 col;attribute float sz;varying vec4 c;uniform float h;void main(){c=col;vec4 m=modelViewMatrix*vec4(position,1.);gl_Position=projectionMatrix*m;gl_PointSize=sz*h*projectionMatrix[1][1]*.5/max(.5,-m.z);}', fragmentShader: 'varying vec4 c;void main(){vec2 p=gl_PointCoord-.5;float r=length(p)*2.;if(r>1.)discard;float a=c.a*(1.-smoothstep(.55,1.,r));gl_FragColor=vec4(c.rgb*(.86+.28*smoothstep(.6,-.6,p.y+p.x*.4)),a);\n#include <colorspace_fragment>\n}' });
  const T = new THREE.Points(g, m); T.frustumCulled = false; T.renderOrder = 6; scene.add(T); const A = { dim: 1, size: h => { m.uniforms.h.value = h; },
    puff(px, py, pz, o = {}) { const p = P[k = (k + 1) % N]; C.set(o.c ?? 0xffffff); if (!o.lit) C.multiplyScalar(A.dim); Object.assign(p, { x: px, y: py, z: pz, vx: o.vx || 0, vy: o.vy || 0, vz: o.vz || 0, g: o.g || 0, t: 0, l: o.l || 0.7, s: o.s || 0.8, gr: o.gr ?? 1.6, a: o.a ?? 0.7, r: C.r, gg: C.g, b: C.b }); },
    burst(px, py, pz, n, o) { for (let i = 0; i < n; i++) { const a = Math.random() * 6.28, v = (o.v || 3) * (0.4 + Math.random()); A.puff(px, py, pz, { ...o, c: Array.isArray(o.c) ? o.c[i % o.c.length] : o.c, vx: Math.cos(a) * v, vz: Math.sin(a) * v, vy: (o.up ?? 3) * (0.5 + Math.random()) }); } },
    step(dt) { P.forEach((p, i) => { if (p.t >= p.l) { s[i] = 0; return; } p.t += dt; p.vy -= p.g * dt; p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt; const q = clamp(p.t / p.l, 0, 1); x[i * 3] = p.x; x[i * 3 + 1] = p.y; x[i * 3 + 2] = p.z; s[i] = p.s * (1 + (p.gr - 1) * q); c[i * 4] = p.r; c[i * 4 + 1] = p.gg; c[i * 4 + 2] = p.b; c[i * 4 + 3] = p.a * (1 - q * q); }); g.attributes.position.needsUpdate = g.attributes.col.needsUpdate = g.attributes.sz.needsUpdate = true; } }; return A;
}

/* columns of light over places worth driving to, the pointing arrow, spinning pickups and thrown parcels */
export function makeMarkers(scene, W) {
  const cv = document.createElement('canvas'); cv.width = 4; cv.height = 64; const g = cv.getContext('2d'), a = g.createLinearGradient(0, 64, 0, 0); a.addColorStop(0, 'rgba(255,255,255,.85)'); a.addColorStop(0.35, 'rgba(255,255,255,.28)'); a.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = a; g.fillRect(0, 0, 4, 64); const t = new THREE.CanvasTexture(cv), geo = new THREE.CylinderGeometry(1, 1, 1, 32, 1, true).translate(0, 0.5, 0), pool = Array.from({ length: 26 }, () => { const m = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ map: t, transparent: true, depthWrite: false, side: THREE.DoubleSide, fog: false })); m.visible = false; m.renderOrder = 4; scene.add(m); return m; });
  const ab = new Geo(); ab.add(boxG(0.34, 0.16, 0.8), 0x35c86f, { pos: [0, 0, -0.35], r: 0.3 }); { const s = new THREE.Shape([[-0.55, 0], [0, 0.9], [0.55, 0]].map(p => new THREE.Vector2(...p))); ab.add(new THREE.ExtrudeGeometry(s, { depth: 0.16, bevelEnabled: true, bevelSize: 0.04, bevelThickness: 0.03, bevelSegments: 2 }).rotateX(Math.PI / 2).translate(0, 0.08, 0), 0x35c86f, { r: 0.3 }); } const arrow = new THREE.Mesh(ab.build(), solidMaterial({ env: 1.2 })); arrow.visible = false; arrow.rotation.order = 'YXZ'; scene.add(arrow);
  const mat = solidMaterial({ env: 1 }), GEO = {
    teeth: b => { for (const [y, r] of [[0.13, 0], [-0.13, Math.PI]]) { b.add(new THREE.TorusGeometry(0.32, 0.1, 8, 20, Math.PI).rotateX(Math.PI / 2), 0xf07a86, { pos: [0, y * 1.4, 0], r: 0.3 }); for (let i = 0; i < 9; i++) { const q = 0.2 + i * 0.34; b.add(rbox(0.1, 0.17, 0.08, 0.03, 2), 0xfffdf2, { pos: [Math.cos(q) * 0.32, y * 0.5, Math.sin(q) * 0.32], rot: [0, -q + Math.PI / 2, 0], r: 0.15 }); } } },
    parcel: b => { b.add(rbox(0.5, 0.36, 0.4, 0.03, 2), 0xc9975c); b.add(boxG(0.52, 0.37, 0.08), 0xe2342b); }, letter: b => { b.add(boxG(0.34, 0.03, 0.22), 0xfffdf6); b.add(boxG(0.07, 0.035, 0.07), 0xe2342b, { pos: [0.11, 0, -0.06] }); }, flamingo: b => { b.add(sph(0.26, 12, 9), 0xff6fa8, { pos: [0, 0.1, 0], sc: [0.8, 0.9, 1.25] }); b.add(cyl(0.05, 0.07, 0.5, 8), 0xff6fa8, { pos: [0, 0.4, 0.3] }); b.add(sph(0.1, 10, 8), 0xff6fa8, { pos: [0, 0.68, 0.34] }); b.add(cyl(0.01, 0.05, 0.18, 6), 0x222222, { pos: [0, 0.63, 0.47], rot: [1.9, 0, 0] }); for (const x of [-0.07, 0.07]) b.add(cyl(0.018, 0.018, 0.6, 6), 0x55555a, { pos: [x, -0.35, 0] }); },
  }, G2 = {}, geoOf = k => { if (!G2[k]) { const b = new Geo(); GEO[k](b); G2[k] = b.build(); } return G2[k]; }, fly = [];
  return { arrow, pickup(k, x, z, s = 1.6) { const m = new THREE.Mesh(geoOf(k), mat); m.scale.setScalar(s); m.position.set(x, W.H(x, z) + 1.15, z); m.castShadow = true; m.userData.y = m.position.y; scene.add(m); return m; }, gone(m) { scene.remove(m); },
    toss(k, a, b, cb, T = 0.7) { const m = new THREE.Mesh(geoOf(k), mat); m.castShadow = true; scene.add(m); fly.push({ m, a, b, t: 0, T, cb }); },
    draw(list, clock, px, pz) { let i = 0; for (const q of list) { if (i >= pool.length) break; if (Math.hypot(q.x - px, q.z - pz) > 420) continue; const m = pool[i++]; m.visible = true; m.position.set(q.x, W.Hg(q.x, q.z) - 0.1, q.z); const r = q.r * (0.94 + Math.sin(clock * 4) * 0.05); m.scale.set(r, q.big ? 26 : 5, r); m.material.color.set(q.c); m.material.opacity = q.big ? 0.9 : 0.65; } for (; i < pool.length; i++) pool[i].visible = false; },
    step(dt) { for (let i = fly.length - 1; i >= 0; i--) { const f = fly[i]; f.t += dt; const k = Math.min(1, f.t / f.T); f.m.position.set(f.a[0] + (f.b[0] - f.a[0]) * k, f.a[1] + (f.b[1] - f.a[1]) * k + 4 * k * (1 - k) * 2.2, f.a[2] + (f.b[2] - f.a[2]) * k); f.m.rotation.set(f.t * 9, f.t * 6, 0); if (k >= 1) { scene.remove(f.m); fly.splice(i, 1); f.cb && f.cb(); } } } };
}
export { wrapPi, KIND };
