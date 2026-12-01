// Builds the suburb: ground, roads, houses, yard props, decor, stop signs.
// Gameplay colliders come from CONFIG.lot (lot space), never from meshes.
import * as THREE from 'three';
import { CONFIG } from '../config.js';
import { makeModel } from '../assets/assets.js';
import { mat } from '../assets/procedural.js';
import { grassTexture } from '../assets/textures.js';

const L = CONFIG.lot;

export class House {
  constructor(edge, along, address, route) {
    this.edge = edge;
    this.along = along;
    this.address = address;
    this.street = edge.name;
    this.s = route.wrap(edge.s0 + along);
    this.origin = new THREE.Vector3(edge.origin.x + edge.dir.x * along, 0, edge.origin.z + edge.dir.z * along);
    this.dir = edge.dir; this.right = edge.right;
    this.isOrder = false;
    this.status = 'none'; // none | order | delivered | missed
    this.chaos = 0;
    this.chaosEvents = 0;
    this.delivered = 0;
    this.brokenWindows = [false, false];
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

export class Neighborhood {
  constructor(scene, route) {
    this.scene = scene;
    this.route = route;
    this.houses = [];
    this.breakables = [];
    this.parkedSpots = [];
    this.pedSpots = [];
    this.bumps = [];
    this.stopSigns = [];
    this.animating = [];
    this.root = new THREE.Group();
    scene.add(this.root);
    this.buildGround();
    this.buildRoads();
    this.buildHouses();
    this.buildDecor();
    this.buildStopSigns();
  }

  buildGround() {
    const tex = grassTexture();
    tex.repeat.set(160, 160);
    const ground = new THREE.Mesh(new THREE.PlaneGeometry(1400, 1400), new THREE.MeshStandardMaterial({ map: tex, roughness: 1 }));
    ground.rotation.x = -Math.PI / 2;
    ground.receiveShadow = true;
    this.root.add(ground);
  }

  buildRoads() {
    const { halfW: W, halfH: H, roadHalf: RH, sidewalkOuter: SW, crossExtend: CE } = CONFIG.world;
    const road = mat('#4a4d52', { roughness: 0.95 });
    const walk = mat('#d5d0c6', { roughness: 0.95 });
    const strip = (x0, z0, x1, z1, m, y) => {
      const w = Math.abs(x1 - x0), d = Math.abs(z1 - z0);
      const mesh = new THREE.Mesh(new THREE.PlaneGeometry(w, d), m);
      mesh.rotation.x = -Math.PI / 2;
      mesh.position.set((x0 + x1) / 2, y, (z0 + z1) / 2);
      mesh.receiveShadow = true;
      this.root.add(mesh);
      return mesh;
    };
    const ext = 40;
    // [x0,z0,x1,z1] of each road's centreline
    const roads = [
      [-W - ext, -H, W + ext, -H], [-W - ext, H, W + ext, H],
      [-W, -H - ext, -W, H + ext], [W, -H - ext, W, H + ext],
      [0, -H - CE, 0, H + CE], [-W - CE, 0, W + CE, 0],
    ];
    this.roadLines = roads;
    for (const [x0, z0, x1, z1] of roads) {
      const horiz = z0 === z1;
      if (horiz) {
        strip(x0, z0 - SW, x1, z0 + SW, walk, 0.01);
        strip(x0, z0 - RH, x1, z0 + RH, road, 0.02);
      } else {
        strip(x0 - SW, z0, x0 + SW, z1, walk, 0.01);
        strip(x0 - RH, z0, x0 + RH, z1, road, 0.02);
      }
    }
    // dashed centre lines
    const dashGeo = new THREE.PlaneGeometry(0.25, 2.4);
    const dashMat = new THREE.MeshBasicMaterial({ color: '#f5c542' });
    const dashes = [];
    for (const [x0, z0, x1, z1] of roads) {
      const horiz = z0 === z1;
      const len = horiz ? x1 - x0 : z1 - z0;
      for (let t = 2; t < len - 2; t += 6) {
        const x = horiz ? x0 + t : x0, z = horiz ? z0 : z0 + t;
        // skip inside intersections
        const nearX = [-W, 0, W].some((v) => Math.abs(x - v) < RH + 1) && horiz;
        const nearZ = [-H, 0, H].some((v) => Math.abs(z - v) < RH + 1) && !horiz;
        if (nearX || nearZ) continue;
        dashes.push([x, z, horiz]);
      }
    }
    const inst = new THREE.InstancedMesh(dashGeo, dashMat, dashes.length);
    const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler();
    dashes.forEach(([x, z, horiz], i) => {
      e.set(-Math.PI / 2, 0, horiz ? Math.PI / 2 : 0);
      q.setFromEuler(e);
      m4.compose(new THREE.Vector3(x, 0.03, z), q, new THREE.Vector3(1, 1, 1));
      inst.setMatrixAt(i, m4);
    });
    this.root.add(inst);

    // crosswalk stripes at the cross-street intersections
    const cw = new THREE.MeshBasicMaterial({ color: '#f2f2f2' });
    const cwGeo = new THREE.PlaneGeometry(0.6, 3);
    const crossings = [];
    for (const [cx, cz] of [[0, -H], [W, 0], [0, H], [-W, 0]]) {
      for (const side of [-1, 1]) for (let k = -6; k <= 6; k += 1.5) {
        if (cz === -H || cz === H) crossings.push([cx + side * (RH + 2), cz + k, true]);
        else crossings.push([cx + k, cz + side * (RH + 2), false]);
      }
    }
    const ci = new THREE.InstancedMesh(cwGeo, cw, crossings.length);
    crossings.forEach(([x, z, alongZ], i) => {
      e.set(-Math.PI / 2, 0, alongZ ? Math.PI / 2 : 0); q.setFromEuler(e);
      m4.compose(new THREE.Vector3(x, 0.031, z), q, new THREE.Vector3(1, 1, 1));
      ci.setMatrixAt(i, m4);
    });
    this.root.add(ci);

    // speed bumps on the route
    const bumpMat = mat('#f5c542');
    for (const frac of [0.11, 0.37, 0.58, 0.83]) {
      const s = this.route.length * frac;
      const p = this.route.sample(s);
      if (p.curve) continue;
      const b = new THREE.Mesh(new THREE.BoxGeometry(RH * 2 - 0.5, 0.12, 0.9), bumpMat);
      b.position.set(p.x, 0.06, p.z);
      b.rotation.y = Math.atan2(p.tx, p.tz);
      b.receiveShadow = true;
      this.root.add(b);
      this.bumps.push(s);
    }
  }

  buildHouses() {
    const { cornerRadius } = CONFIG.world;
    const margin = 32;
    let nextAddress = [101, 201, 301, 401];
    for (const edge of this.route.edges) {
      const ranges = [[-edge.half + margin, -margin], [margin, edge.half - margin]];
      for (const [a0, a1] of ranges) {
        const len = a1 - a0;
        const n = Math.max(1, Math.floor(len / L.width));
        const spacing = len / n;
        for (let i = 0; i < n; i++) {
          const along = a0 + spacing * (i + 0.5);
          const addr = nextAddress[edge.index];
          nextAddress[edge.index] += 2;
          this.addHouse(edge, along, addr);
        }
      }
    }
    void cornerRadius;
  }

  addHouse(edge, along, address) {
    const h = new House(edge, along, address, this.route);
    const g = makeModel('house', { lot: L, address });
    g.position.copy(h.origin);
    g.rotation.y = h.yaw;
    this.root.add(g);
    h.group = g;

    const icon = makeModel('orderIcon');
    icon.position.copy(h.toWorld(0, L.roof.ridge + 2.2, (L.body.z0 + L.body.z1) / 2));
    icon.visible = false;
    this.root.add(icon);
    h.icon = icon;
    h.iconBase = icon.position.y;

    const add = (type, model, lx, lz, hx, hz, y0, y1, yawOffset = 0) => {
      const m = model;
      const wp = h.toWorld(lx, y0, lz);
      m.position.copy(wp);
      m.rotation.y = h.yaw + yawOffset;
      this.root.add(m);
      const b = { type, house: h, lx, lz, hx, hz, y0, y1, broken: false, group: m, parts: m.userData.parts, pos: wp.clone(), hits: 0 };
      h.breakables.push(b);
      this.breakables.push(b);
      return b;
    };
    const rnd = (a, b) => a + Math.random() * (b - a);
    const half = L.width / 2;

    // mailbox by the sidewalk, facing the street
    add('mailbox', makeModel('mailbox'), -2.4, 10.8, 0.32, 0.45, 0, 1.5);
    // potted plants flanking the porch
    add('flowerpot', makeModel('flowerpot'), -1.9, 18.9, 0.38, 0.38, L.porch.h, L.porch.h + 1.15);
    add('flowerpot', makeModel('flowerpot'), 1.9, 18.9, 0.38, 0.38, L.porch.h, L.porch.h + 1.15);
    if (Math.random() < 0.5) add('flowerpot', makeModel('flowerpot'), rnd(-9, -5), rnd(12, 15), 0.38, 0.38, 0, 1.15);
    // gnome
    add('gnome', makeModel('gnome'), rnd(-10, -4.5), rnd(12, 16), 0.3, 0.3, 0, 1.1, rnd(-0.5, 0.5) + Math.PI);
    // trash can at the curb next to the driveway
    add('trashcan', makeModel('trashcan'), 7.3, 10.9, 0.42, 0.42, 0, 1.15);
    // flower beds in front of the house
    add('flowerbed', makeModel('flowerbed', 3.2), -4.4, 18.6, 1.6, 0.6, 0, 0.6);
    add('flowerbed', makeModel('flowerbed', 3.2), 4.4, 18.6, 1.6, 0.6, 0, 0.6);
    // picket fence along one side of the front yard
    add('fence', makeModel('fence', 8), -half + 0.4, 15, 0.15, 4, 0, 1.0, Math.PI / 2);

    // driveway (+ sometimes a car in it)
    const drive = new THREE.Mesh(new THREE.PlaneGeometry(3.4, 20), mat('#bdb7ab'));
    drive.rotation.x = -Math.PI / 2;
    drive.position.copy(h.toWorld(9.6, 0.015, 20));
    drive.rotation.z = Math.atan2(-h.right.x, -h.right.z);
    drive.receiveShadow = true;
    this.root.add(drive);
    if (Math.random() < 0.35) this.parkedSpots.push({ house: h, lx: 9.6, lz: 23, hx: -h.right.x, hz: -h.right.z });
    // street parking in front of some houses
    if (Math.random() < 0.3) this.parkedSpots.push({ house: h, lx: rnd(-6, 4), lz: 6.6, hx: h.dir.x, hz: h.dir.z, street: true });

    // backyard trees
    for (let i = 0; i < 2; i++) {
      const t = makeModel('tree');
      t.position.copy(h.toWorld(rnd(-half + 2, half - 2), 0, rnd(33, 40)));
      this.root.add(t);
    }
    if (Math.random() < 0.6) {
      const t = makeModel('tree');
      t.position.copy(h.toWorld(rnd(-half + 1, -8), 0, rnd(12, 17)));
      this.root.add(t);
    }

    // pedestrian spots on this lot's sidewalk / mailbox
    this.pedSpots.push({ house: h });
    this.houses.push(h);
  }

  buildDecor() {
    // Outer side of the loop: simple neighbour houses and trees (decor only).
    const roofMats = ['#6d3a2e', '#465469', '#7b5440'].map((c) => mat(c, { flatShading: true }));
    const wallMats = ['#efe2c4', '#c9e2ec', '#f3c6c6', '#d6ecc0'].map((c) => mat(c));
    const bodyGeo = new THREE.BoxGeometry(11, 3.6, 9);
    const roofGeo = new THREE.ConeGeometry(8.3, 3, 4); roofGeo.rotateY(Math.PI / 4);
    for (const edge of this.route.edges) {
      for (let a = -edge.half + 6; a < edge.half + 30; a += 26) {
        if (Math.abs(a) < 16) continue;
        const ox = edge.origin.x + edge.dir.x * a - edge.right.x * 26;
        const oz = edge.origin.z + edge.dir.z * a - edge.right.z * 26;
        const yaw = Math.atan2(-edge.dir.z, edge.dir.x);
        const body = new THREE.Mesh(bodyGeo, wallMats[Math.floor(Math.random() * wallMats.length)]);
        body.position.set(ox, 1.8, oz); body.rotation.y = yaw; body.castShadow = true; body.receiveShadow = true;
        const roof = new THREE.Mesh(roofGeo, roofMats[Math.floor(Math.random() * roofMats.length)]);
        roof.position.set(ox, 5.1, oz); roof.rotation.y = yaw; roof.scale.set(1, 1, 0.82); roof.castShadow = true;
        this.root.add(body, roof);
        const t = makeModel('tree');
        t.position.set(ox + edge.dir.x * 12 - edge.right.x * 6, 0, oz + edge.dir.z * 12 - edge.right.z * 6);
        this.root.add(t);
      }
    }
    // Inner park around the centre intersection
    for (let i = 0; i < 40; i++) {
      const x = (Math.random() - 0.5) * 2 * (this.route.W - 50);
      const z = (Math.random() - 0.5) * 2 * (this.route.H - 50);
      if (Math.abs(x) < 14 || Math.abs(z) < 14) continue;
      const t = makeModel('tree');
      t.position.set(x, 0, z);
      t.scale.setScalar(1 + Math.random() * 0.6);
      this.root.add(t);
    }
  }

  buildStopSigns() {
    const p = {};
    for (const it of this.route.intersections) {
      this.route.sample(it.s - 12, p);
      const sign = makeModel('stopSign');
      sign.position.set(p.x + p.rx * 9.3, 0, p.z + p.rz * 9.3);
      sign.rotation.y = Math.atan2(-p.tx, -p.tz);
      this.root.add(sign);
      this.stopSigns.push({ s: it.s, it, group: sign });
    }
  }

  // Houses whose lot is near a world point
  housesNear(x, z, r = 40) {
    const out = [];
    for (const h of this.houses) {
      const dx = h.origin.x - x, dz = h.origin.z - z;
      if (dx * dx + dz * dz < (r + 30) * (r + 30)) out.push(h);
    }
    return out;
  }

  update(dt, time) {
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
