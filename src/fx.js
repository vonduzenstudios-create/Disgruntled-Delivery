// Juice: pooled particles (glass shards, dirt, cardboard bits...) and floating
// world-space text popups.
import * as THREE from 'three';

const KINDS = {
  glass:     { geo: () => new THREE.TetrahedronGeometry(0.12), colors: ['#d6f3ff', '#a9e2ff', '#ffffff'], opacity: 0.85, gravity: 15, bounce: 0.3 },
  dirt:      { geo: () => new THREE.BoxGeometry(0.12, 0.12, 0.12), colors: ['#5a3a22', '#6e4a2c', '#3f2817'], gravity: 15, bounce: 0.1 },
  leaf:      { geo: () => new THREE.BoxGeometry(0.16, 0.04, 0.12), colors: ['#3fae55', '#2f9e44', '#ff5ea8', '#ffd23f'], gravity: 6, bounce: 0.1, drag: 1.5 },
  cardboard: { geo: () => new THREE.BoxGeometry(0.16, 0.03, 0.12), colors: ['#c8955a', '#d2a26a', '#ffd21f'], gravity: 12, bounce: 0.2 },
  dust:      { geo: () => new THREE.IcosahedronGeometry(0.22, 0), colors: ['#e8dcc4', '#d8ccb4'], opacity: 0.55, gravity: -0.6, bounce: 0, drag: 2.2, grow: 2.4 },
  trash:     { geo: () => new THREE.BoxGeometry(0.2, 0.08, 0.16), colors: ['#ffffff', '#e74c3c', '#f1c40f', '#7f8c8d', '#3498db'], gravity: 14, bounce: 0.2 },
  paint:     { geo: () => new THREE.BoxGeometry(0.1, 0.05, 0.1), colors: ['#cfd6da', '#999'], gravity: 15, bounce: 0.25 },
  confetti:  { geo: () => new THREE.PlaneGeometry(0.14, 0.09), colors: ['#0aa5a5', '#ffd21f', '#ffffff', '#ff5ea8'], gravity: 4, bounce: 0, drag: 1.8 },
};
const MAX = 260;

export class Particles {
  constructor(scene) {
    this.sets = {};
    const dummy = new THREE.Object3D();
    for (const [name, k] of Object.entries(KINDS)) {
      const material = new THREE.MeshStandardMaterial({ roughness: 0.6, transparent: !!k.opacity, opacity: k.opacity ?? 1, side: THREE.DoubleSide });
      const mesh = new THREE.InstancedMesh(k.geo(), material, MAX);
      mesh.frustumCulled = false;
      mesh.castShadow = name !== 'dust';
      const c = new THREE.Color();
      for (let i = 0; i < MAX; i++) {
        dummy.scale.setScalar(0); dummy.updateMatrix(); mesh.setMatrixAt(i, dummy.matrix);
        mesh.setColorAt(i, c.set(k.colors[i % k.colors.length]));
      }
      mesh.instanceColor.needsUpdate = true;
      scene.add(mesh);
      this.sets[name] = { k, mesh, items: [], next: 0 };
    }
    this.dummy = dummy;
  }

  burst(kind, pos, count, { speed = 4, up = 4, dir = null, spread = 1, size = 1, life = 1.4 } = {}) {
    const set = this.sets[kind];
    for (let n = 0; n < count; n++) {
      const idx = set.next; set.next = (set.next + 1) % MAX;
      const a = Math.random() * Math.PI * 2;
      const v = new THREE.Vector3(Math.cos(a) * speed * Math.random() * spread, up * (0.4 + Math.random() * 0.8), Math.sin(a) * speed * Math.random() * spread);
      if (dir) v.addScaledVector(dir, speed * (0.5 + Math.random() * 0.6));
      const p = {
        idx, pos: pos.clone().add(new THREE.Vector3((Math.random() - 0.5) * 0.3, (Math.random() - 0.5) * 0.3, (Math.random() - 0.5) * 0.3)),
        vel: v, rot: new THREE.Euler(Math.random() * 6, Math.random() * 6, Math.random() * 6),
        spin: new THREE.Vector3((Math.random() - 0.5) * 14, (Math.random() - 0.5) * 14, (Math.random() - 0.5) * 14),
        life: life * (0.6 + Math.random() * 0.6), age: 0, size: size * (0.6 + Math.random() * 0.8), rest: false,
      };
      const existing = set.items.findIndex((it) => it.idx === idx);
      if (existing >= 0) set.items.splice(existing, 1);
      set.items.push(p);
    }
  }

  update(dt) {
    const d = this.dummy;
    for (const set of Object.values(this.sets)) {
      const { k, mesh } = set;
      if (!set.items.length && !set.dirty) continue;
      set.dirty = false;
      for (let i = set.items.length - 1; i >= 0; i--) {
        const p = set.items[i];
        p.age += dt;
        if (p.age > p.life) {
          d.scale.setScalar(0); d.position.set(0, -100, 0); d.updateMatrix(); mesh.setMatrixAt(p.idx, d.matrix);
          set.items.splice(i, 1); set.dirty = true;
          continue;
        }
        if (!p.rest) {
          p.vel.y -= k.gravity * dt;
          if (k.drag) p.vel.multiplyScalar(Math.exp(-k.drag * dt));
          p.pos.addScaledVector(p.vel, dt);
          p.rot.x += p.spin.x * dt; p.rot.y += p.spin.y * dt; p.rot.z += p.spin.z * dt;
          if (p.pos.y < 0.03 && k.gravity > 0) {
            p.pos.y = 0.03;
            if (Math.abs(p.vel.y) < 1.5) { p.rest = true; p.rot.x = 0; p.rot.z = 0; }
            p.vel.y = -p.vel.y * k.bounce; p.vel.x *= 0.5; p.vel.z *= 0.5; p.spin.multiplyScalar(0.4);
          }
        }
        const fade = Math.min(1, (p.life - p.age) / 0.4);
        const grow = k.grow ? 1 + (p.age / p.life) * k.grow : 1;
        d.position.copy(p.pos); d.rotation.copy(p.rot); d.scale.setScalar(p.size * fade * grow);
        d.updateMatrix(); mesh.setMatrixAt(p.idx, d.matrix);
      }
      mesh.instanceMatrix.needsUpdate = true;
    }
  }

  clear() {
    for (const set of Object.values(this.sets)) {
      for (const p of set.items) { this.dummy.scale.setScalar(0); this.dummy.updateMatrix(); set.mesh.setMatrixAt(p.idx, this.dummy.matrix); }
      set.items = []; set.mesh.instanceMatrix.needsUpdate = true;
    }
  }
}

export class Popups {
  constructor(container, camera) {
    this.container = container;
    this.camera = camera;
    this.items = [];
    this.v = new THREE.Vector3();
  }
  add(text, pos, cls = '', { life = 1.4, rise = 2.2 } = {}) {
    const el = document.createElement('div');
    el.className = 'popup ' + cls;
    el.textContent = text;
    this.container.appendChild(el);
    // stack popups that appear at nearly the same time so they don't overlap
    const fresh = this.items.filter((p) => p.age < 0.5 && p.pos.distanceTo(pos) < 6).length;
    this.items.push({ el, pos: pos.clone(), age: 0, life, rise, jitter: (Math.random() - 0.5) * 30, stack: fresh * 26 });
    if (this.items.length > 24) { const o = this.items.shift(); o.el.remove(); }
  }
  update(dt) {
    const w = innerWidth, h = innerHeight;
    for (let i = this.items.length - 1; i >= 0; i--) {
      const p = this.items[i];
      p.age += dt;
      if (p.age > p.life) { p.el.remove(); this.items.splice(i, 1); continue; }
      this.v.copy(p.pos); this.v.y += p.rise * (p.age / p.life);
      this.v.project(this.camera);
      if (this.v.z > 1) { p.el.style.opacity = 0; continue; }
      const x = (this.v.x * 0.5 + 0.5) * w + p.jitter, y = (-this.v.y * 0.5 + 0.5) * h - p.stack;
      const k = p.age / p.life;
      const scale = k < 0.12 ? 0.6 + (k / 0.12) * 0.6 : 1.2 - Math.min(0.2, (k - 0.12) * 0.5);
      p.el.style.transform = `translate(-50%, -50%) translate(${x}px, ${y}px) scale(${scale})`;
      p.el.style.opacity = k > 0.7 ? (1 - k) / 0.3 : 1;
    }
  }
  clear() { for (const p of this.items) p.el.remove(); this.items = []; }
}
