// Parked cars (dent, crack, alarm), slow cars on the route that the van
// swerves around, and cross traffic that has to slam on its brakes when the
// van blows through a stop sign.
import * as THREE from 'three';
import { CONFIG } from '../config.js';
import { makeModel } from '../assets/assets.js';
import { crackedWindshieldTexture } from '../assets/textures.js';
import { play, startCarAlarm } from '../assets/audio.js';

const LANE = CONFIG.world.laneOffset;
const dentGeo = new THREE.SphereGeometry(0.32, 8, 6);
const dentMat = new THREE.MeshStandardMaterial({ color: '#2b2b2b', roughness: 0.6, transparent: true, opacity: 0.55 });

export class Car {
  constructor(scene, kind) {
    this.kind = kind; // parked | loop | cross
    this.group = makeModel('car');
    this.parts = this.group.userData.parts || {};
    scene.add(this.group);
    this.pos = new THREE.Vector3();
    this.yaw = 0;
    this.speed = 0;
    this.targetSpeed = 0;
    this.dents = 0;
    this.cracked = false;
    this.alarm = null;
    this.alarmT = 0;
    this.alarmed = false;
    this.honkCd = 0;
    this.stuckT = 0;
    this.ignoreT = 0;
  }
  get fwd() { return tmpF.set(Math.sin(this.yaw), 0, Math.cos(this.yaw)); }
  sync() { this.group.position.copy(this.pos); this.group.rotation.y = this.yaw; }

  dent(lx, lz, y, fromAbove) {
    this.dents++;
    const m = new THREE.Mesh(dentGeo, dentMat);
    if (fromAbove) {
      m.position.set(lx, y > 1.4 ? 1.8 : 1.1, lz); m.scale.set(1, 0.25, 1);
      if (this.parts.cabin && y > 1.4) this.parts.cabin.scale.y = Math.max(0.75, this.parts.cabin.scale.y - 0.08);
    } else {
      const side = Math.abs(lx) > 0.9 ? Math.sign(lx) : 0;
      if (side) { m.position.set(side * 0.96, Math.min(1.0, Math.max(0.5, y)), lz); m.scale.set(0.25, 1, 1); }
      else { m.position.set(lx, Math.min(1.0, Math.max(0.5, y)), Math.sign(lz) * 2.11); m.scale.set(1, 1, 0.25); }
    }
    this.group.add(m);
    // a little shove
    this.wobble = 1;
  }

  crack() {
    if (this.cracked || !this.parts.windshield) return false;
    this.cracked = true;
    const ws = this.parts.windshield;
    if (ws.material) { ws.material = ws.material.clone(); ws.material.map = crackedWindshieldTexture(); ws.material.color.set('#ffffff'); ws.material.needsUpdate = true; }
    return true;
  }

  startAlarm() {
    if (this.alarmed) return false;
    this.alarmed = true;
    this.alarmT = 9;
    this.alarm = startCarAlarm(this.pos);
    return true;
  }

  honk(cd = 2) {
    if (this.honkCd > 0) return false;
    this.honkCd = cd;
    play('honk', { pos: this.pos });
    return true;
  }

  updateFx(dt, time) {
    this.honkCd = Math.max(0, this.honkCd - dt);
    if (this.alarmT > 0) {
      this.alarmT -= dt;
      const on = Math.sin(time * 18) > 0;
      for (const m of this.parts.lights || []) m.emissive.set(on ? (m.color.r > 0.9 && m.color.g > 0.9 ? '#ffeeaa' : '#ff2020') : '#000000');
      this.alarm?.setPos(this.pos);
      if (this.alarmT <= 0) {
        this.alarm?.stop(); this.alarm = null;
        for (const m of this.parts.lights || []) m.emissive.set('#000000');
      }
    }
    if (this.wobble > 0) {
      this.wobble = Math.max(0, this.wobble - dt * 3);
      this.group.rotation.z = Math.sin(time * 40) * 0.05 * this.wobble;
    }
  }

  stopAlarm() { this.alarm?.stop(); this.alarm = null; this.alarmT = 0; }
}
const tmpF = new THREE.Vector3();

export class Traffic {
  constructor(scene, route, hood, events) {
    this.scene = scene;
    this.route = route;
    this.events = events;
    this.cars = [];
    this.sample = {};
    // parked cars
    for (const sp of hood.parkedSpots) {
      const c = new Car(scene, 'parked');
      c.pos.copy(sp.house.toWorld(sp.lx, 0, sp.lz));
      c.yaw = Math.atan2(sp.hx, sp.hz);
      c.sync();
      this.cars.push(c);
    }
    // slow cars sharing the route
    this.loopCars = [];
    for (let i = 0; i < 3; i++) {
      const c = new Car(scene, 'loop');
      c.s = route.length * (0.22 + i * 0.29);
      c.lane = LANE;
      c.cruise = 6 + Math.random() * 1.5;
      c.speed = c.cruise;
      this.loopCars.push(c);
      this.cars.push(c);
    }
    // cross traffic on the two cross streets
    const { halfW: W, halfH: H, crossExtend: CE } = CONFIG.world;
    this.crossCars = [];
    const lines = [
      { axis: 'z', fixed: 0, min: -H - CE, max: H + CE, sign: 1 },
      { axis: 'z', fixed: 0, min: -H - CE, max: H + CE, sign: -1 },
      { axis: 'x', fixed: 0, min: -W - CE, max: W + CE, sign: 1 },
      { axis: 'x', fixed: 0, min: -W - CE, max: W + CE, sign: -1 },
      { axis: 'z', fixed: 0, min: -H - CE, max: H + CE, sign: 1 },
      { axis: 'x', fixed: 0, min: -W - CE, max: W + CE, sign: -1 },
    ];
    for (const ln of lines) {
      const c = new Car(scene, 'cross');
      c.line = ln;
      c.t = ln.min + Math.random() * (ln.max - ln.min);
      c.cruise = 9 + Math.random() * 2;
      c.speed = c.cruise;
      this.crossCars.push(c);
      this.cars.push(c);
    }
    this.directed = new Set();
    this.reset();
  }

  reset() {
    for (const c of this.cars) { c.stopAlarm(); }
    this.directed.clear();
  }

  placeLoop(c) {
    const p = this.route.sample(c.s, this.sample);
    c.pos.set(p.x + p.rx * c.lane, 0, p.z + p.rz * c.lane);
    c.yaw = Math.atan2(p.tx, p.tz);
  }
  placeCross(c) {
    const ln = c.line;
    // drive on the right: lane offset to the right of travel direction
    if (ln.axis === 'z') { c.pos.set(-ln.sign * LANE, 0, c.t); c.yaw = ln.sign > 0 ? 0 : Math.PI; }
    else { c.pos.set(c.t, 0, ln.sign * LANE); c.yaw = ln.sign > 0 ? Math.PI / 2 : -Math.PI / 2; }
  }

  // Is something in front of car c? returns {dist, other} or null
  blocker(c, van) {
    const f = c.fwd;
    const rx = -f.z, rz = f.x;
    let best = null;
    const look = 6 + c.speed * 1.1;
    const check = (o, opos) => {
      const dx = opos.x - c.pos.x, dz = opos.z - c.pos.z;
      const ahead = dx * f.x + dz * f.z;
      if (ahead <= 0.5 || ahead > look) return;
      const lat = Math.abs(dx * rx + dz * rz);
      if (lat > 2.4) return;
      if (!best || ahead < best.dist) best = { dist: ahead, other: o };
    };
    for (const o of this.cars) if (o !== c && o.kind !== 'parked') check(o, o.pos);
    check(van, van.pos);
    return best;
  }

  update(dt, time, van, playing) {
    const { halfW: W, halfH: H } = CONFIG.world;

    // ── the van's own aggression: overtaking slow cars ──
    if (playing) {
      let ahead = null;
      for (const c of this.loopCars) {
        const d = this.route.delta(van.s, c.s);
        if (d > 0 && d < 24 && Math.abs(c.lane - van.laneTarget) < 2 && (!ahead || d < ahead.d)) ahead = { c, d };
      }
      if (ahead && !van.overtaking && van.laneTarget > 0) {
        van.laneTarget = -LANE;
        van.overtaking = ahead.c;
      }
      if (van.overtaking) {
        const d = this.route.delta(van.s, van.overtaking.s);
        if (d < -7.5) {
          // cut back in right in front of them
          van.laneTarget = LANE;
          const victim = van.overtaking;
          van.overtaking = null;
          if (victim.honk(3)) this.events.onHonk(victim);
          victim.speed *= 0.5;
        }
      }
      // brake hard for anything sitting directly in the van's path
      van.brakeTarget = null;
      for (const c of this.cars) {
        if (c.kind === 'parked') continue;
        const dx = c.pos.x - van.pos.x, dz = c.pos.z - van.pos.z;
        const a = dx * van.fwd.x + dz * van.fwd.z;
        const lat = Math.abs(dx * van.right.x + dz * van.right.z);
        if (a > 2 && a < 11 && lat < 2.3 && c !== van.overtaking) {
          van.brakeTarget = Math.max(0, c.speed * 0.6);
          if (!this.braking) { this.braking = true; this.events.onVanHardBrake(); }
        }
      }
      if (van.brakeTarget === null) this.braking = false;
    }

    // ── cross-traffic director: line a car up to meet the van at the intersection
    for (const it of this.route.intersections) {
      if (!it.cross) continue;
      const d = this.route.delta(van.s, it.s);
      const key = it.s + ':' + Math.floor(van.s / this.route.length);
      if (d > 34 && d < 44 && !this.directed.has(key) && playing) {
        this.directed.add(key);
        if (Math.random() < 0.8) this.directCrossCar(it, van);
      }
    }

    // ── loop cars ──
    for (const c of this.loopCars) {
      const b = this.blocker(c, van);
      c.targetSpeed = c.cruise;
      if (c.ignoreT > 0) c.ignoreT -= dt;
      else if (b) c.targetSpeed = b.dist < 5 ? 0 : Math.min(c.cruise, (b.other.speed || 0) * 0.8);
      const dc = this.route.distToCorner(c.s);
      if (dc < 12) c.targetSpeed = Math.min(c.targetSpeed, 5);
      this.drive(c, dt);
      c.s += c.speed * dt;
      this.placeLoop(c);
      c.sync();
    }

    // ── cross cars ──
    for (const c of this.crossCars) {
      const ln = c.line;
      c.targetSpeed = c.cruise;
      // stop line logic at the loop intersections when the van is coming
      const stops = ln.axis === 'z' ? [-H, H] : [-W, W];
      for (const sv of stops) {
        const distToLine = (sv - c.t) * ln.sign - 10; // stop 10m before the crossing
        if (distToLine < -9 || distToLine > 30) continue;
        const ix = ln.axis === 'z' ? 0 : sv, iz = ln.axis === 'z' ? sv : 0;
        const vd = Math.hypot(van.pos.x - ix, van.pos.z - iz);
        if (vd < 26 && distToLine > -2) {
          c.targetSpeed = 0;
          c.hardBrake = true;
          if (c.speed > 4 && !c.slammed) {
            c.slammed = true;
            play('screech', { pos: c.pos, vol: 0.7, arg: 0.7 });
            this.events.onCrossBrake(c);
            if (c.honk(2.5)) this.events.onHonk(c);
          }
        }
      }
      if (c.targetSpeed > 0) c.slammed = false;
      const b = this.blocker(c, van);
      if (c.ignoreT > 0) c.ignoreT -= dt;
      else if (b && b.dist < 9) c.targetSpeed = Math.min(c.targetSpeed, b.dist < 5 ? 0 : 3);
      this.drive(c, dt);
      c.t += c.speed * dt * ln.sign;
      if (c.t > ln.max) c.t = ln.min; if (c.t < ln.min) c.t = ln.max;
      this.placeCross(c);
      c.sync();
      if (c.hardBrake && c.speed > 2) { c.group.rotation.x = -0.06; } else c.group.rotation.x *= 0.9;
      c.hardBrake = false;
    }

    for (const c of this.cars) c.updateFx(dt, time);
  }

  drive(c, dt) {
    const rate = c.targetSpeed < c.speed ? (c.hardBrake ? 16 : 7) : 3;
    const ds = c.targetSpeed - c.speed;
    c.speed += Math.sign(ds) * Math.min(Math.abs(ds), rate * dt);
    // deadlock breaker
    if (c.speed < 0.2 && c.targetSpeed === 0) { c.stuckT += dt; if (c.stuckT > 3) { c.ignoreT = 1.5; c.stuckT = 0; } } else c.stuckT = 0;
  }

  directCrossCar(it, van) {
    // which cross street crosses here?
    const axis = Math.abs(it.x) < 1 ? 'z' : 'x';
    const fixed = axis === 'z' ? it.z : it.x;
    const candidates = this.crossCars.filter((c) => c.line.axis === axis && c.pos.distanceTo(van.pos) > 45);
    if (!candidates.length) return;
    const c = candidates[Math.floor(Math.random() * candidates.length)];
    // come from inside the loop (the van's right side) so the player sees it
    const inward = -(Math.sign(fixed) || 1);
    c.line = { ...c.line, sign: -inward };
    c.t = fixed + inward * (30 + Math.random() * 6);
    c.speed = c.cruise;
    c.slammed = false;
    this.placeCross(c);
    c.sync();
  }

  stopAllAlarms() { for (const c of this.cars) c.stopAlarm(); }
}
