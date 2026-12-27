#!/usr/bin/env python3
"""Turns the raw OpenStreetMap extract into public/data/world.json. No dependencies.
   Usage: python3 tools/build-world.py extract.json public/data/world.json
   Units are decimetres, x = east, z = south, origin near the middle of the map. Business names are dropped on purpose:
   the game puts its own made-up ones on the signs."""
import json, math, sys, collections
S, W, N, E = 33.6195, -112.2745, 33.6695, -112.2135
LAT0, LON0 = 33.6445, -112.2440
KX, KZ = 111320 * math.cos(math.radians(LAT0)), 110920
src = json.load(open(sys.argv[1]))['elements']
xz = lambda p: ((p['lon'] - LON0) * KX, -(p['lat'] - LAT0) * KZ)
X0, Z0 = (W - LON0) * KX, -(N - LAT0) * KZ
X1, Z1 = (E - LON0) * KX, -(S - LAT0) * KZ
inside = lambda p, m=0: X0 - m < p[0] < X1 + m and Z0 - m < p[1] < Z1 + m
q = lambda v: int(round(v * 10))
flat = lambda P: [q(c) for p in P for c in p]
def area(P): return sum(P[i][0] * P[(i + 1) % len(P)][1] - P[(i + 1) % len(P)][0] * P[i][1] for i in range(len(P))) / 2
def dp(P, tol, keep=lambda i: False):
    if len(P) < 3: return P
    mark = {0, len(P) - 1} | {i for i in range(len(P)) if keep(i)}
    ks = sorted(mark); st = list(zip(ks, ks[1:]))
    while st:
        a, b = st.pop(); ax, az = P[a]; bx, bz = P[b]; dx, dz = bx - ax, bz - az; L = math.hypot(dx, dz) or 1e-9; best, bi = tol, -1
        for i in range(a + 1, b):
            d = abs((P[i][0] - ax) * dz - (P[i][1] - az) * dx) / L if L > .01 else math.hypot(P[i][0] - ax, P[i][1] - az)
            if d > best: best, bi = d, i
        if bi > 0: mark.add(bi); st += [(a, bi), (bi, b)]
    return [P[i] for i in sorted(mark)]
def clip_line(P):
    out, cur = [], []
    for p in P:
        if inside(p): cur.append(p)
        else:
            if len(cur) > 1: out.append(cur)
            cur = []
    if len(cur) > 1: out.append(cur)
    return out
def clip_poly(P):
    for ax, lim, sg in ((0, X0, 1), (0, X1, -1), (1, Z0, 1), (1, Z1, -1)):
        o = []
        for i, p in enumerate(P):
            r = P[i - 1]; a, b = (p[ax] - lim) * sg, (r[ax] - lim) * sg
            if (a >= 0) != (b >= 0): t = a / (a - b); o.append((p[0] + (r[0] - p[0]) * t, p[1] + (r[1] - p[1]) * t))
            if a >= 0: o.append(p)
        P = o
        if len(P) < 3: return []
    return P

ways = [(e['tags'], [xz(p) for p in e['geometry']], e['id']) for e in src if e['type'] == 'way' and len(e['geometry']) > 1]
ways = [w for w in ways if any(inside(p) for p in w[1])]
# ---- roads
CLS = {'residential': 'r', 'unclassified': 'r', 'living_street': 'r', 'tertiary': 't', 'tertiary_link': 't', 'secondary': 's', 'secondary_link': 't', 'primary': 'p', 'primary_link': 't', 'motorway': 'm', 'motorway_link': 'l', 'service': 'v', 'footway': 'f', 'path': 'f', 'cycleway': 'c', 'track': 'c', 'pedestrian': 'f'}
use = collections.Counter(); names, roads = [''], []
rw = [w for w in ways if w[0].get('highway') in CLS and w[0].get('indoor') != 'yes' and not w[0].get('area') and w[0].get('service') != 'driveway' and w[0].get('footway') != 'crossing']
key = lambda p: (q(p[0]), q(p[1]))
for t, P, _ in rw:
    for p in {key(p) for p in P}: use[p] += 1
nix = {}
for t, P, _ in rw:
    c = CLS[t['highway']]
    if c == 'v' and t.get('service') == 'parking_aisle': c = 'a'
    n = t.get('name', ''); 
    if n not in nix: nix[n] = len(names) if n else 0; n and names.append(n)
    try: lanes = int(t.get('lanes', 0))
    except ValueError: lanes = 0
    one = {'yes': 1, '-1': -1}.get(t.get('oneway'), 0) or (1 if c == 'm' or t.get('junction') == 'roundabout' else 0)
    for seg in clip_line(P):
        s = dp(seg, .35, lambda i: use[key(seg[i])] > 1)
        roads.append([c, nix[n], lanes, one, 1 if t.get('bridge') == 'yes' else 0, flat(s)])
# ---- areas
A = collections.defaultdict(list)
for t, P, _ in ways:
    if len(P) < 4 or math.dist(P[0], P[-1]) > 1: 
        if t.get('golf') == 'hole': A['hole'].append([int(t.get('ref', '0').split(';')[0] or 0) if t.get('ref', '0').isdigit() else 0, int(t.get('par', 4) or 4), flat(dp(P, .5))])
        if t.get('waterway') in ('river', 'stream', 'canal'): A['wash'] += [flat(dp(s, 1.5)) for s in clip_line(P)]
        if t.get('barrier') == 'wall': A['wall'] += [flat(dp(s, .3)) for s in clip_line(P)]
        continue
    P = clip_poly(P[:-1])
    if len(P) < 3 or abs(area(P)) < 12: continue
    k = None; g, l, n, u, a = (t.get(x) for x in ('golf', 'leisure', 'natural', 'landuse', 'amenity'))
    if t.get('role') == 'inner': k = 'isle'
    elif n == 'water' or g in ('water_hazard', 'lateral_water_hazard') or t.get('water'): k = 'dry' if t.get('intermittent') == 'yes' else 'water'
    elif g in ('fairway', 'green', 'bunker', 'tee'): k = g
    elif l == 'golf_course': k = 'course'
    elif l == 'swimming_pool': k = 'pool'
    elif l in ('park', 'recreation_ground', 'garden', 'dog_park') or u in ('grass', 'recreation_ground', 'cemetery', 'village_green'): k = 'grass'
    elif l == 'pitch': k = 'dirt' if t.get('sport') in ('baseball', 'softball') else 'court' if t.get('sport') in ('tennis', 'basketball', 'pickleball') else 'grass'
    elif a == 'parking': k = 'lot'
    elif u in ('retail', 'commercial', 'industrial'): k = 'retail'
    elif a == 'school': k = 'school'
    elif n in ('sand', 'scrub'): k = 'scrub'
    elif 'Westbrook Village' in t.get('name', ''): k = 'village'
    if k: A[k].append(flat(dp(P + [P[0]], .4)[:-1]))
# ---- road index, for deciding which way a house faces
G = collections.defaultdict(list)
for c, _, _, _, _, F in roads:
    if c not in 'rtsv': continue
    P = [(F[i] / 10, F[i + 1] / 10) for i in range(0, len(F), 2)]
    for a, b in zip(P, P[1:]):
        for i in range(int(min(a[0], b[0]) // 50), int(max(a[0], b[0]) // 50) + 1):
            for j in range(int(min(a[1], b[1]) // 50), int(max(a[1], b[1]) // 50) + 1): G[i, j].append((a, b, c))
def near(x, z, classes='rt'):
    best = (1e9, 0, 0, '')
    for i in range(-1, 2):
        for j in range(-1, 2):
            for a, b, c in G[int(x // 50) + i, int(z // 50) + j]:
                if c not in classes: continue
                dx, dz = b[0] - a[0], b[1] - a[1]; t = max(0, min(1, ((x - a[0]) * dx + (z - a[1]) * dz) / (dx * dx + dz * dz or 1))); px, pz = a[0] + dx * t, a[1] + dz * t; d = math.hypot(px - x, pz - z)
                if d < best[0]: best = (d, px, pz, c)
    return best
HW = {'r': 4.6, 't': 6.5, 's': 10, 'v': 3}
def rect(P):
    best = None
    for i in range(len(P)):
        ax, az = P[i]; bx, bz = P[(i + 1) % len(P)]; L = math.hypot(bx - ax, bz - az)
        if L < 1: continue
        ux, uz = (bx - ax) / L, (bz - az) / L; U = [p[0] * ux + p[1] * uz for p in P]; V = [-p[0] * uz + p[1] * ux for p in P]
        w, d = max(U) - min(U), max(V) - min(V)
        if best is None or w * d < best[0]: cu, cv = (max(U) + min(U)) / 2, (max(V) + min(V)) / 2; best = (w * d, cu * ux - cv * uz, cu * uz + cv * ux, ux, uz, w, d)
    return best
H, B, seen = [], [], set()
amen = [(xz(e) if e['type'] == 'node' else xz(e['geometry'][0]), e['tags']) for e in src if e['tags'].get('amenity') or e['tags'].get('shop')]
for t, P, i in ways:
    if 'building' not in t or i in seen: continue
    seen.add(i); P = P[:-1]
    if len(P) < 3 or not all(inside(p, -2) for p in P): continue
    ar = abs(area(P)); bt = t['building']
    if ar < 28: continue
    r = rect(P)
    if not r: continue
    _, cx, cz, ux, uz, w, d = r
    if bt in ('carport', 'roof'): H.append([q(cx), q(cz), q(w), q(d), round(math.atan2(ux, uz) * 100), 9, 0]); continue
    if ar < 720 and bt not in ('retail', 'commercial', 'school', 'industrial', 'church', 'apartments') and 'amenity' not in t and 'shop' not in t:
        k = max(.82, min(1, math.sqrt(ar / (w * d)))); rd = near(cx, cz)
        if rd[0] > 70: rd = near(cx, cz, 'rtv')
        dx, dz = (rd[1] - cx, rd[2] - cz) if rd[0] < 1e8 else (0, 1)
        sides = [(ux, uz, w, d), (-ux, -uz, w, d), (-uz, ux, d, w), (uz, -ux, d, w)]; f = max(sides, key=lambda s: s[0] * dx + s[1] * dz)
        dep, wid = f[2] * k, f[3] * k; drive = max(0, f[0] * dx + f[1] * dz - dep / 2 - HW.get(rd[3], 5)) if rd[0] < 60 else 0
        H.append([q(cx), q(cz), q(wid), q(dep), round(math.atan2(f[0], f[1]) * 100), 1 if ar < 90 else 0, q(min(drive, 40))])
    else:
        am = t.get('amenity') or t.get('shop') and 'shop' or ''
        if not am:
            for p, tt in amen:
                if abs(p[0] - cx) < w / 2 and abs(p[1] - cz) < d / 2: am = tt.get('amenity') or 'shop'; break
        if t.get('leisure') == 'stadium' or 'Broadway' in t.get('name', ''): am = 'theatre' if 'Broadway' in t.get('name', '') else 'stadium'
        P = dp(P + [P[0]], .5)[:-1]; P = P[::-1] if area(P) < 0 else P
        lv = t.get('building:levels', '0'); lv = int(lv) if lv.isdigit() else 0
        rd = near(cx, cz, 'tsrv'); B.append([bt[:4], am[:10], lv, q(rd[1]), q(rd[2]), flat(P)])
poi = [[(e['tags'].get('amenity') or e['tags'].get('leisure') or e['tags'].get('golf') or e['tags'].get('natural') or e['tags'].get('highway'))[:12], *map(q, xz(e))] for e in src if e['type'] == 'node' and inside(xz(e)) and (e['tags'].get('amenity') in ('restaurant', 'fast_food', 'cafe', 'bank', 'fuel', 'fountain') or e['tags'].get('golf') == 'pin' or e['tags'].get('natural') == 'tree' or e['tags'].get('highway') in ('traffic_signals', 'stop', 'street_lamp', 'bus_stop') or e['tags'].get('leisure') == 'swimming_pool')]
out = {'credit': 'Map data © OpenStreetMap contributors, ODbL', 'origin': [LAT0, LON0], 'box': [q(X0), q(Z0), q(X1), q(Z1)], 'names': names, 'roads': roads, 'houses': H, 'blds': B, 'poi': poi, **A}
s = json.dumps(out, separators=(',', ':'), ensure_ascii=False); open(sys.argv[2], 'w').write(s)
print(len(s), 'bytes;', {k: len(v) for k, v in out.items() if isinstance(v, list)}, [X0, Z0, X1, Z1])
