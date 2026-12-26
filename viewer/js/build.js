// Builds the 3D house from a normalized plan: walls with openings, floors, ceilings, roof, furniture, lights.
// Plan (x, y) maps to world (x, z); height is world y.
import * as THREE from 'three';

const EXT_T = 0.2;   // outside wall thickness, m
const INT_T = 0.12;  // partition thickness, m
const TOL = 0.2;     // how far an opening may sit off its wall line and still snap to it
const r2 = v => Math.round(v * 100) / 100;
const key = v => v.toFixed(2);

// ---------- materials and textures ----------

const matCache = new Map();
function mat(color, roughness = 0.85, extra) {
  const k = color + '|' + roughness + '|' + JSON.stringify(extra ?? 0);
  if (!matCache.has(k)) matCache.set(k, new THREE.MeshStandardMaterial({ color, roughness, ...extra }));
  return matCache.get(k);
}

function seeded(seed) {
  let s = seed;
  return () => ((s = (s * 16807) % 2147483647) / 2147483647);
}

const baseTex = {};
function canvasTexture(kind) {
  if (baseTex[kind]) return baseTex[kind];
  const c = document.createElement('canvas');
  c.width = c.height = 256;
  const g = c.getContext('2d'), rnd = seeded(kind.length * 7919 + 13);
  if (kind === 'wood') {
    // 4 plank rows; one texture tile covers 1.2 m x 0.6 m
    for (let row = 0; row < 4; row++) {
      let x = -rnd() * 120;
      while (x < 256) {
        const len = 110 + rnd() * 90, l = 58 + rnd() * 10;
        g.fillStyle = `hsl(30, 38%, ${l}%)`;
        g.fillRect(x, row * 64, len, 64);
        g.fillStyle = 'rgba(70,45,20,0.10)';
        for (let i = 0; i < 5; i++) g.fillRect(x, row * 64 + rnd() * 64, len, 1);
        g.fillStyle = 'rgba(60,40,20,0.45)';
        g.fillRect(x + len - 1, row * 64, 1.5, 64);
        x += len;
      }
      g.fillStyle = 'rgba(60,40,20,0.45)';
      g.fillRect(0, row * 64, 256, 1.5);
    }
  } else {
    // 2 x 2 tiles with grout
    g.fillStyle = '#b9b9b4';
    g.fillRect(0, 0, 256, 256);
    for (let i = 0; i < 2; i++) for (let j = 0; j < 2; j++) {
      g.fillStyle = `hsl(40, 6%, ${90 + rnd() * 5}%)`;
      g.fillRect(i * 128 + 2, j * 128 + 2, 124, 124);
    }
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = 8;
  return (baseTex[kind] = t);
}

const FLOORS = {
  living: ['wood', 1.2, 0.6, 0xffffff], dining: ['wood', 1.2, 0.6, 0xffffff], bedroom: ['wood', 1.2, 0.6, 0xf3e6d4],
  hall: ['wood', 1.2, 0.6, 0xffffff], office: ['wood', 1.2, 0.6, 0xe6d3bd], storage: ['tile', 1.2, 1.2, 0xcfcfca],
  kitchen: ['tile', 1.2, 1.2, 0xf2efe8], bath: ['tile', 0.6, 0.6, 0xc9d9dd], entrance: ['tile', 0.8, 0.8, 0x8d8a85],
  balcony: ['tile', 0.6, 0.6, 0xa9a7a0], other: ['tile', 1.2, 1.2, 0xd8d5cc],
};

function floorMaterial(type, w, d) {
  const [kind, tw, td, tint] = FLOORS[type] ?? FLOORS.other;
  const map = canvasTexture(kind).clone();
  map.repeat.set(w / tw, d / td);
  map.needsUpdate = true;
  return new THREE.MeshStandardMaterial({ map, color: tint, roughness: kind === 'wood' ? 0.55 : 0.35 });
}

// ---------- small helpers ----------

/** A group with a box() helper. x and z are the box centre, y its underside. */
function piece() {
  const g = new THREE.Group();
  g.box = (w, h, d, color, x = 0, y = 0, z = 0, rough = 0.8, extra) => {
    const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat(color, rough, extra));
    m.position.set(x, y + h / 2, z);
    m.castShadow = m.receiveShadow = true;
    g.add(m);
    return m;
  };
  return g;
}

const SIDES = {
  N: { o: 'h', n: [0, 1] }, S: { o: 'h', n: [0, -1] },
  W: { o: 'v', n: [1, 0] }, E: { o: 'v', n: [-1, 0] },
};

function sideLine(room, s) {
  if (s === 'N') return { o: 'h', c: room.y, a: room.x, b: room.x2 };
  if (s === 'S') return { o: 'h', c: room.y2, a: room.x, b: room.x2 };
  if (s === 'W') return { o: 'v', c: room.x, a: room.y, b: room.y2 };
  return { o: 'v', c: room.x2, a: room.y, b: room.y2 };
}

const overlap = (a1, b1, a2, b2) => Math.min(b1, b2) - Math.max(a1, a2);

// ---------- furniture ----------

const F = {
  sofa(w = 2.2) {
    const g = piece(), c = 0x6f7f8c;
    g.box(w, 0.4, 0.9, c, 0, 0, 0.45);
    g.box(w, 0.48, 0.22, c, 0, 0.4, 0.11);
    g.box(0.2, 0.62, 0.9, c, -w / 2 + 0.1, 0, 0.45);
    g.box(0.2, 0.62, 0.9, c, w / 2 - 0.1, 0, 0.45);
    const n = w > 1.9 ? 3 : 2, cw = (w - 0.44) / n;
    for (let i = 0; i < n; i++) g.box(cw - 0.03, 0.12, 0.62, 0x8494a1, -w / 2 + 0.22 + cw * (i + 0.5), 0.4, 0.56);
    return g;
  },
  tv(w = 1.8) {
    const g = piece();
    g.box(w, 0.42, 0.4, 0x5b4636, 0, 0, 0.2, 0.6);
    g.box(Math.min(1.4, w - 0.3), 0.8, 0.05, 0x14161a, 0, 0.95, 0.04, 0.25);
    return g;
  },
  coffee() {
    const g = piece();
    g.box(1.0, 0.05, 0.55, 0x4a3a2c, 0, 0.36, 0, 0.5);
    for (const [x, z] of [[-0.44, -0.22], [0.44, -0.22], [-0.44, 0.22], [0.44, 0.22]]) g.box(0.05, 0.36, 0.05, 0x26282b, x, 0, z);
    return g;
  },
  rug(w, d) {
    const g = piece();
    g.box(w, 0.015, d, 0xd9cdb8, 0, 0, 0, 1).castShadow = false;
    return g;
  },
  bed(w = 1.6) {
    const g = piece();
    g.box(w, 0.28, 2.1, 0x7a5c43, 0, 0, 1.05, 0.7);
    g.box(w - 0.06, 0.22, 2.0, 0xf5f3ee, 0, 0.28, 1.08, 0.95);
    g.box(w, 1.0, 0.08, 0x7a5c43, 0, 0, 0.04, 0.7);
    const pw = w > 1.3 ? 0.6 : 0.7;
    for (const x of (w > 1.3 ? [-w / 4, w / 4] : [0])) g.box(pw, 0.12, 0.4, 0xffffff, x, 0.5, 0.36, 1);
    g.box(w - 0.02, 0.07, 1.25, 0x52708a, 0, 0.5, 1.45, 1);
    return g;
  },
  nightstand() {
    const g = piece();
    g.box(0.45, 0.5, 0.4, 0x7a5c43, 0, 0, 0.2, 0.7);
    g.box(0.16, 0.26, 0.16, 0xf4e2b8, 0, 0.5, 0.2, 0.6, { emissive: 0xffd9a0, emissiveIntensity: 0.6 });
    return g;
  },
  wardrobe(w = 1.6) {
    const g = piece();
    g.box(w, 2.2, 0.6, 0xe7e2d8, 0, 0, 0.3, 0.6);
    const n = Math.max(2, Math.round(w / 0.5));
    for (let i = 1; i < n; i++) g.box(0.012, 2.1, 0.01, 0x9a958b, -w / 2 + (w / n) * i, 0.05, 0.605);
    return g;
  },
  counter(len) {
    const g = piece();
    g.box(len, 0.86, 0.6, 0xe9e6e0, 0, 0, 0.3, 0.5);
    g.box(len, 0.04, 0.63, 0x3b3e42, 0, 0.86, 0.315, 0.3);
    g.box(len, 0.7, 0.35, 0xe9e6e0, 0, 1.45, 0.175, 0.5);
    g.box(0.55, 0.012, 0.4, 0xb9c0c6, -len / 4, 0.9, 0.32, 0.2, { metalness: 0.8 });
    g.box(0.6, 0.012, 0.5, 0x0e0f10, len / 4, 0.9, 0.32, 0.15);
    return g;
  },
  fridge() {
    const g = piece();
    g.box(0.7, 1.85, 0.7, 0xc9ced3, 0, 0, 0.35, 0.3, { metalness: 0.6 });
    g.box(0.012, 1.6, 0.01, 0x7d848b, 0, 0.12, 0.705);
    return g;
  },
  chair() {
    const g = piece(), c = 0x3f4347;
    g.box(0.42, 0.04, 0.42, 0xb58a5c, 0, 0.43, 0.21);
    g.box(0.42, 0.42, 0.04, 0xb58a5c, 0, 0.47, 0.02);
    for (const [x, z] of [[-0.18, 0.03], [0.18, 0.03], [-0.18, 0.39], [0.18, 0.39]]) g.box(0.035, 0.43, 0.035, c, x, 0, z);
    return g;
  },
  dining(w = 1.4) {
    const g = piece();
    g.box(w, 0.04, 0.8, 0xb58a5c, 0, 0.72, 0, 0.5);
    for (const [x, z] of [[-w / 2 + 0.07, -0.33], [w / 2 - 0.07, -0.33], [-w / 2 + 0.07, 0.33], [w / 2 - 0.07, 0.33]]) g.box(0.05, 0.72, 0.05, 0x3f4347, x, 0, z);
    for (const x of [-w / 4, w / 4]) {
      const a = F.chair(); a.position.set(x, 0, -0.85); g.add(a);
      const b = F.chair(); b.position.set(x, 0, 0.85); b.rotation.y = Math.PI; g.add(b);
    }
    return g;
  },
  toilet() {
    const g = piece();
    g.box(0.38, 0.4, 0.52, 0xffffff, 0, 0, 0.46, 0.2);
    g.box(0.42, 0.78, 0.18, 0xffffff, 0, 0, 0.09, 0.2);
    return g;
  },
  vanity(w = 0.8) {
    const g = piece();
    g.box(w, 0.8, 0.46, 0x8b6f55, 0, 0, 0.23, 0.6);
    g.box(w + 0.02, 0.05, 0.5, 0xffffff, 0, 0.8, 0.25, 0.2);
    g.box(w - 0.15, 0.8, 0.02, 0xbfd3dc, 0, 1.1, 0.01, 0.05, { metalness: 0.9 });
    return g;
  },
  shoes(w = 1.0) {
    const g = piece();
    g.box(w, 1.1, 0.35, 0xe7e2d8, 0, 0, 0.175, 0.6);
    g.box(0.012, 1.0, 0.01, 0x9a958b, 0, 0.05, 0.355);
    return g;
  },
  desk() {
    const g = piece();
    g.box(1.4, 0.04, 0.65, 0xb58a5c, 0, 0.72, 0.33, 0.5);
    for (const x of [-0.65, 0.65]) g.box(0.04, 0.72, 0.6, 0x3f4347, x, 0, 0.33);
    const c = F.chair(); c.position.set(0, 0, 1.2); c.rotation.y = Math.PI; g.add(c);
    return g;
  },
  plant() {
    const g = piece();
    const pot = new THREE.Mesh(new THREE.CylinderGeometry(0.17, 0.13, 0.32, 12), mat(0xb9a58e, 0.9));
    pot.position.y = 0.16;
    const leaf = new THREE.Mesh(new THREE.IcosahedronGeometry(0.34, 1), mat(0x4f7d4a, 1));
    leaf.position.y = 0.72; leaf.scale.y = 1.35;
    pot.castShadow = leaf.castShadow = true;
    g.add(pot, leaf);
    return g;
  },
};

// ---------- the house ----------

export function buildHouse(plan) {
  const { rooms, openings, wallHeight: H } = plan;
  const house = new THREE.Group();
  const colliders = [];
  const cx = plan.width / 2, cz = plan.depth / 2;

  const roomAt = (x, y) => rooms.findIndex(r => x > r.x && x < r.x2 && y > r.y && y < r.y2);

  // --- wall segments: cut every room edge at every grid line, then pair up the pieces two rooms share
  const xs = [...new Set(rooms.flatMap(r => [r.x, r.x2]))].sort((a, b) => a - b);
  const ys = [...new Set(rooms.flatMap(r => [r.y, r.y2]))].sort((a, b) => a - b);
  const segs = new Map();
  const addSeg = (o, c, a, b, i) => {
    const k = `${o}|${key(c)}|${key(a)}`;
    if (!segs.has(k)) segs.set(k, { o, c, a, b, rooms: [] });
    segs.get(k).rooms.push(i);
  };
  rooms.forEach((r, i) => {
    const rx = xs.filter(v => v >= r.x && v <= r.x2), ry = ys.filter(v => v >= r.y && v <= r.y2);
    for (let j = 0; j < rx.length - 1; j++) { addSeg('h', r.y, rx[j], rx[j + 1], i); addSeg('h', r.y2, rx[j], rx[j + 1], i); }
    for (let j = 0; j < ry.length - 1; j++) { addSeg('v', r.x, ry[j], ry[j + 1], i); addSeg('v', r.x2, ry[j], ry[j + 1], i); }
  });

  const stat = new Map(); // room name -> quantities
  for (const r of rooms) {
    if (!stat.has(r.name)) stat.set(r.name, { name: r.name, type: r.type, area: 0, perimeter: 0, openArea: 0, biggest: null });
    const s = stat.get(r.name);
    s.area += r.w * r.d;
    if (!s.biggest || r.w * r.d > s.biggest.w * s.biggest.d) s.biggest = r;
  }

  const walls = [];
  for (const s of segs.values()) {
    const names = [...new Set(s.rooms.map(i => rooms[i].name))];
    if (s.rooms.length > 1 && names.length === 1) { s.joined = true; continue; } // same room on both sides: no wall
    for (const n of names) stat.get(n).perimeter += s.b - s.a;
    walls.push({ o: s.o, c: s.c, a: s.a, b: s.b, ext: s.rooms.length === 1 });
  }
  walls.sort((p, q) => (p.o < q.o ? -1 : p.o > q.o ? 1 : p.c - q.c || p.a - q.a));
  const runs = [];
  for (const w of walls) {
    const last = runs[runs.length - 1];
    if (last && last.o === w.o && last.c === w.c && last.ext === w.ext && Math.abs(last.b - w.a) < 1e-6) last.b = w.b;
    else runs.push({ ...w });
  }

  // --- walls with openings cut out
  const extMat = mat(0xe7e3da, 0.95), intMat = mat(0xf3efe7, 0.95), frameMat = mat(0x3b4046, 0.5), doorMat = mat(0x8b6f55, 0.6);
  const glassMat = new THREE.MeshStandardMaterial({ color: 0xa9cbdc, transparent: true, opacity: 0.28, roughness: 0.05, metalness: 0.1, depthWrite: false });

  const slab = (run, a, b, y0, y1, material, t, collide) => {
    if (b - a < 0.01 || y1 - y0 < 0.01) return;
    const h = run.o === 'h';
    const m = new THREE.Mesh(new THREE.BoxGeometry(h ? b - a : t, y1 - y0, h ? t : b - a), material);
    m.position.set(h ? (a + b) / 2 : run.c, (y0 + y1) / 2, h ? run.c : (a + b) / 2);
    m.castShadow = material !== glassMat;
    m.receiveShadow = true;
    house.add(m);
    if (collide) {
      colliders.push(h
        ? { minX: a, maxX: b, minZ: run.c - t / 2, maxZ: run.c + t / 2 }
        : { minX: run.c - t / 2, maxX: run.c + t / 2, minZ: a, maxZ: b });
    }
  };

  for (const run of runs) {
    const t = run.ext ? EXT_T : INT_T, material = run.ext ? extMat : intMat;
    const start = run.a - t / 2, end = run.b + t / 2;
    const cuts = openings
      .filter(o => o.o === run.o && Math.abs(o.c - run.c) <= TOL && overlap(o.a, o.b, run.a, run.b) > 0.05)
      .map(o => ({ ...o, a: Math.max(o.a, run.a + 0.02), b: Math.min(o.b, run.b - 0.02) }))
      .sort((p, q) => p.a - q.a);
    let cursor = start;
    for (const o of cuts) {
      if (o.a < cursor || o.b - o.a < 0.25) continue;
      slab(run, cursor, o.a, 0, H, material, t, true);
      slab(run, o.a, o.b, o.head, H, material, t, false);
      if (o.type === 'window') {
        slab(run, o.a, o.b, 0, o.sill, material, t, false);
        slab(run, o.a, o.b, o.sill, o.head, glassMat, 0.02, false);
        slab(run, o.a, o.b, o.sill, o.sill + 0.05, frameMat, t + 0.04, false);
        slab(run, o.a, o.b, o.head - 0.05, o.head, frameMat, 0.06, false);
        slab(run, o.a, o.a + 0.05, o.sill, o.head, frameMat, 0.06, false);
        slab(run, o.b - 0.05, o.b, o.sill, o.head, frameMat, 0.06, false);
        if (o.b - o.a > 1.4) slab(run, (o.a + o.b) / 2 - 0.025, (o.a + o.b) / 2 + 0.025, o.sill, o.head, frameMat, 0.06, false);
        colliders.push(run.o === 'h'
          ? { minX: o.a, maxX: o.b, minZ: run.c - t / 2, maxZ: run.c + t / 2 }
          : { minX: run.c - t / 2, maxX: run.c + t / 2, minZ: o.a, maxZ: o.b });
      } else if (o.type !== 'open') {
        slab(run, o.a, o.a + 0.05, 0, o.head, doorMat, t + 0.04, false);
        slab(run, o.b - 0.05, o.b, 0, o.head, doorMat, t + 0.04, false);
        slab(run, o.a, o.b, o.head - 0.05, o.head, doorMat, t + 0.04, false);
      }
      cursor = o.b;
    }
    slab(run, cursor, end, 0, H, material, t, true);
  }

  // --- room graph (which rooms connect through which doorway) and the way in from outside
  const edges = [];
  let entry = null;
  for (const o of openings) {
    const mid = (o.a + o.b) / 2;
    const p = o.o === 'h' ? [mid, o.c] : [o.c, mid];
    const d = o.o === 'h' ? [0, 1] : [1, 0];
    const ia = roomAt(p[0] - d[0] * 0.3, p[1] - d[1] * 0.3), ib = roomAt(p[0] + d[0] * 0.3, p[1] + d[1] * 0.3);
    const height = o.type === 'window' ? o.head - o.sill : o.head;
    for (const i of new Set([ia, ib])) if (i >= 0) stat.get(rooms[i].name).openArea += (o.b - o.a) * height;
    if (o.type === 'window') continue;
    if (ia >= 0 && ib >= 0) {
      if (rooms[ia].name !== rooms[ib].name) edges.push({ a: rooms[ia].name, b: rooms[ib].name, p });
    } else if ((ia >= 0 || ib >= 0) && (o.type === 'entrance' || !entry)) {
      const sign = ia >= 0 ? 1 : -1;
      entry = { room: rooms[ia >= 0 ? ia : ib].name, p, out: [p[0] + d[0] * sign * 2.6, p[1] + d[1] * sign * 2.6], strong: o.type === 'entrance' };
    }
  }

  // --- floors, ceilings, lights
  const ceilMat = mat(0xfbfaf7, 1);
  const lit = [...rooms].sort((a, b) => b.w * b.d - a.w * a.d).slice(0, 10);
  for (const r of rooms) {
    const floor = new THREE.Mesh(new THREE.PlaneGeometry(r.w, r.d), floorMaterial(r.type, r.w, r.d));
    floor.rotation.x = -Math.PI / 2;
    floor.position.set(r.x + r.w / 2, 0.02, r.y + r.d / 2);
    floor.receiveShadow = true;
    house.add(floor);
    if (r.type !== 'balcony') {
      const ceil = new THREE.Mesh(new THREE.PlaneGeometry(r.w, r.d), ceilMat);
      ceil.rotation.x = Math.PI / 2; // faces down, so a camera above looks straight through it
      ceil.position.set(r.x + r.w / 2, H, r.y + r.d / 2);
      house.add(ceil);
    }
    if (lit.includes(r) && r.type !== 'balcony') {
      const lamp = new THREE.PointLight(0xffe6c8, 2.2 + Math.min(r.w * r.d, 30) * 0.35, 12, 1.6);
      lamp.position.set(r.x + r.w / 2, H - 0.35, r.y + r.d / 2);
      house.add(lamp);
      const disc = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.22, 0.04, 20), mat(0xfff4dd, 0.4, { emissive: 0xfff0d0, emissiveIntensity: 1.2 }));
      disc.position.set(lamp.position.x, H - 0.03, lamp.position.z);
      house.add(disc);
    }
  }

  // --- plinth and roof
  const base = new THREE.Mesh(new THREE.BoxGeometry(plan.width + 0.6, 0.2, plan.depth + 0.6), mat(0x9c9a94, 1));
  base.position.set(cx, -0.09, cz);
  base.receiveShadow = true;
  house.add(base);

  const roof = new THREE.Group();
  for (const r of rooms) {
    if (r.type === 'balcony') continue;
    const m = new THREE.Mesh(new THREE.BoxGeometry(r.w + 0.5, 0.22, r.d + 0.5), mat(0x4a4f55, 0.9));
    m.position.set(r.x + r.w / 2, H + 0.12, r.y + r.d / 2);
    m.castShadow = true;
    roof.add(m);
  }
  house.add(roof);

  // --- furniture
  const sideInfo = (r, s) => {
    const l = sideLine(r, s);
    let doors = 0, windows = 0;
    for (const o of openings) {
      if (o.o !== l.o || Math.abs(o.c - l.c) > TOL || overlap(o.a, o.b, l.a, l.b) < 0.05) continue;
      if (o.type === 'window') windows++; else doors++;
    }
    for (const q of rooms) { // an edge joined to another piece of the same room is as open as a doorway
      if (q === r || q.name !== r.name) continue;
      const m = s === 'N' ? [q.y2, q.x, q.x2] : s === 'S' ? [q.y, q.x, q.x2] : s === 'W' ? [q.x2, q.y, q.y2] : [q.x, q.y, q.y2];
      if (Math.abs(m[0] - l.c) < 0.01 && overlap(m[1], m[2], l.a, l.b) > 0.05) doors++;
    }
    return { s, len: l.b - l.a, depth: l.o === 'h' ? r.d : r.w, doors, windows, score: doors * 10 + windows * 2 - (l.b - l.a) * 0.1 };
  };
  const rankSides = r => ['N', 'S', 'W', 'E'].map(s => sideInfo(r, s)).sort((a, b) => a.score - b.score);

  /** Stand an item with its back on wall side s, at fraction t along it. */
  const against = (r, s, item, t = 0.5) => {
    const l = sideLine(r, s), n = SIDES[s].n, at = l.a + (l.b - l.a) * t, inset = 0.12;
    item.position.set(l.o === 'h' ? at : l.c + n[0] * inset, 0.02, l.o === 'h' ? l.c + n[1] * inset : at);
    item.rotation.y = Math.atan2(n[0], n[1]);
    house.add(item);
  };
  /** Put an item at a point on the wall-normal of side s, `dist` metres into the room, facing `face` (1 = into room). */
  const inFront = (r, s, item, dist, face = 1, t = 0.5) => {
    const l = sideLine(r, s), n = SIDES[s].n, at = l.a + (l.b - l.a) * t;
    item.position.set(l.o === 'h' ? at : l.c + n[0] * dist, 0.02, l.o === 'h' ? l.c + n[1] * dist : at);
    item.rotation.y = Math.atan2(n[0] * face, n[1] * face);
    house.add(item);
  };

  for (const r of rooms) {
    const sides = rankSides(r), a = sides[0], b = sides.find(s => s !== a && s.len >= 1.4) ?? sides[1];
    const small = Math.min(r.w, r.d);
    if (r.type === 'living' && small >= 2.4) {
      against(r, a.s, F.tv(Math.min(1.8, a.len - 0.6)));
      const dist = Math.min(3.1, Math.max(1.7, a.depth - 1.5));
      inFront(r, a.s, F.sofa(a.len >= 3 ? 2.2 : 1.6), dist + 0.9, -1);
      inFront(r, a.s, F.coffee(), dist - 0.7);
      inFront(r, a.s, F.rug(Math.min(2.6, a.len - 0.6), 1.7), dist - 0.5);
      if (a.len > 3.4) against(r, a.s, F.plant(), 0.92);
    } else if (r.type === 'bedroom' && small >= 2.0) {
      const bw = a.len >= 3.2 ? 1.6 : a.len >= 2.6 ? 1.4 : 1.1;
      against(r, a.s, F.bed(bw));
      if (a.len >= bw + 1.2) against(r, a.s, F.nightstand(), 0.5 + (bw / 2 + 0.33) / a.len);
      if (a.len >= bw + 2.0) against(r, a.s, F.nightstand(), 0.5 - (bw / 2 + 0.33) / a.len);
      if (b && b.len >= 1.6 && b.doors === 0) against(r, b.s, F.wardrobe(Math.min(2.0, b.len - 0.6)), 0.5);
    } else if (r.type === 'kitchen' || r.type === 'dining') {
      if (r.type === 'kitchen' && a.len >= 1.8) {
        const fridge = a.len >= 2.8, len = Math.min(3.6, a.len - 0.3 - (fridge ? 0.8 : 0));
        against(r, a.s, F.counter(len), (0.15 + len / 2) / a.len);
        if (fridge) against(r, a.s, F.fridge(), (0.15 + len + 0.45) / a.len);
      }
      if (small >= 2.9) inFront(r, a.s, F.dining(small >= 3.4 ? 1.6 : 1.2), Math.max(1.9, a.depth * 0.6), 1);
    } else if (r.type === 'bath' && small >= 1.2) {
      against(r, a.s, F.toilet(), a.len >= 1.8 ? 0.25 : 0.5);
      if (a.len >= 1.8) against(r, a.s, F.vanity(Math.min(0.8, a.len * 0.4)), 0.72);
      else if (b) against(r, b.s, F.vanity(0.6), 0.5);
    } else if (r.type === 'entrance' && a.len >= 1.2) {
      against(r, a.s, F.shoes(Math.min(1.2, a.len - 0.3)));
    } else if (r.type === 'office' && small >= 2.0) {
      against(r, a.s, F.desk());
    } else if (r.type === 'balcony') {
      const long = r.w >= r.d ? 'N' : 'W';
      inFront(r, long, F.plant(), Math.min(r.w, r.d) / 2, 1, 0.08);
      inFront(r, long, F.plant(), Math.min(r.w, r.d) / 2, 1, 0.93);
    }
  }

  // --- quantities
  const quantities = [...stat.values()].map(s => ({
    name: s.name, type: s.type,
    area: s.area, perimeter: s.perimeter,
    wallArea: Math.max(0, s.perimeter * H - s.openArea),
    center: [s.biggest.x + s.biggest.w / 2, s.biggest.y + s.biggest.d / 2],
  }));

  return { house, roof, colliders, quantities, edges, entry, center: [cx, cz], size: Math.max(plan.width, plan.depth), height: H };
}

/** Sky, ground, sun and a few trees: everything around the house. */
export function buildSite(center, size) {
  const site = new THREE.Group();
  const ground = new THREE.Mesh(new THREE.CircleGeometry(90, 48), mat(0x7f9a6b, 1));
  ground.rotation.x = -Math.PI / 2;
  ground.position.set(center[0], -0.2, center[1]);
  ground.receiveShadow = true;
  site.add(ground);

  const rnd = seeded(4242);
  for (let i = 0; i < 9; i++) {
    const ang = (i / 9) * Math.PI * 2 + rnd() * 0.4, dist = size * 0.75 + 5 + rnd() * 9, h = 3 + rnd() * 2.5;
    const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.2, h * 0.45, 8), mat(0x6b5240, 1));
    const crown = new THREE.Mesh(new THREE.IcosahedronGeometry(h * 0.32, 1), mat(i % 2 ? 0x4f7d4a : 0x5f8c52, 1));
    const x = center[0] + Math.cos(ang) * dist, z = center[1] + Math.sin(ang) * dist;
    trunk.position.set(x, h * 0.22 - 0.2, z);
    crown.position.set(x, h * 0.62, z);
    crown.scale.y = 1.25;
    trunk.castShadow = crown.castShadow = true;
    site.add(trunk, crown);
  }

  site.add(new THREE.HemisphereLight(0xdfeaf5, 0x8a8578, 0.85));
  const sun = new THREE.DirectionalLight(0xfff1dc, 2.6);
  sun.position.set(center[0] - size * 0.9, size * 1.5 + 6, center[1] + size * 1.1);
  sun.target.position.set(center[0], 0, center[1]);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  const reach = size * 0.9 + 6;
  Object.assign(sun.shadow.camera, { left: -reach, right: reach, top: reach, bottom: -reach, near: 1, far: size * 4 + 40 });
  sun.shadow.bias = -0.0004;
  sun.shadow.normalBias = 0.03;
  site.add(sun, sun.target);
  return site;
}
