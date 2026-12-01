// Joggers, dog walkers and people checking their mail. When bonked they do a
// cartoony tumble, sit up dazed with stars circling, then get up and shake a
// fist at the van. Slapstick only.
import * as THREE from 'three';
import { makeModel } from '../assets/assets.js';

const UP = new THREE.Vector3(0, 1, 0);

export class Pedestrian {
  constructor(scene, kind, house) {
    this.kind = kind;            // walker | jogger | dog | mail
    this.house = house;
    this.edge = house.edge;
    this.group = makeModel('pedestrian', { kind });
    this.parts = this.group.userData.parts || {};
    scene.add(this.group);
    this.pos = new THREE.Vector3();
    this.phase = Math.random() * 10;
    this.state = 'normal';
    this.t = 0;
    this.yaw = 0;
    this.fallQ = new THREE.Quaternion();
    this.vel = new THREE.Vector3();
    this.hitDir = new THREE.Vector3(1, 0, 0);
    this.lastHit = -10;
    this.time = 0;
    const walk = house.lot?.walkZ || [8.6, 9.7];
    if (kind === 'mail') {
      this.along = house.along - 2.4;
      this.z = walk[1];
      this.speed = 0;
    } else {
      this.along = house.along + (Math.random() - 0.5) * 20;
      this.z = kind === 'jogger' ? walk[0] : walk[0] + (walk[1] - walk[0]) * (0.4 + Math.random() * 0.6);
      this.speed = kind === 'jogger' ? 3.4 + Math.random() : 1.1 + Math.random() * 0.4;
      this.dirSign = Math.random() < 0.5 ? 1 : -1;
      this.min = house.along - 30; this.max = house.along + 30;
    }
    if (kind === 'dog') {
      this.dog = makeModel('dog');
      scene.add(this.dog);
      const lm = new THREE.LineBasicMaterial({ color: '#c0392b' });
      this.leashGeo = new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(), new THREE.Vector3()]);
      this.leash = new THREE.Line(this.leashGeo, lm);
      scene.add(this.leash);
      this.dogPos = new THREE.Vector3();
    }
    this.stars = makeModel('stars');
    this.stars.visible = false;
    scene.add(this.stars);
    this.place();
  }

  setVisible(v) {
    this.group.visible = v;
    if (this.dog) { this.dog.visible = v; this.leash.visible = v; }
    if (!v) this.stars.visible = false;
  }

  get height() { return this.state === 'tumble' || this.state === 'dazed' ? 0.9 : 1.85; }
  canBeHit() { return this.time - this.lastHit > 0.8; }

  worldAt(along, z, out) {
    const e = this.edge;
    return out.set(e.origin.x + e.dir.x * along + e.right.x * z, 0, e.origin.z + e.dir.z * along + e.right.z * z);
  }

  place() {
    this.worldAt(this.along, this.z, this.pos);
    if (this.kind === 'mail') this.yaw = Math.atan2(this.edge.right.x, this.edge.right.z);
    else this.yaw = Math.atan2(this.edge.dir.x * this.dirSign, this.edge.dir.z * this.dirSign);
  }

  hit(pkgVel, van) {
    this.lastHit = this.time;
    this.state = 'tumble';
    this.t = 0;
    this.hitDir.set(pkgVel.x, 0, pkgVel.z);
    if (this.hitDir.lengthSq() < 0.01) this.hitDir.set(1, 0, 0);
    this.hitDir.normalize();
    this.yaw = Math.atan2(-this.hitDir.x, -this.hitDir.z); // face the package, fall backwards
    this.vel.copy(this.hitDir).multiplyScalar(4 + Math.min(4, pkgVel.length() * 0.15));
    this.vel.y = 4.2;
    this.fallAngle = 0;
    this.van = van;
  }

  startle() {
    if (this.state !== 'normal') return;
    this.state = 'startled'; this.t = 0;
  }

  update(dt, time, van) {
    this.time = time;
    const P = this.parts;
    this.t += dt;
    const g = this.group;
    switch (this.state) {
      case 'normal': {
        if (this.kind !== 'mail') {
          this.along += this.speed * this.dirSign * dt;
          if (this.along > this.max) this.dirSign = -1;
          if (this.along < this.min) this.dirSign = 1;
          this.place();
          this.phase += dt * this.speed * 3.2;
          const sw = Math.sin(this.phase) * (this.kind === 'jogger' ? 0.9 : 0.5);
          if (P.legL) { P.legL.rotation.x = sw; P.legR.rotation.x = -sw; }
          if (P.armL) { P.armL.rotation.x = -sw * 0.8; P.armR.rotation.x = sw * 0.8; P.armL.rotation.z = 0; P.armR.rotation.z = 0; }
          if (P.root) P.root.position.y = 0.9 + Math.abs(Math.cos(this.phase)) * (this.kind === 'jogger' ? 0.12 : 0.04);
        } else {
          this.place();
          // fiddling with the mailbox
          if (P.armR) P.armR.rotation.x = -1.2 + Math.sin(time * 2 + this.phase) * 0.25;
          if (P.armL) P.armL.rotation.x = -0.2;
          if (P.legL) { P.legL.rotation.x = 0; P.legR.rotation.x = 0; }
          if (P.root) P.root.position.y = 0.9;
        }
        if (P.upper) P.upper.rotation.x = 0;
        this.resetPose();
        break;
      }
      case 'startled': {
        this.place();
        const k = Math.sin(Math.min(1, this.t / 0.5) * Math.PI);
        if (P.root) P.root.position.y = 0.9 + k * 0.35;
        if (P.armL) { P.armL.rotation.z = k * 2.4; P.armR.rotation.z = -k * 2.4; }
        if (this.t > 0.5) this.state = 'normal';
        break;
      }
      case 'tumble': {
        // ballistic flight + topple in the hit direction
        this.vel.y -= 16 * dt;
        this.pos.addScaledVector(this.vel, dt);
        if (this.pos.y < 0) {
          this.pos.y = 0;
          if (this.vel.y < -2) { this.vel.y *= -0.3; } else this.vel.y = 0;
          this.vel.x *= 0.85; this.vel.z *= 0.85;
        }
        this.fallAngle = Math.min(Math.PI / 2, this.fallAngle + dt * 5.5);
        if (P.armL) { P.armL.rotation.x = Math.sin(this.t * 30) * 1.4; P.armR.rotation.x = Math.cos(this.t * 30) * 1.4; }
        if (P.legL) { P.legL.rotation.x = Math.sin(this.t * 25) * 0.8; P.legR.rotation.x = -Math.sin(this.t * 25) * 0.8; }
        if (this.t > 1.0) { this.state = 'dazed'; this.t = 0; this.vel.set(0, 0, 0); this.pos.y = 0; }
        break;
      }
      case 'dazed': {
        // sit up
        const k = Math.min(1, this.t / 0.45);
        this.fallAngle = (Math.PI / 2) * (1 - k);
        if (P.root) P.root.position.y = 0.9 - 0.62 * k;
        if (P.legL) { P.legL.rotation.x = -Math.PI / 2 * k; P.legR.rotation.x = -Math.PI / 2 * k + 0.15; }
        if (P.armL) { P.armL.rotation.x = -0.3; P.armR.rotation.x = -0.3; P.armL.rotation.z = 0.5; P.armR.rotation.z = -0.5; }
        if (P.head) { P.head.rotation.z = Math.sin(this.t * 4) * 0.3; P.head.rotation.x = Math.cos(this.t * 3) * 0.15; }
        this.stars.visible = true;
        if (this.t > 2.6) {
          this.state = 'angry'; this.t = 0; this.stars.visible = false;
          if (this.onAngry) this.onAngry(this);
        }
        break;
      }
      case 'angry': {
        const k = Math.min(1, this.t / 0.35);
        this.fallAngle = 0;
        if (P.root) P.root.position.y = 0.28 + 0.62 * k;
        if (P.legL) { P.legL.rotation.x = -Math.PI / 2 * (1 - k); P.legR.rotation.x = -Math.PI / 2 * (1 - k); }
        if (P.head) { P.head.rotation.z = 0; P.head.rotation.x = 0; }
        // face the van and shake a fist
        const vx = van.pos.x - this.pos.x, vz = van.pos.z - this.pos.z;
        const targetYaw = Math.atan2(vx, vz);
        this.yaw += angleDiff(this.yaw, targetYaw) * Math.min(1, dt * 8);
        if (P.armR) { P.armR.rotation.x = -2.75 + Math.sin(this.t * 22) * 0.35; P.armR.rotation.z = -0.2; }
        if (P.armL) { P.armL.rotation.x = -0.1; P.armL.rotation.z = 0.35; }
        if (P.root) P.root.position.y += Math.abs(Math.sin(this.t * 11)) * 0.06;
        if (this.t > 2.8) {
          this.state = 'normal'; this.t = 0;
          // return to the sidewalk spot nearest where they landed
          const e = this.edge;
          const dx = this.pos.x - e.origin.x, dz = this.pos.z - e.origin.z;
          this.along = dx * e.dir.x + dz * e.dir.z;
          if (this.kind !== 'mail') { this.min = Math.min(this.min, this.along); this.max = Math.max(this.max, this.along); }
          const z = dx * e.right.x + dz * e.right.z;
          this.z = this.kind === 'mail' ? this.z : Math.min(11, Math.max(8.4, z));
          this.place();
        }
        break;
      }
    }

    // compose orientation: topple quaternion * facing
    const yawQ = tmpQ1.setFromAxisAngle(UP, this.yaw);
    if (this.fallAngle > 0) {
      const axis = tmpV1.crossVectors(UP, this.hitDir).normalize();
      this.fallQ.setFromAxisAngle(axis, this.fallAngle);
      g.quaternion.copy(this.fallQ).multiply(yawQ);
    } else g.quaternion.copy(yawQ);
    g.position.copy(this.pos);
    if (this.fallAngle > 0.5) g.position.y += 0.15;

    if (this.stars.visible) {
      this.stars.position.set(this.pos.x, this.pos.y + 1.75, this.pos.z);
      this.stars.children.forEach((s, i) => {
        const a = time * 5 + (i * Math.PI * 2) / 3;
        s.position.set(Math.cos(a) * 0.42, Math.sin(time * 7 + i) * 0.06, Math.sin(a) * 0.42);
        s.rotation.y = -a; s.rotation.z = time * 6;
      });
    }

    if (this.dog) this.updateDog(dt, time);
  }

  resetPose() {
    const P = this.parts;
    this.fallAngle = 0;
    if (P.head) { P.head.rotation.z = 0; P.head.rotation.x = 0; }
  }

  updateDog(dt, time) {
    const lead = tmpV1.set(Math.sin(this.yaw), 0, Math.cos(this.yaw));
    let target;
    if (this.state === 'normal') target = tmpV2.copy(this.pos).addScaledVector(lead, 1.6).add(new THREE.Vector3(lead.z * 0.6, 0, -lead.x * 0.6));
    else target = tmpV2.copy(this.pos).add(new THREE.Vector3(Math.cos(time * 4) * 1.6, 0, Math.sin(time * 4) * 1.6)); // runs circles around the owner
    this.dogPos.lerp(target, Math.min(1, dt * (this.state === 'normal' ? 6 : 3)));
    if (this.dogPos.lengthSq() === 0) this.dogPos.copy(target);
    const dx = target.x - this.dogPos.x, dz = target.z - this.dogPos.z;
    if (dx * dx + dz * dz > 0.0004) this.dog.rotation.y = Math.atan2(dx, dz);
    this.dog.position.copy(this.dogPos);
    this.dog.position.y = Math.abs(Math.sin(time * 12)) * 0.05;
    const dp = this.dog.userData.parts;
    if (dp?.tail) dp.tail.rotation.y = Math.sin(time * 20) * 0.6;
    const hand = new THREE.Vector3(0, 0.9, 0).applyQuaternion(this.group.quaternion).add(this.group.position);
    const pts = this.leashGeo.attributes.position;
    pts.setXYZ(0, hand.x, hand.y, hand.z);
    pts.setXYZ(1, this.dogPos.x, 0.55, this.dogPos.z);
    pts.needsUpdate = true;
  }
}

const tmpQ1 = new THREE.Quaternion();
const tmpV1 = new THREE.Vector3();
const tmpV2 = new THREE.Vector3();
function angleDiff(a, b) { let d = b - a; while (d > Math.PI) d -= Math.PI * 2; while (d < -Math.PI) d += Math.PI * 2; return d; }

export class Pedestrians {
  constructor(scene, hood) {
    this.scene = scene;
    this.list = [];
    const kinds = ['walker', 'jogger', 'dog', 'mail', 'mail', 'jogger', 'dog'];
    const cityKinds = ['walker', 'walker', 'walker', 'jogger', 'dog'];
    hood.houses.forEach((h) => {
      // busier sidewalks downtown: lot.pedChance is the expected count per lot
      let n = h.lot?.pedChance ?? 0.55;
      while (n > 0) {
        if (Math.random() < Math.min(1, n)) {
          const list = h.district === 'city' ? cityKinds : kinds;
          this.list.push(new Pedestrian(scene, list[Math.floor(Math.random() * list.length)], h));
        }
        n -= 1;
      }
    });
  }
  update(dt, time, van) {
    for (const p of this.list) {
      const dx = p.pos.x - van.pos.x, dz = p.pos.z - van.pos.z;
      // far-away pedestrians only animate cheaply, and very far ones aren't drawn
      const d2 = dx * dx + dz * dz;
      const show = d2 < 260 * 260;
      if (p.group.visible !== show) p.setVisible(show);
      if (d2 > 120 * 120 && p.state === 'normal') { p.time = time; continue; }
      p.update(dt, time, van);
    }
  }
}
