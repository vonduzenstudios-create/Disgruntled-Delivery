// Builds the world the route runs through (see layout.js): suburbs, two river
// bridges and downtown, with roads, delivery targets on both sides of the
// street, cross streets, stop signs, traffic lights and decor.
//
// Delivery targets are "houses" (suburban houses and downtown shops and
// apartment blocks). Each one carries its own lot layout (`house.lot`, from
// CONFIG.lot or CONFIG.cityLot) in "lot space": x runs along the street and z
// is the distance from the road centreline towards the building. Gameplay
// colliders come from that layout, never from meshes.
import * as THREE from 'three';
import { CONFIG } from '../config.js';
import { LAYOUT } from './layout.js';
import { makeModel } from '../assets/assets.js';
import { mat } from '../assets/procedural.js';
import { grassTexture } from '../assets/textures.js';

const rnd = (a, b) => a + Math.random() * (b - a);
const pick = (arr) => arr[Math.floor(Math.random() * arr.length)];

// Road cross-sections per district.
const ROAD = {
  suburb: { half: CONFIG.world.roadHalf, walk: CONFIG.world.sidewalkOuter, lot: CONFIG.lot },
  city: { half: CONFIG.cityLot.roadHalf, walk: CONFIG.cityLot.sidewalkOuter, lot: CONFIG.cityLot },
  bridge: { half: CONFIG.world.roadHalf, walk: CONFIG.world.sidewalkOuter, lot: null },
};

export class House {
  // frame: origin on the road centreline, dir along the street, right from the
  // road towards the building.
  constructor({ origin, dir, right, s, address, street, lot, district }) {
    this.lot = lot;
    this.district = district;
    this.address = address;
    this.street = street;
    this.s = s;
    this.origin = new THREE.Vector3(origin.x, 0, origin.z);
    this.dir = dir; this.right = right;
    // pedestrians walk in this frame
    this.edge = { origin: { x: origin.x, z: origin.z }, dir, right, name: street };
    this.along = 0;
    this.isOrder = false;
    this.status = 'none'; // none | order | delivered | missed
    this.chaos = 0;
    this.chaosEvents = 0;
    this.delivered = 0;
    this.brokenWindows = lot.windows.map(() => false);
    this.breakables = [];
    this.roofPackages = 0;
  }
  toLocal(p, out = {}) {
    const dx = p.x - this.origin.x, dz = p.z - this.origin.z;
    out.x = dx * this.dir.x + dz * this.dir.z;
    out.z = dx * this.right.x + dz * this.right.z;
    out.y = p.y;
    return out;
  }
  toWorld(x, y, z, out = new THREE.Vector3()) {
    return out.set(this.origin.x + this.dir.x * x + this.right.x * z, y, this.origin.z + this.dir.z * x + this.right.z * z);
  }
  // world direction of a lot-space vector
  dirToWorld(x, z, out = new THREE.Vector3()) {
    return out.set(this.dir.x * x + this.right.x * z, 0, this.dir.z * x + this.right.z * z);
  }
  get yaw() { return Math.atan2(-this.dir.z, this.dir.x); }
  roofY(lz) {
    const L = this.lot;
    const r = L.roof, mid = (r.z0 + r.z1) / 2, half = (r.z1 - r.z0) / 2;
    return L.body.h + (r.ridge - L.body.h) * (1 - Math.abs(lz - mid) / half);
  }
  setStatus(st) {
    this.status = st;
    const p = this.group.userData.parts;
    const colors = { order: '#2ee86b', delivered: '#ffcc00', missed: '#ff3b3b' };
    if (p.outline) p.outline.visible = st !== 'none';
    if (p.outlineMat && colors[st]) p.outlineMat.color.set(colors[st]);
    if (this.icon) {
      this.icon.visible = st !== 'none';
      this.icon.userData.parts.mat.color.set(colors[st] || '#2ee86b');
    }
  }
}

const CHUNK = 160;

export class Neighborhood {
  constructor(scene, route, layout = LAYOUT) {
    this.scene = scene;
    this.route = route;
    this.layout = layout;
    this.houses = [];
    this.breakables = [];
    this.parkedSpots = [];
    this.pedSpots = [];
    this.bumps = [];
    this.stopSigns = [];
    this.animating = [];
    this.crossStreets = [];
    this.bridges = [];
    this.focus = null;   // set to the van's position so far chunks can be hidden
    this.root = new THREE.Group();
    scene.add(this.root);
    this.chunks = new Map();
    this.chunkT = 0;

    this.registerCrossStreets();
    this.buildGround();
    this.buildRoads();
    this.buildBridges();
    this.buildLots();
    this.buildDecor();
    this.buildSignals();
    this.buildBumps();
  }

  // Everything that isn't terrain goes into a chunk so it can be hidden when far.
  chunk(x, z) {
    const cx = Math.floor(x / CHUNK), cz = Math.floor(z / CHUNK);
    const key = cx + ',' + cz;
    let g = this.chunks.get(key);
    if (!g) {
      g = new THREE.Group();
      g.userData.center = new THREE.Vector3((cx + 0.5) * CHUNK, 0, (cz + 0.5) * CHUNK);
      this.chunks.set(key, g);
      this.root.add(g);
    }
    return g;
  }
  place(obj, x, z) { this.chunk(x, z).add(obj); return obj; }

  // ── layout helpers ────────────────────────────────────────────────────────
  registerCrossStreets() {
    for (const cs of this.layout.crossStreets) {
      const road = ROAD[cs.district];
      const st = { ...cs, half: road.half, walk: road.walk, crossings: [] };
      for (const e of this.route.edges) {
        const vertical = cs.axis === 'z';
        // the cross street must be perpendicular to this leg
        if (vertical ? Math.abs(e.dir.z) > 0.01 : Math.abs(e.dir.x) > 0.01) continue;
        const legFixed = vertical ? e.origin.z : e.origin.x;
        if (legFixed < cs.min || legFixed > cs.max) continue;
        const along = vertical ? (cs.at - e.origin.x) * e.dir.x : (cs.at - e.origin.z) * e.dir.z;
        if (along < e.trimStart || along > e.len - e.trimEnd) continue;
        const x = vertical ? cs.at : e.origin.x, z = vertical ? e.origin.z : cs.at;
        const zone = e.zones.find((zn) => along >= zn.from && along <= zn.to);
        const it = { s: this.route.sOnEdge(e, along), x, z, cross: true, street: st, edge: e.index, along, district: zone?.district || cs.district };
        this.route.addCrossing(it);
        st.crossings.push({ t: legFixed, x, z, half: ROAD[it.district].half, it });
      }
      this.crossStreets.push(st);
    }
  }

  // along-distance cuts on a leg where something crosses it
  legCuts(e) {
    const cuts = [];
    for (const st of this.crossStreets) for (const c of st.crossings) if (c.it.edge === e.index) cuts.push({ at: c.it.along, half: st.walk });
    return cuts;
  }

  // ground height at a point (the river is below the road)
  groundAt(x, z) {
    const rv = this.layout.river;
    if (x <= rv.x0 || x >= rv.x1) return 0;
    for (const b of this.bridges) if (Math.abs(z - b.z) < b.half) return 0;
    return rv.waterY;
  }

  // ── terrain ───────────────────────────────────────────────────────────────
  buildGround() {
    const rv = this.layout.river;
    const tex = grassTexture();
    tex.repeat.set(140, 260);
    const west = new THREE.Mesh(new THREE.PlaneGeometry(1300, 3000), new THREE.MeshStandardMaterial({ map: tex, roughness: 1 }));
    west.rotation.x = -Math.PI / 2;
    west.position.set(rv.x0 - 650, 0, 0);
    west.receiveShadow = true;
    const east = new THREE.Mesh(new THREE.PlaneGeometry(1600, 3000), mat('#a7a49c', { roughness: 1 }));
    east.rotation.x = -Math.PI / 2;
    east.position.set(rv.x1 + 800, 0, 0);
    east.receiveShadow = true;
    this.root.add(west, east);

    // the river: water sunk below street level between stone embankments
    const water = new THREE.Mesh(new THREE.PlaneGeometry(rv.x1 - rv.x0, 3000), new THREE.MeshStandardMaterial({ color: '#2f7fb5', roughness: 0.25, metalness: 0.2 }));
    water.rotation.x = -Math.PI / 2;
    water.position.set((rv.x0 + rv.x1) / 2, rv.waterY, 0);
    this.root.add(water);
    const wallMat = mat('#8d8a80');
    for (const x of [rv.x0, rv.x1]) {
      const wall = new THREE.Mesh(new THREE.BoxGeometry(1.2, -rv.waterY + 0.6, 3000), wallMat);
      wall.position.set(x, rv.waterY / 2 - 0.3, 0);
      wall.receiveShadow = true;
      this.root.add(wall);
    }
    // a few boats on the river
    for (let i = 0; i < 5; i++) {
      const b = makeModel('boat');
      const z = rnd(-700, 700);
      if (Math.abs(z + 150) < 30 || Math.abs(z - 200) < 30) continue;
      b.position.set(rnd(rv.x0 + 15, rv.x1 - 15), rv.waterY - 0.3, z);
      b.rotation.y = Math.random() < 0.5 ? 0 : Math.PI;
      this.place(b, b.position.x, z);
    }
  }

  // Oriented ground strip from (x0,z0) to (x1,z1).
  strip(x0, z0, x1, z1, halfW, material, y) {
    const len = Math.hypot(x1 - x0, z1 - z0);
    const geo = new THREE.PlaneGeometry(len, halfW * 2);
    geo.rotateX(-Math.PI / 2);
    const m = new THREE.Mesh(geo, material);
    m.position.set((x0 + x1) / 2, y, (z0 + z1) / 2);
    m.rotation.y = Math.atan2(-(z1 - z0), x1 - x0);
    m.receiveShadow = true;
    this.root.add(m);
    return m;
  }

  buildRoads() {
    const roadMat = mat('#4a4d52', { roughness: 0.95 });
    const walkMat = mat('#d5d0c6', { roughness: 0.95 });
    const cityWalk = mat('#c9c3b8', { roughness: 0.95 });
    const yellow = new THREE.MeshBasicMaterial({ color: '#f5c542' });
    const white = new THREE.MeshBasicMaterial({ color: '#f2f2f2' });
    const dashes = [];   // [x, z, yaw]
    const stripes = [];  // crosswalk stripes [x, z, yaw]
    const laneEdge = CONFIG.world.lanes[0] + (CONFIG.world.lanes[1] - CONFIG.world.lanes[0]) / 2;

    // Road markings for a straight piece, skipping intersections.
    const mark = (ox, oz, dx, dz, a0, a1, cuts, parkingLine) => {
      const rx = -dz, rz = dx;
      const pieces = [[a0, a1]];
      for (const c of cuts) {
        for (let i = pieces.length - 1; i >= 0; i--) {
          const [p0, p1] = pieces[i];
          const c0 = c.at - c.half - 1, c1 = c.at + c.half + 1;
          if (c1 <= p0 || c0 >= p1) continue;
          pieces.splice(i, 1);
          if (p0 < c0) pieces.push([p0, c0]);
          if (c1 < p1) pieces.push([c1, p1]);
        }
      }
      for (const [p0, p1] of pieces) {
        if (p1 - p0 < 2) continue;
        const sx = ox + dx * p0, sz = oz + dz * p0, ex = ox + dx * p1, ez = oz + dz * p1;
        for (const off of [-0.22, 0.22]) this.strip(sx + rx * off, sz + rz * off, ex + rx * off, ez + rz * off, 0.08, yellow, 0.03);
        if (parkingLine) for (const off of [-parkingLine, parkingLine]) this.strip(sx + rx * off, sz + rz * off, ex + rx * off, ez + rz * off, 0.08, white, 0.03);
        for (let t = p0 + 2; t < p1 - 2; t += 7) {
          for (const off of [-laneEdge, laneEdge]) dashes.push([ox + dx * t + rx * off, oz + dz * t + rz * off, Math.atan2(dx, dz)]);
        }
      }
    };
    const crosswalk = (cx, cz, dx, dz, half) => {
      // stripes across a road running along (dx,dz), centred at (cx,cz)
      const rx = -dz, rz = dx;
      for (let k = -half + 0.8; k <= half - 0.8; k += 1.5) stripes.push([cx + rx * k, cz + rz * k, Math.atan2(dx, dz)]);
    };

    // ── the route's legs, zone by zone ──
    for (const e of this.route.edges) {
      const cuts = this.legCuts(e);
      const ext = 30;
      e.zones.forEach((zn, i) => {
        const road = ROAD[zn.district];
        const a0 = i === 0 ? -ext : zn.from, a1 = i === e.zones.length - 1 ? e.len + ext : zn.to;
        const x0 = e.origin.x + e.dir.x * a0, z0 = e.origin.z + e.dir.z * a0;
        const x1 = e.origin.x + e.dir.x * a1, z1 = e.origin.z + e.dir.z * a1;
        if (zn.district !== 'bridge') this.strip(x0, z0, x1, z1, road.walk, zn.district === 'city' ? cityWalk : walkMat, 0.01);
        this.strip(x0, z0, x1, z1, road.half, roadMat, 0.02);
        mark(e.origin.x, e.origin.z, e.dir.x, e.dir.z, Math.max(zn.from, e.trimStart), Math.min(zn.to, e.len - e.trimEnd), cuts,
          zn.district === 'city' ? road.half - 3.1 : 0);
        for (const c of cuts) {
          if (c.at < zn.from || c.at > zn.to) continue;
          for (const side of [-1, 1]) {
            const t = c.at + side * (c.half + 1.6);
            crosswalk(e.origin.x + e.dir.x * t, e.origin.z + e.dir.z * t, e.dir.x, e.dir.z, road.half);
          }
        }
      });
    }
    // rounded corners so the van's curb lane stays on asphalt
    for (const sg of this.route.segs) {
      if (sg.kind !== 'arc') continue;
      const road = ROAD[this.route.zoneAt(sg.s0 + sg.len / 2).district];
      const lo = Math.min(sg.a0, sg.a1), hi = Math.max(sg.a0, sg.a1);
      for (const [hw, m, y] of [[road.walk, road === ROAD.city ? cityWalk : walkMat, 0.012], [road.half, roadMat, 0.022]]) {
        const ring = new THREE.Mesh(new THREE.RingGeometry(this.route.R - hw, this.route.R + hw, 20, 1, -hi, hi - lo), m);
        ring.rotation.x = -Math.PI / 2;
        ring.position.set(sg.cx, y, sg.cz);
        ring.receiveShadow = true;
        this.root.add(ring);
      }
    }

    // ── cross streets ──
    for (const st of this.crossStreets) {
      const v = st.axis === 'z';
      const x0 = v ? st.at : st.min, z0 = v ? st.min : st.at, x1 = v ? st.at : st.max, z1 = v ? st.max : st.at;
      this.strip(x0, z0, x1, z1, st.walk, st.district === 'city' ? cityWalk : walkMat, 0.008);
      this.strip(x0, z0, x1, z1, st.half, roadMat, 0.018);
      const cuts = st.crossings.map((c) => ({ at: c.t - st.min, half: ROAD[c.it.district].walk }));
      // cross streets that cross each other
      for (const o of this.crossStreets) {
        if (o === st || o.axis === st.axis) continue;
        if (o.at > st.min && o.at < st.max && st.at > o.min && st.at < o.max) cuts.push({ at: o.at - st.min, half: o.walk });
      }
      // the river: cross streets stop at the bank
      mark(x0, z0, v ? 0 : 1, v ? 1 : 0, 0, st.max - st.min, cuts, st.district === 'city' ? st.half - 3.1 : 0);
    }

    const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), one = new THREE.Vector3(1, 1, 1);
    const inst = (geo, material, list, y) => {
      const im = new THREE.InstancedMesh(geo, material, list.length);
      list.forEach(([x, z, yaw], i) => {
        e.set(0, yaw, 0); q.setFromEuler(e);
        m4.compose(new THREE.Vector3(x, y, z), q, one);
        im.setMatrixAt(i, m4);
      });
      im.receiveShadow = true;
      this.root.add(im);
    };
    const dashGeo = new THREE.PlaneGeometry(0.16, 2.6); dashGeo.rotateX(-Math.PI / 2);
    inst(dashGeo, white, dashes, 0.03);
    const cwGeo = new THREE.PlaneGeometry(0.7, 3.2); cwGeo.rotateX(-Math.PI / 2);
    inst(cwGeo, white, stripes, 0.031);
  }

  buildBridges() {
    const rv = this.layout.river;
    for (const e of this.route.edges) {
      for (const zn of e.zones) {
        if (zn.district !== 'bridge') continue;
        const half = ROAD.bridge.walk;
        const p0 = { x: e.origin.x + e.dir.x * zn.from, z: e.origin.z + e.dir.z * zn.from };
        const p1 = { x: e.origin.x + e.dir.x * zn.to, z: e.origin.z + e.dir.z * zn.to };
        const len = zn.to - zn.from;
        const cx = (p0.x + p1.x) / 2, cz = (p0.z + p1.z) / 2;
        const yaw = Math.atan2(-e.dir.z, e.dir.x);
        this.bridges.push({ z: cz, x: cx, half: half + 0.5 });
        const g = new THREE.Group();
        g.position.set(cx, 0, cz);
        g.rotation.y = yaw;
        // deck, walkways and railings (local x along the road)
        const deck = new THREE.Mesh(new THREE.BoxGeometry(len, 1.6, half * 2 + 1), mat('#8e8a83'));
        deck.position.y = -0.81; deck.receiveShadow = true; deck.castShadow = true;
        g.add(deck);
        for (const s of [-1, 1]) {
          const walk = new THREE.Mesh(new THREE.BoxGeometry(len, 0.2, half - ROAD.bridge.half), mat('#cfc9bd'));
          walk.position.set(0, 0.1, s * (ROAD.bridge.half + (half - ROAD.bridge.half) / 2));
          walk.receiveShadow = true;
          const rail = new THREE.Mesh(new THREE.BoxGeometry(len, 0.15, 0.15), mat('#c0392b'));
          rail.position.set(0, 1.1, s * (half + 0.3));
          g.add(walk, rail);
          for (let x = -len / 2; x <= len / 2; x += 4) {
            const post = new THREE.Mesh(new THREE.BoxGeometry(0.15, 1.1, 0.15), mat('#c0392b'));
            post.position.set(x, 0.55, s * (half + 0.3));
            g.add(post);
          }
        }
        // piers in the river
        for (const px of [rv.x0 + 30, rv.x1 - 30]) {
          const lx = (px - cx) * e.dir.x + 0 * e.dir.z;
          const pier = new THREE.Mesh(new THREE.BoxGeometry(4, -rv.waterY, half * 2 - 2), mat('#8d8a80'));
          pier.position.set(lx, rv.waterY / 2 - 1.6, 0);
          g.add(pier);
          const tower = makeModel('bridgeTower', { span: half * 2 + 3, h: 30 });
          tower.position.set(lx, 0, 0);
          tower.rotation.y = Math.PI / 2;
          g.add(tower);
        }
        // suspension cables between the towers and down to the ends
        const cableMat = new THREE.LineBasicMaterial({ color: '#7f1d1d' });
        const tx = [(rv.x0 + 30 - cx) * e.dir.x, (rv.x1 - 30 - cx) * e.dir.x].sort((a, b) => a - b);
        for (const s of [-1, 1]) {
          const pts = [];
          const z = s * (half + 1.5);
          const top = 23;
          for (let i = 0; i <= 40; i++) {
            const x = -len / 2 + (len * i) / 40;
            let y;
            if (x < tx[0]) y = 1 + (top - 1) * ((x + len / 2) / (tx[0] + len / 2)) ** 1.6;
            else if (x > tx[1]) y = 1 + (top - 1) * ((len / 2 - x) / (len / 2 - tx[1])) ** 1.6;
            else { const u = (x - tx[0]) / (tx[1] - tx[0]); y = top - (top - 4) * 4 * u * (1 - u); }
            pts.push(new THREE.Vector3(x, y, z));
          }
          g.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts), cableMat));
        }
        this.place(g, cx, cz);
        // lamps along the bridge
        for (let a = zn.from + 10; a < zn.to; a += 30) {
          for (const s of [-1, 1]) {
            const lamp = makeModel('streetLamp');
            const x = e.origin.x + e.dir.x * a + e.right.x * s * (half - 0.4), z = e.origin.z + e.dir.z * a + e.right.z * s * (half - 0.4);
            lamp.position.set(x, 0, z);
            // the arm (-X) reaches over the road
            lamp.rotation.y = Math.atan2(-s * e.right.z, s * e.right.x);
            this.place(lamp, x, z);
          }
        }
      }
    }
  }

  // ── delivery targets ──────────────────────────────────────────────────────
  buildLots() {
    const addr = new Map();
    for (const e of this.route.edges) {
      const cuts = this.legCuts(e);
      for (const zn of e.zones) {
        if (zn.district === 'bridge') continue;
        const base = ROAD[zn.district].lot;
        const cornerMargin = zn.district === 'city' ? 52 : 48;
        for (const side of [1, -1]) {
          // free stretches of this side of the street
          let pieces = [[Math.max(zn.from + base.width / 2 + 4, cornerMargin), Math.min(zn.to - base.width / 2 - 4, e.len - cornerMargin)]];
          if (zn.from > 0) pieces[0][0] = Math.max(pieces[0][0], zn.from + 6);
          for (const c of cuts) {
            const c0 = c.at - c.half - 3, c1 = c.at + c.half + 3;
            pieces = pieces.flatMap(([p0, p1]) => {
              if (c1 <= p0 || c0 >= p1) return [[p0, p1]];
              const out = [];
              if (p0 < c0) out.push([p0, c0]);
              if (c1 < p1) out.push([c1, p1]);
              return out;
            });
          }
          for (const [p0, p1] of pieces) {
            const len = p1 - p0;
            const n = Math.floor(len / base.width);
            if (n < 1) continue;
            const spacing = len / n;
            for (let i = 0; i < n; i++) {
              const along = p0 + spacing * (i + 0.5);
              const key = zn.name + side;
              const start = zn.district === 'city' ? 100 + e.index * 200 : 100 * (e.index + 1);
              const a = addr.get(key) ?? (start + (side > 0 ? 1 : 2));
              addr.set(key, a + 2);
              this.addLot(e, zn, side, along, a);
            }
          }
        }
      }
    }
  }

  addLot(e, zn, side, along, address) {
    const city = zn.district === 'city';
    let lot = ROAD[zn.district].lot;
    let kind = 'house';
    if (city) {
      kind = Math.random() < 0.62 ? 'shop' : 'apartment';
      const h = kind === 'shop' ? pick([7, 8, 9.5]) : pick([12, 15, 18]);
      lot = { ...lot, body: { ...lot.body, h }, roof: { ...lot.roof, ridge: h + 0.02 } };
    }
    const dir = side > 0 ? { ...e.dir } : { x: -e.dir.x, z: -e.dir.z };
    const right = { x: -dir.z, z: dir.x };
    const origin = { x: e.origin.x + e.dir.x * along, z: e.origin.z + e.dir.z * along };
    const h = new House({ origin, dir, right, s: this.route.sOnEdge(e, along), address, street: zn.name, lot, district: zn.district });
    // the lot's own group lives in the chunk of its building
    const mid = h.toWorld(0, 0, (lot.body.z0 + lot.body.z1) / 2);
    const lotRoot = this.chunk(mid.x, mid.z);

    const g = makeModel(kind, { lot, address });
    g.position.copy(h.origin);
    g.rotation.y = h.yaw;
    lotRoot.add(g);
    h.group = g;
    h.kind = kind;

    const icon = makeModel('orderIcon');
    icon.position.copy(h.toWorld(0, lot.roof.ridge + 2.2, (lot.body.z0 + lot.body.z1) / 2));
    if (city) icon.position.copy(h.toWorld(0, lot.body.h + 2.6, lot.body.z0 + 2));
    icon.visible = false;
    lotRoot.add(icon);
    h.icon = icon;
    h.iconBase = icon.position.y;

    const add = (type, model, lx, lz, hx, hz, y0, y1, yawOffset = 0) => {
      const wp = h.toWorld(lx, y0, lz);
      model.position.copy(wp);
      model.rotation.y = h.yaw + yawOffset;
      lotRoot.add(model);
      const b = { type, house: h, lx, lz, hx, hz, y0, y1, broken: false, group: model, parts: model.userData.parts, pos: wp.clone(), hits: 0 };
      h.breakables.push(b);
      this.breakables.push(b);
      return b;
    };
    const deco = (key, lx, lz, yawOffset = 0, scale = 1) => {
      const m = makeModel(key);
      m.position.copy(h.toWorld(lx, 0, lz));
      m.rotation.y = h.yaw + yawOffset;
      if (scale !== 1) m.scale.setScalar(scale);
      lotRoot.add(m);
      return m;
    };

    if (city) this.cityProps(h, lot, add, deco);
    else this.suburbProps(h, lot, add, deco, lotRoot);

    this.pedSpots.push({ house: h });
    this.houses.push(h);
  }

  suburbProps(h, L, add, deco, lotRoot) {
    const half = L.width / 2;
    add('mailbox', makeModel('mailbox'), -2.4, 10.8, 0.32, 0.45, 0, 1.5);
    add('flowerpot', makeModel('flowerpot'), -1.9, 18.9, 0.38, 0.38, L.porch.h, L.porch.h + 1.15);
    add('flowerpot', makeModel('flowerpot'), 1.9, 18.9, 0.38, 0.38, L.porch.h, L.porch.h + 1.15);
    if (Math.random() < 0.5) add('flowerpot', makeModel('flowerpot'), rnd(-9, -5), rnd(12, 15), 0.38, 0.38, 0, 1.15);
    add('gnome', makeModel('gnome'), rnd(-10, -4.5), rnd(12, 16), 0.3, 0.3, 0, 1.1, rnd(-0.5, 0.5) + Math.PI);
    add('trashcan', makeModel('trashcan'), 7.3, 10.9, 0.42, 0.42, 0, 1.15);
    add('flowerbed', makeModel('flowerbed', 3.2), -4.4, 18.6, 1.6, 0.6, 0, 0.6);
    add('flowerbed', makeModel('flowerbed', 3.2), 4.4, 18.6, 1.6, 0.6, 0, 0.6);
    add('fence', makeModel('fence', 8), -half + 0.4, 15, 0.15, 4, 0, 1.0, Math.PI / 2);

    // driveway (+ sometimes a car in it)
    const drive = new THREE.Mesh(new THREE.PlaneGeometry(3.4, 20), mat('#bdb7ab'));
    drive.rotation.x = -Math.PI / 2;
    drive.position.copy(h.toWorld(9.6, 0.015, 20));
    drive.rotation.z = Math.atan2(-h.right.x, -h.right.z);
    drive.receiveShadow = true;
    lotRoot.add(drive);
    if (Math.random() < 0.45) this.parkedSpots.push({ house: h, lx: 9.6, lz: 23, hx: -h.right.x, hz: -h.right.z });

    // trees
    for (let i = 0; i < 2; i++) deco('tree', rnd(-half + 2, half - 2), rnd(33, 40));
    if (Math.random() < 0.6) deco('tree', rnd(-half + 1, -8), rnd(12, 17));
    if (Math.random() < 0.5) deco('tree', rnd(-half, half), rnd(44, 58), 0, rnd(1, 1.5));
  }

  cityProps(h, L, add, deco) {
    const shop = h.kind === 'shop';
    add('trashcan', makeModel('trashcan'), rnd(-9, -7), 11.3, 0.42, 0.42, 0, 1.15);
    if (Math.random() < 0.45) add('newsBox', makeModel('newsBox'), rnd(6.5, 8.5), 11.4, 0.3, 0.27, 0, 1.2);
    if (shop && Math.random() < 0.6) add('sandwichBoard', makeModel('sandwichBoard'), pick([-2.9, 2.9]), 14.2, 0.36, 0.3, 0, 1.0, Math.PI / 2);
    if (shop && Math.random() < 0.45) {
      const x = pick([-5.6, 5.6]);
      add('cafeTable', makeModel('cafeTable'), x, 13.3, 1.2, 0.5, 0, 2.6);
    }
    if (!shop || Math.random() < 0.4) {
      add('planter', makeModel('planter'), -2.8, 15.6, 0.45, 0.45, 0, 1.6);
      add('planter', makeModel('planter'), 2.8, 15.6, 0.45, 0.45, 0, 1.6);
    }
    // street trees in sidewalk pits and lamps along the curb
    if (Math.random() < 0.5) deco('tree', pick([-L.width / 2 + 1.5, L.width / 2 - 1.5]), 11.6, 0, 0.8);
    if (Math.random() < 0.55) deco('streetLamp', L.width / 2 - 0.5, 11.0, -Math.PI / 2);
    // parallel parking along the curb
    for (const x of [-5.5, 4.5]) {
      if (Math.random() < 0.55) this.parkedSpots.push({ house: h, lx: x + rnd(-1, 1), lz: L.roadHalf - 1.7, hx: h.dir.x, hz: h.dir.z, street: true });
    }
  }

  // ── decor ─────────────────────────────────────────────────────────────────
  // Is (x,z) clear of roads, lots and the river (with margin r)?
  isFree(x, z, r) {
    const rv = this.layout.river;
    if (x > rv.x0 - 20 - r && x < rv.x1 + 20 + r) return false;
    for (const e of this.route.edges) {
      const dx = x - e.origin.x, dz = z - e.origin.z;
      const along = dx * e.dir.x + dz * e.dir.z;
      const lat = Math.abs(dx * e.right.x + dz * e.right.z);
      if (along < -60 - r || along > e.len + 60 + r) continue;
      if (lat < 60 + r) return false;
    }
    for (const st of this.crossStreets) {
      const v = st.axis === 'z';
      const d = Math.abs((v ? x : z) - st.at), t = v ? z : x;
      if (t > st.min - r && t < st.max + r && d < st.walk + 4 + r) return false;
    }
    return true;
  }

  buildDecor() {
    const rv = this.layout.river;
    // Downtown skyline: towers on a jittered grid, tallest near the middle.
    const cityCx = 220, cityCz = 25;
    for (let x = rv.x1 + 30; x < 780; x += 44) {
      for (let z = -500; z < 580; z += 44) {
        const w = rnd(18, 30), d = rnd(18, 30);
        const px = x + rnd(-4, 4), pz = z + rnd(-4, 4);
        if (!this.isFree(px, pz, Math.max(w, d) / 2)) continue;
        const dist = Math.hypot(px - cityCx, pz - cityCz);
        const h = Math.max(12, rnd(0.6, 1.2) * (95 - dist * 0.16));
        const t = makeModel('tower', { w, d, h });
        t.position.set(px, 0, pz);
        t.rotation.y = pick([0, Math.PI / 2]);
        this.place(t, px, pz);
      }
    }
    // Suburbs: trees and parkland wherever there's room.
    for (let i = 0; i < 420; i++) {
      const x = rnd(-1100, rv.x0 - 5), z = rnd(-650, 700);
      if (!this.isFree(x, z, 2)) {
        // the riverside park strip is fine for trees
        if (!(x > rv.x0 - 40 && x < rv.x0 - 4 && Math.abs(z + 150) > 14 && Math.abs(z - 200) > 14 && Math.abs(z - 25) > 14)) continue;
      }
      const t = makeModel('tree');
      t.position.set(x, 0, z);
      t.scale.setScalar(rnd(1, 1.6));
      this.place(t, x, z);
    }
  }

  // Stop signs in the suburbs, traffic lights downtown (always red, naturally).
  buildSignals() {
    const p = {};
    for (const it of this.route.intersections) {
      const district = it.district || this.route.zoneAt(it.s).district;
      const city = district === 'city';
      const road = ROAD[district] || ROAD.suburb;
      const back = it.corner ? this.route.R * 0.8 + 6 : (it.street?.walk || 10) + 3;
      this.route.sample(it.s - back, p);
      const off = road.half + (city ? 1.0 : 1.3);
      const sign = makeModel(city ? 'trafficLight' : 'stopSign');
      const x = p.x + p.rx * off, z = p.z + p.rz * off;
      sign.position.set(x, 0, z);
      sign.rotation.y = Math.atan2(-p.tx, -p.tz);
      this.place(sign, x, z);
      this.stopSigns.push({ s: it.s, it, group: sign, kind: city ? 'redLight' : 'stopSign' });
    }
  }

  buildBumps() {
    const bumpMat = mat('#f5c542');
    for (const frac of this.layout.bumps) {
      const s = this.route.length * frac;
      if (this.route.zoneAt(s).district !== 'suburb') continue;
      if (this.route.intersections.some((it) => Math.abs(this.route.delta(it.s, s)) < 25)) continue;
      const p = this.route.sample(s);
      if (p.curve) continue;
      const b = new THREE.Mesh(new THREE.BoxGeometry(CONFIG.world.roadHalf * 2 - 0.5, 0.12, 0.9), bumpMat);
      b.position.set(p.x, 0.06, p.z);
      b.rotation.y = Math.atan2(p.tx, p.tz);
      b.receiveShadow = true;
      this.root.add(b);
      this.bumps.push(s);
    }
  }

  // Houses whose lot is near a world point
  housesNear(x, z, r = 40) {
    const out = [];
    for (const h of this.houses) {
      const dx = h.origin.x - x, dz = h.origin.z - z;
      if (dx * dx + dz * dz < (r + 34) * (r + 34)) out.push(h);
    }
    return out;
  }

  update(dt, time) {
    // hide far-away chunks (fog hides them anyway)
    this.chunkT -= dt;
    if (this.focus && this.chunkT <= 0) {
      this.chunkT = 0.25;
      const vd = CONFIG.world.viewDistance + CHUNK * 0.7;
      for (const g of this.chunks.values()) {
        const c = g.userData.center;
        const dx = c.x - this.focus.x, dz = c.z - this.focus.z;
        g.visible = dx * dx + dz * dz < vd * vd;
      }
    }
    for (const h of this.houses) {
      if (h.icon.visible) {
        h.icon.position.y = h.iconBase + Math.sin(time * 2.5 + h.address) * 0.35;
        h.icon.rotation.y = time * 1.5;
      }
    }
    for (let i = this.animating.length - 1; i >= 0; i--) {
      const a = this.animating[i];
      a.t += dt;
      const k = Math.min(1, a.t / a.dur);
      a.fn(k, a.t);
      if (k >= 1) this.animating.splice(i, 1);
    }
  }

  animate(dur, fn) { this.animating.push({ t: 0, dur, fn }); }
}
