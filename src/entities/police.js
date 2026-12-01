// The authorities. As complaint stars rise they escalate: a cruiser tails the
// van, then more cruisers that ram it, spike strips laid across a lane, lane
// roadblocks, SWAT vans and a helicopter with a searchlight. Fill the
// pull-over meter and the shift ends early (BUSTED).
//
// Everything here drives on the Route API only (sample, wrap, delta), with
// lanes as lateral offsets, so it works on any route spline.
import * as THREE from 'three';
import { CONFIG } from '../config.js';
import { makeModel } from '../assets/assets.js';
import { Car } from './traffic.js';
import { playerLanes } from './van.js';
import { play, startSiren } from '../assets/audio.js';

const P = CONFIG.police;
const tmp = new THREE.Vector3();
const tmp2 = new THREE.Vector3();
const DOWN = new THREE.Vector3(0, -1, 0);
const clamp = THREE.MathUtils.clamp;

class Cop extends Car {
  constructor(scene, { swat = false, stationary = false } = {}) {
    super(scene, 'cop', swat ? 'swatVan' : 'copCar');
    this.swat = swat;
    this.stationary = stationary;
    this.hp = swat ? 2 : 1;
    this.wrecked = false;
    this.mode = 'tail';
    this.tailT = 0;
    this.ramT = 0;
    this.ramCd = 2 + Math.random() * 2;
    this.lane = 0; this.laneTarget = 0; this.laneVel = 0;
    this.s = 0; this.lastS = 0;
    this.phase = Math.random() * 6;
    this.sirens = this.parts.sirens || this.parts.lightbar?.userData.sirens || null;
    // a swapped-in model keeps the placeholder light bar: sit it on the roof
    const bar = this.parts.lightbar;
    if (this.group.userData.override && bar && this.parts.body) {
      const top = new THREE.Box3().setFromObject(this.parts.body).max.y;
      if (isFinite(top)) bar.position.y = top + 0.02;
    }
  }
}

export class Police {
  // world: { route, traffic, packages, particles }
  constructor(scene, world, complaints, events) {
    this.scene = scene;
    this.route = world.route;
    this.traffic = world.traffic;
    this.packages = world.packages;
    this.particles = world.particles;
    this.complaints = complaints;
    this.events = events;
    this.cops = [];
    this.spikes = [];
    this.blocks = [];
    this.heli = null;
    this.siren = null;
    this.sample = {};
    this.lanes = playerLanes();
    this.reset();
  }

  reset() {
    for (const c of [...this.cops]) this.removeCop(c);
    for (const sp of this.spikes) this.scene.remove(sp.group);
    for (const b of this.blocks) this.removeBlock(b);
    this.spikes = []; this.blocks = [];
    if (this.heli) { this.scene.remove(this.heli.group); this.heli = null; }
    this.bust = 0;
    this.busted = false;
    this.spawnT = 1.5;
    this.spikeT = 8;
    this.blockT = 12;
    this.flatT = 0;
    this.doorsOpen = false;
  }

  dispose() { this.siren?.stop(); this.siren = null; }

  get level() { return P.levels[Math.min(P.levels.length - 1, this.complaints.stars)]; }
  get chasers() { return this.cops.filter((c) => !c.wrecked && !c.stationary); }

  laneSpacing() {
    const l = this.lanes;
    let m = Infinity;
    for (let i = 1; i < l.length; i++) m = Math.min(m, l[i] - l[i - 1]);
    return isFinite(m) ? m : 3.6;
  }

  // ── cop lifecycle ─────────────────────────────────────────────────────────
  spawnCop(van) {
    const lvl = this.level;
    const swat = Math.random() < (lvl.swat || 0);
    const c = new Cop(this.scene, { swat });
    c.s = van.s - 55 - Math.random() * 20;
    c.lastS = c.s;
    c.lane = c.laneTarget = this.lanes[Math.floor(Math.random() * this.lanes.length)];
    c.speed = van.speed + 4;
    this.place(c);
    this.cops.push(c);
    this.traffic.cars.push(c);
    this.events.onCopSpawn?.(c, this.chasers.length === 1);
    return c;
  }

  removeCop(c) {
    this.scene.remove(c.group);
    const i = this.cops.indexOf(c); if (i >= 0) this.cops.splice(i, 1);
    const j = this.traffic.cars.indexOf(c); if (j >= 0) this.traffic.cars.splice(j, 1);
  }

  place(c) {
    const p = this.route.sample(c.s, this.sample);
    c.pos.set(p.x + p.rx * c.lane, 0, p.z + p.rz * c.lane);
    c.yaw = Math.atan2(p.tx, p.tz) + clamp(c.laneVel * 0.05, -0.25, 0.25) * -1;
    c.sync();
  }

  // ── damage ────────────────────────────────────────────────────────────────
  // A thrown package hit a cop car (dropped boxes are handled in checkPackages).
  hitByPackage(c, p, info) {
    if (p.dropped || c.wrecked || info.speed < 4) return false;
    return this.damage(c, p.def.damage * 0.5, 'throw');
  }

  // Apply damage to a cop car. Returns true if it wrecked.
  damage(c, amount, cause) {
    if (c.wrecked) return false;
    c.hp -= amount;
    c.wobble = 1;
    if (c.hp > 0) {
      c.speed *= 0.55;
      c.mode = 'tail'; c.ramCd = Math.max(c.ramCd, 3);
      play('crunch', { pos: c.pos, vol: 0.9 });
      c.honk(1.5);
      this.events.onCopHit?.(c, cause);
      return false;
    }
    this.wreck(c, cause);
    return true;
  }

  wreck(c, cause, push = null) {
    if (c.wrecked) return;
    c.wrecked = true;
    const f = c.fwd.clone();
    const r = tmp2.set(-f.z, 0, f.x);
    const mid = (this.lanes[0] + this.lanes[this.lanes.length - 1]) / 2;
    const side = c.lane >= mid ? 1 : -1; // spin off toward the nearer curb
    c.wreckVel = f.multiplyScalar(Math.max(4, c.speed * 0.7)).addScaledVector(r, side * (5 + Math.random() * 3));
    if (push) c.wreckVel.add(push);
    c.wreckSpin = (Math.random() < 0.5 ? -1 : 1) * (3 + Math.random() * 3);
    c.wreckT = 0;
    c.speed = 0;
    play('crunch', { pos: c.pos, vol: 1 });
    play('thudHeavy', { pos: c.pos, vol: 1 });
    play('screech', { pos: c.pos, vol: 0.8, arg: 0.9 });
    this.particles.burst('glass', tmp.copy(c.pos).setY(1.3), 14, { speed: 4, up: 3 });
    this.particles.burst('dust', tmp.copy(c.pos).setY(0.6), 10, { speed: 3, up: 1.5, life: 1.2 });
    if (c.sirens) { c.sirens.red.emissive.set('#000000'); c.sirens.blue.emissive.set('#000000'); }
    this.events.onCopWreck?.(c, cause);
  }

  updateWreck(c, dt) {
    c.wreckT += dt;
    c.pos.addScaledVector(c.wreckVel, dt);
    c.wreckVel.multiplyScalar(Math.exp(-1.4 * dt));
    c.yaw += c.wreckSpin * dt;
    c.wreckSpin *= Math.exp(-1.6 * dt);
    c.sync();
    c.group.rotation.z = Math.sin(c.wreckT * 9) * 0.12 * Math.exp(-c.wreckT * 2);
    if (c.wreckT < 3 && Math.random() < dt * 8) this.particles.burst('dust', tmp.copy(c.pos).setY(1.2), 1, { speed: 0.6, up: 1.6, life: 1.4 });
  }

  // ── hazards ───────────────────────────────────────────────────────────────
  laneAt(s, lane) {
    const p = this.route.sample(s, this.sample);
    return { x: p.x + p.rx * lane, z: p.z + p.rz * lane, yaw: Math.atan2(p.tx, p.tz), p };
  }

  placeSpikes(van) {
    const lane = van.lanes[van.laneIndex];
    const s = van.s + 75;
    const w = Math.min(3.4, this.laneSpacing() - 0.2);
    const group = makeModel('spikeStrip', { width: w });
    const at = this.laneAt(s, lane);
    group.position.set(at.x, 0.01, at.z);
    group.rotation.y = at.yaw;
    this.scene.add(group);
    this.spikes.push({ s, lane, group, hitVan: false });
    this.events.onWarn?.('SPIKE STRIP AHEAD!', tmp.set(at.x, 3, at.z));
  }

  placeRoadblock(van) {
    const lane = van.lanes[van.laneIndex];
    const s = van.s + 90;
    const at = this.laneAt(s, lane);
    const block = { s, lane, cars: [], props: [], hit: false };
    for (const k of [-1, 1]) {
      const c = new Cop(this.scene, { stationary: true });
      c.s = s + k * 1.2; c.lane = lane + k * 0.9;
      const p = this.laneAt(c.s, c.lane);
      c.pos.set(p.x, 0, p.z);
      c.yaw = p.yaw + Math.PI / 2 + k * 0.35;
      c.sync();
      this.cops.push(c);
      this.traffic.cars.push(c);
      block.cars.push(c);
    }
    const bar = makeModel('barrier', { width: 2.6 });
    const bp = this.laneAt(s - 4, lane);
    bar.position.set(bp.x, 0, bp.z); bar.rotation.y = bp.yaw;
    this.scene.add(bar);
    block.props.push(bar);
    for (const k of [-1, 1]) {
      const cone = makeModel('cone');
      const cp = this.laneAt(s - 7, lane + k * 1.3);
      cone.position.set(cp.x, 0, cp.z);
      this.scene.add(cone);
      block.props.push(cone);
    }
    this.blocks.push(block);
    this.events.onWarn?.('ROADBLOCK AHEAD!', tmp.set(at.x, 3.5, at.z));
  }

  removeBlock(b) {
    for (const c of b.cars) this.removeCop(c);
    for (const pr of b.props) this.scene.remove(pr);
  }

  // ── main update ───────────────────────────────────────────────────────────
  update(dt, time, van, playing) {
    const lvl = this.level;
    const route = this.route;

    // escalation: spawn cruisers and lay hazards
    if (playing && !this.busted) {
      if (this.chasers.length < (lvl.maxCops || 0)) {
        this.spawnT -= dt;
        if (this.spawnT <= 0) { this.spawnCop(van); this.spawnT = lvl.spawnEvery * (0.7 + Math.random() * 0.6); }
      }
      if (lvl.spikeEvery) {
        this.spikeT -= dt;
        if (this.spikeT <= 0) { this.placeSpikes(van); this.spikeT = lvl.spikeEvery * (0.75 + Math.random() * 0.5); }
      }
      if (lvl.blockEvery) {
        this.blockT -= dt;
        if (this.blockT <= 0 && this.spikeT > 4) { this.placeRoadblock(van); this.blockT = lvl.blockEvery * (0.75 + Math.random() * 0.5); }
      }
    }

    // chasing cruisers: sort by distance behind the van to give each a slot
    const chasers = this.chasers.sort((a, b) => route.delta(van.s, b.s) - route.delta(van.s, a.s));
    const vanLane = van.lanes[van.laneIndex];
    let boxed = false, tailing = false;
    chasers.forEach((c, slot) => {
      const d = route.delta(van.s, c.s); // negative = behind the van
      // lane choice: the lead cop sits in the van's lane, the next one alongside
      let lane = vanLane;
      if (slot % 2 === 1 && this.lanes.length > 1) {
        const i = van.laneIndex;
        lane = this.lanes[i > 0 ? i - 1 : i + 1];
      }
      if (c.mode === 'ram') lane = vanLane;
      // avoid whatever is sitting in that lane ahead (slow traffic, roadblocks)
      const blockedAhead = (ln) => {
        for (const o of this.traffic.cars) {
          if (o === c || o.kind === 'parked' || (o.kind === 'cop' && !o.stationary)) continue;
          if (o.wrecked) continue;
          if (o.s === undefined) {
            // no route position (e.g. cross traffic): project onto this cop's frame
            const dx = o.pos.x - c.pos.x, dz = o.pos.z - c.pos.z;
            const f = c.fwd; const a = dx * f.x + dz * f.z;
            if (a < 1 || a > 22) continue;
            const p = this.laneAt(c.s + a, ln);
            if (Math.hypot(o.pos.x - p.x, o.pos.z - p.z) < 2.2) return o;
          } else {
            const a = route.delta(c.s, o.s);
            if (a > 1 && a < (o.stationary ? 24 : 16) && Math.abs((o.lane ?? 0) - ln) < 2) return o;
          }
        }
        return null;
      };
      let blocker = blockedAhead(lane);
      if (blocker) {
        const alt = this.lanes.find((l) => l !== lane && !blockedAhead(l));
        if (alt !== undefined) { lane = alt; blocker = null; }
      }
      c.laneTarget = lane;

      // speed: close to the tail gap (or ram distance), faster when far behind
      const gap = P.tailGap + slot * 7;
      const want = c.mode === 'ram' ? -4.2 : -gap;
      let target = van.speed + clamp((want - d) * 0.9, -7, P.chaseSpeed + (lvl.speedBonus || 0));
      if (blocker) target = Math.min(target, (blocker.speed || 0) * 0.9);
      if (this.busted) target = Math.min(target, van.speed);
      const rate = target > c.speed ? 9 : 14;
      c.speed += clamp(target - c.speed, -rate * dt, rate * dt);
      c.speed = Math.max(0, c.speed);

      const k = 2.4;
      c.laneVel += ((c.laneTarget - c.lane) * k * k * 4 - c.laneVel * k * 2.6) * dt;
      c.lane += c.laneVel * dt;
      c.lastS = c.s;
      c.s += c.speed * dt;
      this.place(c);

      // tailing / ramming
      if (Math.abs(d - want) < 3.5 && d < 0) { c.tailT += dt; tailing = tailing || slot === 0; }
      c.ramCd -= dt;
      if (c.mode === 'tail' && lvl.ram && slot === 0 && c.tailT > 2.2 && c.ramCd <= 0 && playing) { c.mode = 'ram'; c.ramT = 0; }
      if (c.mode === 'ram') { c.ramT += dt; if (c.ramT > 4) { c.mode = 'tail'; c.ramCd = 3; } }

      // contact with the van
      const dl = Math.abs(c.lane - van.lane);
      const d2 = route.delta(van.s, c.s);
      if (d2 > -4.9 && d2 < 4.9 && dl < 2.1) {
        if (playing && (c.mode === 'ram' || d2 > 0)) this.ram(c, van);
        else { c.s = van.s - 4.9; c.speed = Math.min(c.speed, van.speed - 1); }
      }
      if (Math.abs(d2) < 12 && van.speed < 5) boxed = true;

      // lights
      this.flash(c, time);
    });

    // wrecks and stationary roadblock cars
    for (const c of [...this.cops]) {
      if (c.wrecked) {
        this.updateWreck(c, dt);
        if (c.wreckT > 4 && c.pos.distanceTo(van.pos) > 70) this.removeCop(c);
      } else if (c.stationary) this.flash(c, time);
      else if (route.delta(van.s, c.s) < -140) this.removeCop(c); // fell hopelessly behind
    }

    this.checkPackages();
    this.checkSpikes(van, playing);
    this.checkBlocks(van, playing);

    // flat tires slow the van down
    if (this.flatT > 0) {
      this.flatT -= dt;
      van.speedCap = P.flatTireSpeed;
      if (Math.random() < dt * 10) this.particles.burst('dust', van.rearPoint(tmp).setY(0.3), 1, { speed: 1, up: 0.4, life: 0.6 });
      if (this.flatT <= 0) van.speedCap = null;
    }

    // the pull-over meter
    if (playing && !this.busted) {
      if (boxed) this.addBust(P.bust.boxedIn * dt);
      const near = chasers.some((c) => Math.abs(route.delta(van.s, c.s)) < 30);
      if (!near) this.bust = Math.max(0, this.bust - P.bust.decay * dt);
    }

    // rear doors open while a cop is on the van's tail
    const open = playing && chasers.some((c) => { const d = route.delta(van.s, c.s); return d < 2 && d > -P.rearDoorRange; });
    van.setRearDoors(open);
    if (open !== this.doorsOpen) { this.doorsOpen = open; this.events.onDoors?.(open); }

    this.updateHeli(dt, time, van, lvl);
    this.updateSiren(van);
  }

  flash(c, time) {
    if (!c.sirens) return;
    const on = Math.sin(time * 14 + c.phase) > 0;
    c.sirens.red.emissive.set(on ? '#ff2020' : '#000000');
    c.sirens.blue.emissive.set(on ? '#000000' : '#2060ff');
  }

  addBust(v) {
    if (this.busted) return;
    this.bust = Math.min(100, this.bust + v);
    if (this.bust >= 100) { this.busted = true; this.events.onBusted?.(); }
  }

  ram(c, van) {
    c.mode = 'tail'; c.tailT = 0; c.ramCd = 5 + Math.random() * 3;
    c.s = Math.min(c.s, van.s - 5);
    c.speed = Math.max(0, van.speed - 5);
    van.kick(-2.5);
    van.laneVel += (Math.random() < 0.5 ? -1 : 1) * 2.5;
    van.speed += 1.5;
    play('crunch', { pos: van.pos, vol: 1 });
    play('thudHeavy', { pos: van.pos, vol: 0.9 });
    this.particles.burst('paint', van.rearPoint(tmp), 8, { speed: 3, up: 2 });
    this.addBust(P.bust.ram);
    this.events.onRam?.(c);
  }

  // dropped (and resting) boxes in the road vs moving cop cars
  checkPackages() {
    for (const p of this.packages.list) {
      if (!p.dropped || p.state === 'gone' || p.pos.y > 2.2) continue;
      for (const c of this.cops) {
        if (c.wrecked) continue;
        const dx = p.pos.x - c.pos.x, dz = p.pos.z - c.pos.z;
        if (dx * dx + dz * dz > 12) continue;
        const cs = Math.cos(c.yaw), sn = Math.sin(c.yaw);
        const lx = dx * cs - dz * sn, lz = dx * sn + dz * cs;
        if (Math.abs(lx) > 1.0 + p.r || Math.abs(lz) > 2.3 + p.r) continue;
        if (!p.cooldown(c, 1)) continue;
        // send the box tumbling
        const f = c.fwd;
        p.vel.set(f.x * (c.speed + 3) + (Math.random() - 0.5) * 3, 4 + Math.random() * 2, f.z * (c.speed + 3) + (Math.random() - 0.5) * 3);
        p.ang.set((Math.random() - 0.5) * 12, (Math.random() - 0.5) * 12, (Math.random() - 0.5) * 12);
        p.state = 'flying';
        this.particles.burst('cardboard', p.pos, 5, { speed: 3, up: 3 });
        this.damage(c, p.type === 'large' ? 1 : 0.5, 'box');
      }
    }
  }

  crossed(c, s) {
    const a = this.route.wrap(c.lastS), b = this.route.wrap(c.s), t = this.route.wrap(s);
    return a <= b ? t > a && t <= b : t > a || t <= b;
  }

  checkSpikes(van, playing) {
    for (const sp of [...this.spikes]) {
      if (!sp.hitVan && van.crossed(sp.s) && Math.abs(van.lane - sp.lane) < 1.9 && playing) {
        sp.hitVan = true;
        this.flatT = P.flatTireTime;
        van.kick(-2);
        play('crunch', { pos: van.pos, vol: 1 });
        play('screech', { pos: van.pos, vol: 0.6, arg: 0.5 });
        this.particles.burst('paint', van.rearPoint(tmp).setY(0.4), 12, { speed: 3, up: 2 });
        this.addBust(P.bust.spikes);
        this.events.onSpikes?.();
      }
      for (const c of this.chasers) {
        if (this.crossed(c, sp.s) && Math.abs(c.lane - sp.lane) < 1.9) this.wreck(c, 'spikes');
      }
      if (this.route.delta(van.s, sp.s) < -70) { this.scene.remove(sp.group); this.spikes.splice(this.spikes.indexOf(sp), 1); }
    }
  }

  checkBlocks(van, playing) {
    for (const b of [...this.blocks]) {
      if (!b.hit && van.crossed(b.s - 2.5) && Math.abs(van.lane - b.lane) < 2.2 && playing) {
        b.hit = true;
        van.speed = Math.min(van.speed, 2.5);
        van.kick(-4);
        play('glass', { pos: van.pos, vol: 0.8 });
        for (const c of b.cars) {
          c.stationary = false;
          this.wreck(c, 'roadblock', van.fwd.clone().multiplyScalar(6));
        }
        this.addBust(P.bust.roadblock);
        this.events.onRoadblock?.();
      }
      // cops chasing into their own roadblock
      for (const c of this.chasers) {
        if (!b.hit && this.crossed(c, b.s - 2.5) && Math.abs(c.lane - b.lane) < 2.2) {
          this.wreck(c, 'roadblock');
          for (const bc of b.cars) { bc.stationary = false; this.wreck(bc, 'roadblock', c.fwd.clone().multiplyScalar(4)); }
          b.hit = true;
        }
      }
      if (this.route.delta(van.s, b.s) < -80) { this.removeBlock(b); this.blocks.splice(this.blocks.indexOf(b), 1); }
    }
  }

  updateHeli(dt, time, van, lvl) {
    if (!lvl.heli && !this.heli) return;
    if (!this.heli) {
      const group = makeModel('helicopter');
      group.traverse((o) => { o.castShadow = false; });
      const parts = group.userData.parts || {};
      // re-parent the searchlight onto a pivot so it can aim at the van
      const pivot = new THREE.Group();
      group.add(pivot);
      if (parts.beam) pivot.add(parts.beam);
      group.position.copy(van.pos).add(tmp.set(0, 40, 0)).addScaledVector(van.fwd, -60);
      this.scene.add(group);
      this.heli = { group, parts, pivot };
      this.events.onWarn?.('POLICE HELICOPTER!', tmp.copy(van.pos).setY(6));
    }
    const h = this.heli;
    const want = tmp.copy(van.pos).addScaledVector(van.fwd, 16).addScaledVector(van.right, -9).setY(15 + Math.sin(time * 0.7) * 1.2);
    h.group.position.lerp(want, 1 - Math.exp(-1.2 * dt));
    h.group.rotation.y = Math.atan2(van.fwd.x, van.fwd.z) + Math.PI;
    h.group.rotation.z = Math.sin(time * 0.9) * 0.05;
    if (h.parts.rotor) h.parts.rotor.rotation.y += dt * 28;
    if (h.parts.sirens) {
      const on = Math.sin(time * 10) > 0;
      h.parts.sirens.red.emissive.set(on ? '#ff2020' : '#000000');
      h.parts.sirens.blue.emissive.set(on ? '#000000' : '#2060ff');
    }
    // aim the beam: local direction from the helicopter to the van
    h.group.updateMatrixWorld();
    const dir = tmp2.copy(van.pos).setY(0.5).sub(h.group.position).normalize();
    const inv = h.group.quaternion.clone().invert();
    dir.applyQuaternion(inv);
    h.pivot.quaternion.setFromUnitVectors(DOWN, dir);
  }

  updateSiren(van) {
    let nearest = Infinity;
    for (const c of this.chasers) nearest = Math.min(nearest, c.pos.distanceTo(van.pos));
    const v = isFinite(nearest) ? 1 / (1 + Math.max(0, nearest - 10) / 25) : 0;
    if (v > 0 && !this.siren) this.siren = startSiren();
    this.siren?.set(v);
  }
}
