// Package physics. Hand-rolled (no physics engine) so the throw feel is fully
// tunable: gravity, tumbling spin, bounce, roll, settling flat, envelopes that
// flutter, and collisions against the gameplay colliders of the world.
import * as THREE from 'three';
import { CONFIG, PACKAGE_TYPES } from '../config.js';
import { makeModel } from '../assets/assets.js';

const L = CONFIG.lot;
const G = CONFIG.physics.gravity;
const UP = new THREE.Vector3(0, 1, 0);
const tmpV = new THREE.Vector3();
const tmpV2 = new THREE.Vector3();
const tmpQ = new THREE.Quaternion();
const tmpM = new THREE.Matrix4();
const loc = {}, locPrev = {};
const AXES = [new THREE.Vector3(1, 0, 0), new THREE.Vector3(0, 1, 0), new THREE.Vector3(0, 0, 1)];

const MODEL_KEY = { envelope: 'packageEnvelope', medium: 'packageMedium', large: 'packageLarge', fragile: 'packageFragile' };

export function randomPackageType() {
  const entries = Object.entries(PACKAGE_TYPES);
  const total = entries.reduce((a, [, d]) => a + d.weight, 0);
  let r = Math.random() * total;
  for (const [k, d] of entries) { r -= d.weight; if (r <= 0) return k; }
  return 'medium';
}

export class Package {
  constructor(scene, type, pos, vel, { stray = false } = {}) {
    this.type = type;
    this.def = PACKAGE_TYPES[type];
    const sz = this.def.size.map((v) => v * (0.92 + Math.random() * 0.16));
    this.half = new THREE.Vector3(sz[0] / 2, sz[1] / 2, sz[2] / 2);
    this.r = Math.max(this.half.x, this.half.y, this.half.z);
    this.group = makeModel(MODEL_KEY[type], { type, size: sz });
    this.mesh = this.group.userData.parts?.mesh || this.group.children[0] || this.group;
    scene.add(this.group);
    this.pos = pos.clone();
    this.vel = vel.clone();
    this.startPos = pos.clone();
    this.q = new THREE.Quaternion().setFromEuler(new THREE.Euler(Math.random() * 6, Math.random() * 6, Math.random() * 6));
    const spin = type === 'envelope' ? 14 : type === 'large' ? 4 : 8;
    this.ang = new THREE.Vector3((Math.random() - 0.5) * spin, (Math.random() - 0.5) * spin, (Math.random() - 0.5) * spin);
    this.state = 'flying';     // flying | ground | rest | stuck | gone
    this.age = 0;
    this.groundTime = 0;
    this.restTime = 0;
    this.landed = false;
    this.evaluated = false;
    this.shattered = false;
    this.stray = stray;
    this.squash = 0;
    this.cooldowns = new Map();
    this.nearMissed = new Set();
    this.flutterPhase = Math.random() * 6;
    this.sync();
  }

  get speed() { return this.vel.length(); }

  supportHeight() {
    tmpM.makeRotationFromQuaternion(this.q);
    const e = tmpM.elements;
    return Math.abs(e[1]) * this.half.x + Math.abs(e[5]) * this.half.y + Math.abs(e[9]) * this.half.z;
  }

  sync() {
    this.group.position.copy(this.pos);
    this.group.quaternion.copy(this.q);
    // squash & stretch on the inner mesh (world-up-ish squash is close enough)
    if (this.mesh !== this.group) {
      const s = this.squash;
      this.mesh.scale.set(1 + s * 0.35, 1 - s * 0.45, 1 + s * 0.35);
    }
  }

  cooldown(key, t) {
    const until = this.cooldowns.get(key) || 0;
    if (this.age < until) return false;
    this.cooldowns.set(key, this.age + t);
    return true;
  }

  remove(scene) { scene.remove(this.group); this.state = 'gone'; }
}

export class PackageSystem {
  constructor(scene, world, events) {
    this.scene = scene;
    this.world = world;     // { hood, traffic, peds }
    this.events = events;   // gameplay callbacks (see game.js)
    this.list = [];
  }

  spawn(type, pos, vel, opts) {
    const p = new Package(this.scene, type, pos, vel, opts);
    this.list.push(p);
    if (this.list.length > 140) {
      const old = this.list.find((q) => q.state === 'rest' || q.state === 'stuck');
      if (old) { old.remove(this.scene); this.list.splice(this.list.indexOf(old), 1); }
    }
    return p;
  }

  clear() { for (const p of this.list) p.remove(this.scene); this.list = []; }

  get active() { return this.list.filter((p) => p.state === 'flying' || p.state === 'ground'); }

  update(dt) {
    const steps = Math.max(1, Math.ceil(dt / (1 / 120)));
    const h = dt / steps;
    for (const p of this.list) {
      if (p.state === 'gone' || p.state === 'rest' || p.state === 'stuck') {
        if (p.squash > 0) { p.squash = Math.max(0, p.squash - dt * 4); p.sync(); }
        continue;
      }
      const houses = this.world.hood.housesNear(p.pos.x, p.pos.z, 10);
      for (let i = 0; i < steps && (p.state === 'flying' || p.state === 'ground'); i++) this.step(p, h, houses);
      p.squash = Math.max(0, p.squash - dt * 4);
      p.sync();
    }
  }

  groundHeightAt(p, houses) {
    for (const house of houses) {
      house.toLocal(p.pos, loc);
      const pr = (house.lot || L).porch;
      if (loc.x > pr.x0 && loc.x < pr.x1 && loc.z > pr.z0 && loc.z < pr.z1 + 0.2) return pr.h;
    }
    // off the side of a bridge: down into the river (and under the surface)
    const g = this.world.hood.groundAt?.(p.pos.x, p.pos.z) ?? 0;
    return g < 0 ? g - 1.5 : g;
  }

  step(p, dt, houses) {
    const d = p.def;
    p.age += dt;
    const prev = tmpV2.copy(p.pos);

    // forces
    p.vel.y -= G * d.gravityScale * dt;
    if (d.drag) p.vel.multiplyScalar(Math.exp(-d.drag * dt));
    if (d.flutter && p.state === 'flying') {
      p.flutterPhase += dt * 9;
      const sp = Math.hypot(p.vel.x, p.vel.z) || 1;
      const sideX = -p.vel.z / sp, sideZ = p.vel.x / sp;
      const f = Math.sin(p.flutterPhase) * 5.5;
      p.vel.x += sideX * f * dt; p.vel.z += sideZ * f * dt;
      p.vel.y += (Math.sin(p.flutterPhase * 0.7) * 3 + (p.vel.y < 0 ? 2.5 : 0)) * dt; // a little lift while falling
    }
    p.pos.addScaledVector(p.vel, dt);

    // integrate spin
    tmpQ.set(p.ang.x * dt * 0.5, p.ang.y * dt * 0.5, p.ang.z * dt * 0.5, 0).multiply(p.q);
    p.q.x += tmpQ.x; p.q.y += tmpQ.y; p.q.z += tmpQ.z; p.q.w += tmpQ.w;
    p.q.normalize();

    // ── world collisions ─────────────────────────────────────────────────
    for (const house of houses) {
      if (this.collideHouse(p, house, prev)) return;
    }
    if (p.state === 'gone' || p.state === 'stuck') return;
    this.collideCars(p, prev);
    this.collidePeds(p);

    // ground
    const sh = p.supportHeight();
    const gy = this.groundHeightAt(p, houses);
    if (p.pos.y - sh < gy) {
      p.pos.y = gy + sh;
      const impact = -p.vel.y;
      if (impact > 2.2) {
        if (!p.landed) { p.landed = true; p.firstLand = p.pos.clone(); }
        this.events.onImpact(p, 'ground', impact, { porch: gy > 0 });
        if (p.state === 'gone' || p.state === 'stuck') return;
        p.vel.y = impact * d.restitution;
        p.vel.x *= 0.72; p.vel.z *= 0.72;
        // tumble: convert some motion into a roll around the horizontal axis
        tmpV.set(p.vel.z, 0, -p.vel.x).multiplyScalar(1 / Math.max(0.2, p.r));
        p.ang.multiplyScalar(0.35).addScaledVector(tmpV, 0.6);
        p.squash = Math.min(1, impact / 10);
        this.checkFlowerbeds(p, houses);
      } else {
        p.vel.y = Math.max(0, p.vel.y);
        p.state = 'ground';
      }
    }
    const onGround = p.pos.y - sh <= gy + 0.02;
    if (onGround) {
      p.groundTime += dt;
      // sliding friction (more on grass, less on the road)
      const fr = d.flutter ? 5 : 2.6;
      const k = Math.exp(-fr * dt);
      p.vel.x *= k; p.vel.z *= k;
      const hs = Math.hypot(p.vel.x, p.vel.z);
      // rolling spin follows ground motion; tumbling dies down
      tmpV.set(p.vel.z, 0, -p.vel.x).multiplyScalar(0.9 / Math.max(0.2, p.r));
      p.ang.lerp(tmpV, 1 - Math.exp(-6 * dt));
      // settle flat when slow: rotate the most-vertical local axis onto world up
      if (hs < 3.5) {
        let best = 0, bestDot = 0, bestAxis = null;
        for (const a of AXES) {
          const w = tmpV.copy(a).applyQuaternion(p.q);
          const dd = w.y;
          if (Math.abs(dd) > Math.abs(bestDot)) { bestDot = dd; best = a; bestAxis = w.clone(); }
        }
        void best;
        const target = new THREE.Quaternion().setFromUnitVectors(bestAxis, bestDot > 0 ? UP : tmpV.set(0, -1, 0));
        target.multiply(p.q);
        p.q.slerp(target, 1 - Math.exp(-(hs < 1 ? 10 : 4) * dt));
        p.ang.multiplyScalar(Math.exp(-(hs < 1 ? 12 : 3) * dt));
      }
      if (hs < 0.25 && p.ang.length() < 0.6) {
        p.restTime += dt;
        if (p.restTime > 0.35) {
          p.vel.set(0, 0, 0); p.ang.set(0, 0, 0);
          p.state = 'rest';
          this.events.onSettle(p);
        }
      } else p.restTime = 0;
    }
    if (p.age > 9 && p.state !== 'rest') { p.state = 'rest'; this.events.onSettle(p); }
  }

  checkFlowerbeds(p, houses) {
    for (const house of houses) {
      house.toLocal(p.pos, loc);
      for (const b of house.breakables) {
        if (b.type !== 'flowerbed') continue;
        if (Math.abs(loc.x - b.lx) < b.hx + 0.2 && Math.abs(loc.z - b.lz) < b.hz + 0.2) {
          this.events.onProp(p, b);
        }
      }
    }
  }

  // Returns true if the package is finished for this step (absorbed/stuck).
  collideHouse(p, house, prevPos) {
    const L = house.lot || CONFIG.lot;
    house.toLocal(p.pos, loc);
    if (loc.z < L.yardZ0 - 1 || loc.z > L.backZ + 1 || Math.abs(loc.x) > L.width / 2 + 1) {
      return false;
    }
    house.toLocal(prevPos, locPrev);
    const r = p.r * 0.75;
    const b = L.body, rf = L.roof;

    // roof: anything that lands on it stays there
    if (loc.x > rf.x0 && loc.x < rf.x1 && loc.z > rf.z0 && loc.z < rf.z1 && loc.y > b.h - 0.35) {
      const ry = house.roofY(loc.z);
      if (loc.y - r * 0.6 < ry) {
        const n = house.toWorld(loc.x, ry + r * 0.55, loc.z);
        p.pos.copy(n);
        p.vel.set(0, 0, 0); p.ang.set(0, 0, 0);
        // lie on the slope
        const slope = Math.atan2(rf.ridge - b.h, (rf.z1 - rf.z0) / 2) * (loc.z < (rf.z0 + rf.z1) / 2 ? 1 : -1);
        p.q.setFromEuler(new THREE.Euler(0, house.yaw, 0)).multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), -slope));
        p.state = 'stuck';
        p.squash = 0.6;
        this.events.onRoof(p, house);
        return true;
      }
    }

    // walls
    const inX = loc.x > b.x0 - r && loc.x < b.x1 + r;
    const inZ = loc.z > b.z0 - r && loc.z < b.z1 + r;
    if (inX && inZ && loc.y < b.h + 0.05) {
      const vx = p.vel.x * house.dir.x + p.vel.z * house.dir.z;
      const vz = p.vel.x * house.right.x + p.vel.z * house.right.z;
      let nx = loc.x, nz = loc.z, nvx = vx, nvz = vz, face = null;
      if (locPrev.z <= b.z0 - r + 0.05) { face = 'front'; nz = b.z0 - r; nvz = -Math.abs(vz) * 0.3; nvx *= 0.6; }
      else if (locPrev.z >= b.z1 + r - 0.05) { face = 'back'; nz = b.z1 + r; nvz = Math.abs(vz) * 0.3; }
      else if (locPrev.x <= b.x0 - r + 0.05) { face = 'side'; nx = b.x0 - r; nvx = -Math.abs(vx) * 0.3; }
      else if (locPrev.x >= b.x1 + r - 0.05) { face = 'side'; nx = b.x1 + r; nvx = Math.abs(vx) * 0.3; }
      else { face = 'front'; nz = b.z0 - r; nvz = -Math.abs(vz) * 0.3; }

      if (face === 'front') {
        // through a window?
        for (let i = 0; i < L.windows.length; i++) {
          const w = L.windows[i];
          if (Math.abs(loc.x - w.x) < w.w / 2 + 0.15 && loc.y > w.y0 - 0.15 && loc.y < w.y1 + 0.15) {
            this.events.onWindow(p, house, i);
            p.remove(this.scene);
            return true;
          }
        }
        const dr = L.door;
        if (Math.abs(loc.x - dr.x) < dr.w / 2 + 0.1 && loc.y < L.porch.h + dr.h) {
          this.events.onImpact(p, 'door', Math.abs(vz), { house });
        } else {
          this.events.onImpact(p, 'wall', Math.abs(vz), { house });
        }
      } else {
        this.events.onImpact(p, 'wall', Math.hypot(vx, vz), { house });
      }
      if (p.state === 'gone' || p.state === 'stuck') return true;
      const np = house.toWorld(nx, p.pos.y, nz);
      p.pos.x = np.x; p.pos.z = np.z;
      p.vel.x = house.dir.x * nvx + house.right.x * nvz;
      p.vel.z = house.dir.z * nvx + house.right.z * nvz;
      p.ang.multiplyScalar(0.5);
      p.squash = 0.4;
    }

    // yard props
    for (const bk of house.breakables) {
      if (bk.type === 'flowerbed') continue;
      if (bk.broken && bk.type !== 'fence') continue;
      if (bk.broken && bk.type === 'fence') continue;
      if (Math.abs(loc.x - bk.lx) < bk.hx + r && Math.abs(loc.z - bk.lz) < bk.hz + r && loc.y > bk.y0 - r && loc.y < bk.y1 + r * 0.6) {
        const sp = p.speed;
        if (sp < 1.6) continue; // resting against a prop is fine
        if (!p.cooldown(bk, 0.4)) continue;
        this.events.onProp(p, bk);
        if (p.state === 'gone' || p.state === 'stuck') return true;
        // deflect: lose speed, pop up a little
        p.vel.multiplyScalar(sp > 6 ? 0.55 : 0.35);
        p.vel.y = Math.abs(p.vel.y) * 0.3 + 1.2;
        if (bk.type === 'fence' || bk.type === 'mailbox') {
          const vx = p.vel.x * house.dir.x + p.vel.z * house.dir.z;
          const vz = p.vel.x * house.right.x + p.vel.z * house.right.z;
          const fx = bk.type === 'fence' ? -vx : vx;
          const fz = bk.type === 'fence' ? vz : -vz;
          p.vel.x = house.dir.x * fx + house.right.x * fz;
          p.vel.z = house.dir.z * fx + house.right.z * fz;
        }
        p.ang.add(new THREE.Vector3((Math.random() - 0.5) * 8, (Math.random() - 0.5) * 8, (Math.random() - 0.5) * 8));
      }
    }
    return false;
  }

  collideCars(p, prevPos) {
    const r = p.r * 0.75;
    for (const car of this.world.traffic.cars) {
      const dx = p.pos.x - car.pos.x, dz = p.pos.z - car.pos.z;
      if (dx * dx + dz * dz > 16) continue;
      const c = Math.cos(car.yaw), s = Math.sin(car.yaw);
      const lx = dx * c - dz * s, lz = dx * s + dz * c;
      if (Math.abs(lx) > 0.95 + r || Math.abs(lz) > 2.1 + r) continue;
      const onCabin = lz > -1.35 && lz < 0.85;
      const top = onCabin ? 1.8 : 1.1;
      if (p.pos.y - r > top) continue;
      if (p.speed < 1.5) {
        // just rest on / against the car without new impacts
        if (p.pos.y - r > top - 0.3) { p.pos.y = top + r; p.vel.y = Math.max(0, p.vel.y); }
        continue;
      }
      if (!p.cooldown(car, 0.35)) continue;
      const pdx = prevPos.x - car.pos.x, pdz = prevPos.z - car.pos.z;
      const plx = pdx * c - pdz * s;
      const fromAbove = prevPos.y - r >= top - 0.25;
      const speed = p.speed;
      const zone = fromAbove ? (lz > 0.55 && lz < 1.35 ? 'windshield' : 'roof') : 'side';
      this.events.onCar(p, car, { zone, lx, lz, y: p.pos.y, speed });
      if (fromAbove) {
        p.pos.y = top + r;
        p.vel.y = Math.abs(p.vel.y) * 0.35 + 1;
        p.vel.x *= 0.7; p.vel.z *= 0.7;
      } else {
        // reflect across the car's local x
        const vlx = p.vel.x * c - p.vel.z * s, vlz = p.vel.x * s + p.vel.z * c;
        const nlx = Math.abs(plx) > 0.95 ? -vlx * 0.35 : vlx * 0.5;
        const nlz = Math.abs(plx) > 0.95 ? vlz * 0.6 : -vlz * 0.35;
        p.vel.x = nlx * c + nlz * s; p.vel.z = -nlx * s + nlz * c;
        const pushX = Math.sign(lx) * (0.95 + r);
        if (Math.abs(plx) > 0.95) { const wx = pushX * c + lz * s, wz = -pushX * s + lz * c; p.pos.x = car.pos.x + wx; p.pos.z = car.pos.z + wz; }
      }
      p.squash = 0.5;
      p.ang.multiplyScalar(0.6).add(new THREE.Vector3((Math.random() - 0.5) * 6, (Math.random() - 0.5) * 6, (Math.random() - 0.5) * 6));
    }
  }

  collidePeds(p) {
    for (const ped of this.world.peds.list) {
      const dx = p.pos.x - ped.pos.x, dz = p.pos.z - ped.pos.z;
      const d2 = dx * dx + dz * dz;
      if (d2 > 9) continue;
      const d = Math.sqrt(d2);
      const height = ped.height;
      if (d < 0.45 + p.r * 0.7 && p.pos.y < height + p.r * 0.5 && ped.canBeHit()) {
        if (!p.cooldown(ped, 1.0)) continue;
        this.events.onPed(p, ped);
        p.vel.x *= -0.25; p.vel.z *= -0.25; p.vel.y = 2;
        p.squash = 0.5;
      } else if (d < 1.9 && p.state === 'flying' && p.pos.y < height + 1.0 && p.speed > 5 && !p.nearMissed.has(ped)) {
        p.nearMissed.add(ped);
        // only counts as a near miss if it never ends up hitting them
        setTimeout(() => { if (!p.cooldowns.has(ped)) this.events.onNearMiss(p, ped); }, 250);
      }
    }
  }
}
