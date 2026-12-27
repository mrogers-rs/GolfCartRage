/* Builds the world, drives from the Lakes toward P83 for two minutes and fails on anything broken. */
import fs from 'node:fs';
import { buildWorld } from '../public/js/world.js';
import { createSim } from '../public/js/actors.js';
import { CARTS } from '../public/js/carts.js';
import { MISSIONS } from '../public/js/missions.js';
import { CAST } from '../public/js/story.js';
const must = (ok, t) => { if (!ok) { console.error('FAIL', t); process.exit(1); } console.log('ok  ', t); };
const W = buildWorld(JSON.parse(fs.readFileSync(new URL('../public/data/world.json', import.meta.url)))), S = createSim(W), n = W.near(-1950, -1600, 't'), from = [n.x, n.z];
must(W.houses.length > 14000, 'houses'); must(W.holes.length > 40, 'golf holes');
must(MISSIONS.every(m => CAST[m.who] && W.near(...m.at, 'rtsp', 8)), 'every errand has a giver and a street');
must(W.ramps.every(r => W.mat(r.x, r.z) !== 1 && W.waterAt(r.x, r.z) == null), 'ramps are off the road');
S.spawnMe(CARTS[1], n.x, n.z, n.h); for (let i = 0; i < 7200; i++) { const m = S.me; if (i % 30 === 0) for (let a = -1; a < 2; a++) for (let b = -1; b < 2; b++) { const c = W.chunkAt(m.x + a * 160, m.z + b * 160); if (c) W.items(c); } S.step(1 / 60, { ...S.follow(m, 960, 1240, 1 / 60), l: 0 }, 0); S.ev.length = 0; }
must(Number.isFinite(S.me.x + S.me.z + S.me.y), 'physics stays finite'); must(Math.hypot(S.me.x - from[0], S.me.z - from[1]) > 800, 'the cart gets somewhere'); must(S.traffic.length > 5 && S.peds.length > 5, 'traffic and residents');
S.crime(3, 'test'); for (let i = 0; i < 900; i++) { S.step(1 / 60, { s: 0, g: 1, b: 0, l: 0 }, 0); S.ev.length = 0; } must(S.posse.length > 0 || S.heat === 0, 'the Posse shows up');
