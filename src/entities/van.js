// The self-driving Amazone van. It follows the route, speeds up on straights,
// swerves around slow traffic, and carries the visible package pile (which
// doubles as the ammo meter).
import * as THREE from 'three';
import { CONFIG } from '../config.js';
import { makeModel } from '../assets/assets.js';
import { boxTexture } from '../assets/textures.js';

const V = CONFIG.van;

export class Van {
  constructor(scene, route) {
    this.route = route;
    this.group = makeModel('van');
    scene.add(this.group);
    this.parts = this.group.userData.parts;
    this.body = this.parts.body || this.group;
    this.pos = new THREE.Vector3();
    this.fwd = new THREE.Vector3(0, 0, 1);
    this.right = new THREE.Vector3(-1, 0, 0);
    this.vel = new THREE.Vector3();
    this.sample = {};
    this.buildPile();
    this.reset();
  }

  reset() {
    this.s = 8;
    this.speed = 6;
    this.lane = CONFIG.world.laneOffset;
    this.laneTarget = this.lane;
    this.laneVel = 0;
    this.brakeTarget = null;
    this.stopping = false;
    this.bounce = 0; this.bounceV = 0;
    this.pitch = 0; this.roll = 0;
    this.prevSpeed = this.speed;
    this.overtaking = null;
    this.lastS = this.s;
    this.place(0);
    this.setRemaining(1, 1);
  }

  buildPile() {
    this.pile = [];
    const slots = this.parts.slots || [];
    const mats = [0, 1, 2].map((v) => new THREE.MeshStandardMaterial({ map: boxTexture(v), roughness: 0.9 }));
    for (const sl of slots) {
      const m = new THREE.Mesh(new THREE.BoxGeometry(sl.s * (0.9 + Math.random() * 0.4), sl.s * (0.7 + Math.random() * 0.4), sl.s), mats[Math.floor(Math.random() * 3)]);
      m.position.set(sl.x, sl.y, sl.z);
      m.rotation.set((Math.random() - 0.5) * 0.25, (Math.random() - 0.5) * 0.6, (Math.random() - 0.5) * 0.25);
      m.castShadow = true;
      this.body.add(m);
      this.pile.push(m);
    }
  }

  setRemaining(remaining, total) {
    const n = Math.ceil((remaining / total) * this.pile.length);
    this.pile.forEach((m, i) => { m.visible = i < n; });
  }

  // world-space point where packages leave the van (the open side door)
  doorPoint(out = new THREE.Vector3()) {
    out.set(-1.25, 1.55, 0.55);
    return this.group.localToWorld(out);
  }

  kick(v) { this.bounceV += v; }

  place(dt) {
    const p = this.route.sample(this.s, this.sample);
    const x = p.x + p.rx * this.lane, z = p.z + p.rz * this.lane;
    const prev = this.pos.clone();
    this.pos.set(x, 0, z);
    // heading includes the sideways drift of lane changes
    const hx = p.tx * Math.max(1, this.speed) + p.rx * this.laneVel;
    const hz = p.tz * Math.max(1, this.speed) + p.rz * this.laneVel;
    const len = Math.hypot(hx, hz);
    this.fwd.set(hx / len, 0, hz / len);
    this.right.set(-this.fwd.z, 0, this.fwd.x);
    if (dt > 0) this.vel.copy(this.pos).sub(prev).divideScalar(dt);
    this.curve = p.curve;
  }

  update(dt) {
    // speed planning: aggressive on straights, only slows a little for corners
    const dc = this.route.distToCorner(this.s);
    let target = V.straightSpeed;
    if (dc === 0) target = V.cornerSpeed;
    else if (dc < 28) target = V.cornerSpeed + (V.straightSpeed - V.cornerSpeed) * (dc / 28);
    if (this.overtaking) target += 3;
    if (this.brakeTarget !== null) target = Math.min(target, this.brakeTarget);
    if (this.stopping) target = 0;
    const rate = target < this.speed ? (this.stopping || this.brakeTarget !== null ? V.brake * 1.4 : V.brake * 0.5) : V.accel;
    const ds = target - this.speed;
    this.speed += Math.sign(ds) * Math.min(Math.abs(ds), rate * dt);

    // lane changes (critically damped spring)
    const k = V.laneChangeRate;
    const acc = (this.laneTarget - this.lane) * k * k * 4 - this.laneVel * k * 2.6;
    this.laneVel += acc * dt;
    this.lane += this.laneVel * dt;

    this.lastS = this.s;
    this.s += this.speed * dt;
    this.place(dt);

    // suspension: bounce spring + pitch from accel + roll from cornering
    const accel = (this.speed - this.prevSpeed) / Math.max(dt, 1e-4);
    this.prevSpeed = this.speed;
    this.bounceV += (-this.bounce * 120 - this.bounceV * 9) * dt;
    this.bounce += this.bounceV * dt;
    const targetPitch = THREE.MathUtils.clamp(-accel * 0.012, -0.08, 0.08);
    const lateral = this.speed * this.speed * (this.curve || 0) + this.laneVel * 2.2;
    const targetRoll = THREE.MathUtils.clamp(lateral * 0.012, -0.1, 0.1);
    this.pitch += (targetPitch - this.pitch) * Math.min(1, dt * 6);
    this.roll += (targetRoll - this.roll) * Math.min(1, dt * 5);

    this.group.position.set(this.pos.x, 0, this.pos.z);
    this.group.rotation.y = Math.atan2(this.fwd.x, this.fwd.z);
    this.body.position.y = this.bounce;
    this.body.rotation.x = this.pitch;
    this.body.rotation.z = this.roll;
    const spin = (this.speed * dt) / 0.44;
    for (const w of this.parts.wheels || []) w.rotation.x += spin;
    return accel;
  }

  // did the van cross route distance `s` this frame?
  crossed(s) {
    const a = this.route.wrap(this.lastS), b = this.route.wrap(this.s);
    const t = this.route.wrap(s);
    return a <= b ? t > a && t <= b : t > a || t <= b;
  }
}
