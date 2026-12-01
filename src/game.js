// The game: owns the scene, ties systems together, applies scoring rules and
// runs the shift from "Clock In" to the Shift Report.
import * as THREE from 'three';
import { CONFIG, PACKAGE_TYPES } from './config.js';
import { Route } from './world/route.js';
import { Neighborhood } from './world/neighborhood.js';
import { Van } from './entities/van.js';
import { PackageSystem, randomPackageType } from './entities/packages.js';
import { Pedestrians } from './entities/pedestrians.js';
import { Traffic } from './entities/traffic.js';
import { Police } from './entities/police.js';
import { Complaints } from './systems/complaints.js';
import { WantedHUD } from './ui/wanted.js';
import { Particles, Popups } from './fx.js';
import { pickTarget, AIM } from './aim.js';
import { HUD } from './ui/hud.js';
import { newStats, Combo } from './scoring.js';
import { skyTexture, brokenWindowTexture } from './assets/textures.js';
import { mat } from './assets/procedural.js';
import { play, setListener, startEngine, setEngine, stopEngine } from './assets/audio.js';

const UP = new THREE.Vector3(0, 1, 0);
const tmp = new THREE.Vector3();
const tmp2 = new THREE.Vector3();
const loc = {};

export class Game {
  constructor(canvas, { onShiftOver } = {}) {
    this.canvas = canvas;
    this.onShiftOver = onShiftOver;
    const r = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
    r.setPixelRatio(Math.min(devicePixelRatio, 2));
    r.setSize(innerWidth, innerHeight);
    r.shadowMap.enabled = true;
    r.shadowMap.type = THREE.PCFSoftShadowMap;
    r.toneMapping = THREE.ACESFilmicToneMapping;
    r.toneMappingExposure = 1.05;
    r.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer = r;
    this.camera = new THREE.PerspectiveCamera(55, innerWidth / innerHeight, 0.3, 450);
    this.hud = new HUD();
    this.wanted = new WantedHUD({ onLane: (d) => this.changeLane(d), onDrop: () => this.dropPackage() });
    this.popups = new Popups(document.getElementById('popups'), this.camera);
    this.state = 'title';
    this.timeScale = 1;
    this.slowmo = 0;
    this.shake = 0;
    this.time = 0;
    addEventListener('resize', () => this.resize());
    this.setupInput();
    this.buildWorld();
  }

  resize() {
    this.renderer.setSize(innerWidth, innerHeight);
    this.camera.aspect = innerWidth / innerHeight;
    this.camera.updateProjectionMatrix();
  }

  // ── world construction ────────────────────────────────────────────────────
  buildWorld() {
    if (this.scene) {
      this.traffic?.stopAllAlarms();
      this.police?.dispose();
      this.scene.traverse((o) => { o.geometry?.dispose?.(); });
      this.popups.clear();
    }
    const scene = new THREE.Scene();
    this.scene = scene;
    scene.background = skyTexture();
    scene.fog = new THREE.Fog('#f6c99a', 130, 400);

    const hemi = new THREE.HemisphereLight('#bfe3ff', '#6b8f3a', 0.85);
    scene.add(hemi);
    const sun = new THREE.DirectionalLight('#ffd29a', 2.6);
    sun.castShadow = true;
    sun.shadow.mapSize.set(2048, 2048);
    const sc = sun.shadow.camera;
    sc.left = -70; sc.right = 70; sc.top = 70; sc.bottom = -70; sc.near = 1; sc.far = 260;
    sun.shadow.bias = -0.0006;
    sun.shadow.normalBias = 0.03;
    scene.add(sun); scene.add(sun.target);
    this.sun = sun;
    this.sunOffset = new THREE.Vector3(-70, 55, -40);

    this.route = new Route();
    this.hood = new Neighborhood(scene, this.route);
    this.van = new Van(scene, this.route);
    this.hood.focus = this.van.pos;
    this.peds = new Pedestrians(scene, this.hood);
    const events = this.makeEvents();
    this.traffic = new Traffic(scene, this.route, this.hood, events);
    this.packages = new PackageSystem(scene, { hood: this.hood, traffic: this.traffic, peds: this.peds }, events);
    this.particles = new Particles(scene);
    this.complaints = new Complaints();
    this.police = new Police(scene, { route: this.route, traffic: this.traffic, packages: this.packages, particles: this.particles }, this.complaints, this.makePoliceEvents());
    for (const p of this.peds.list) p.onAngry = (ped) => this.popups.add(['Hey!!', 'Unbelievable!', 'I\'m calling corporate!', 'My spine!', 'RUDE!'][Math.floor(Math.random() * 5)], tmp.copy(ped.pos).setY(2.4), 'angry');

    // trajectory preview dots + landing ring
    const dotGeo = new THREE.SphereGeometry(0.13, 6, 4);
    const dotMat = new THREE.MeshBasicMaterial({ color: '#fff6c8', transparent: true, opacity: 0.75, depthWrite: false });
    this.dots = new THREE.InstancedMesh(dotGeo, dotMat, 48);
    this.dots.frustumCulled = false;
    this.dots.visible = false;
    scene.add(this.dots);
    this.ring = new THREE.Mesh(new THREE.RingGeometry(0.5, 0.75, 24), new THREE.MeshBasicMaterial({ color: '#ffd21f', transparent: true, opacity: 0.8, side: THREE.DoubleSide, depthWrite: false }));
    this.ring.rotation.x = -Math.PI / 2;
    this.ring.visible = false;
    scene.add(this.ring);

    this.resetShift();
    this.placeCamera(true);
  }

  resetShift() {
    this.stats = newStats();
    this.combo = new Combo();
    this.remaining = CONFIG.totalPackages;
    this.nextType = randomPackageType();
    this.throwCd = 0;
    this.endT = -1;
    this.van.reset();
    this.van.setRemaining(this.remaining, CONFIG.totalPackages);
    this.assignOrders(true);
    this.hud.setPackages(this.remaining, CONFIG.totalPackages, PACKAGE_TYPES[this.nextType].name);
    this.hud.setScores(0, 0);
    this.hintT = 0;
    this.dropCd = 0;
    this.complaints.reset();
    this.police.reset();
    this.wanted.setStars(0, 0);
    this.wanted.setBust(0, false);
    this.wanted.setDrop(false);
  }

  assignOrders(initial) {
    for (const h of this.hood.houses) {
      const ahead = this.route.delta(this.van.s, h.s);
      if (initial) {
        // nothing behind the van at the start, so nobody is "missed" instantly
        h.setStatus(Math.random() < (h.lot?.orderChance ?? 0.55) && (ahead > 25 || ahead < -150) ? 'order' : 'none');
      } else if (h.status !== 'order' && (ahead > 40 || ahead < -120)) {
        const chance = (h.lot?.orderChance ?? 0.55) * (h.status === 'none' ? 0.75 : h.status === 'missed' ? 0.9 : 0.55);
        if (Math.random() < chance) h.setStatus('order');
        else if (h.status !== 'none') h.setStatus('none');
      }
    }
  }

  start() {
    if (this.state === 'report' || this.state === 'ending') this.buildWorld();
    this.state = 'playing';
    this.stats.startTime = performance.now();
    this.hud.show(true);
    this.hud.setHint('Swipe left or right to throw (or Q / E). A / D or \u2190 / \u2192 change lanes.');
    startEngine();
  }

  // ── input: swipe left/right to throw; auto-aim picks the target ─────────────
  setupInput() {
    const c = this.canvas;
    this.aim = null;
    c.addEventListener('pointerdown', (e) => {
      if (this.state !== 'playing' || this.remaining <= 0) return;
      c.setPointerCapture(e.pointerId);
      this.aim = { x0: e.clientX, y0: e.clientY, x: e.clientX, y: e.clientY, samples: [{ t: performance.now(), x: e.clientX, y: e.clientY }] };
    });
    c.addEventListener('pointermove', (e) => {
      if (!this.aim) return;
      this.aim.x = e.clientX; this.aim.y = e.clientY;
      const s = this.aim.samples;
      s.push({ t: performance.now(), x: e.clientX, y: e.clientY });
      if (s.length > 30) s.shift();
    });
    const release = (e) => {
      if (!this.aim) return;
      const a = this.aim;
      this.aim = null;
      this.hidePreview();
      const now = performance.now();
      a.samples.push({ t: now, x: e.clientX, y: e.clientY });
      // use the last ~120ms of motion if it was a real flick, else the whole drag
      const recent = a.samples.filter((p) => now - p.t < 120);
      const first = recent[0] || a.samples[0];
      const last = a.samples[a.samples.length - 1];
      let sw = { x: last.x - first.x, y: last.y - first.y };
      const drag = { x: e.clientX - a.x0, y: e.clientY - a.y0 };
      if (Math.hypot(sw.x, sw.y) < 12) sw = drag;
      if (Math.hypot(drag.x, drag.y) < 14) return; // a click, not a throw
      this.throwSwipe(sw);
    };
    c.addEventListener('pointerup', release);
    c.addEventListener('pointercancel', () => { this.aim = null; this.hidePreview(); });
    // keyboard: Q / E throw left / right, A / D and the arrows change lanes,
    // S / down / Space drops a box out the back when the rear doors are open
    addEventListener('keydown', (e) => {
      if (this.state !== 'playing') return;
      const k = e.key.toLowerCase();
      if (k === 'a' || k === 'arrowleft') { this.changeLane(-1); e.preventDefault(); }
      else if (k === 'd' || k === 'arrowright') { this.changeLane(1); e.preventDefault(); }
      else if (e.repeat) return;
      else if (k === 'q') this.throwAt(-1, 0.15);
      else if (k === 'e') this.throwAt(1, 0.15);
      else if (k === 's' || k === 'arrowdown' || k === ' ') { this.dropPackage(); e.preventDefault(); }
    });
  }

  // Turns a screen swipe into a side (+1 right, -1 left, 0 either) and a
  // forward/back tilt in -1..1 (swipe up = further ahead).
  swipeIntent(sw) {
    const len = Math.hypot(sw.x, sw.y) || 1;
    const side = Math.abs(sw.x) < len * 0.26 ? 0 : Math.sign(sw.x);
    const bias = THREE.MathUtils.clamp(-sw.y / len, -1, 1);
    return { side, bias };
  }

  solveAim(side, bias) {
    return pickTarget({ van: this.van, world: { hood: this.hood, traffic: this.traffic, peds: this.peds }, type: this.nextType, side, bias });
  }

  throwSwipe(sw) {
    const { side, bias } = this.swipeIntent(sw);
    this.throwAt(side, bias);
  }

  throwAt(side, bias) {
    if (this.remaining <= 0 || this.throwCd > 0) return;
    const type = this.nextType;
    const shot = this.solveAim(side, bias);
    const p = this.packages.spawn(type, shot.origin, shot.vel);
    p.aimTarget = shot.target.kind;
    const power = THREE.MathUtils.clamp(shot.relSpeed / AIM.maxThrowSpeed, 0.2, 1);
    p.power = power;
    this.remaining--;
    this.stats.thrown++;
    this.throwCd = CONFIG.throw.cooldown;
    this.van.setRemaining(this.remaining, CONFIG.totalPackages);
    this.nextType = randomPackageType();
    this.hud.setPackages(this.remaining, CONFIG.totalPackages, PACKAGE_TYPES[this.nextType].name);
    play('whoosh', { vol: 0.5 + power * 0.5, arg: power });
    if (this.stats.thrown === 1) { this.hud.setHint('Swipe up-right to hit things ahead, down-right for things behind.'); this.hintT = 5; }
    if (this.remaining === 0) { this.endT = 0; this.hud.setHint('That\'s the last one.'); this.hintT = 4; }
    return shot;
  }

  // ── lanes and the rear doors ──────────────────────────────────────────────
  changeLane(dir) {
    if (this.state !== 'playing') return;
    if (!this.van.shiftLane(dir)) return;
    this.lanesUsed = true;
    // cutting somebody off right in front of them
    const lane = this.van.laneTarget;
    for (const c of this.traffic.cars) {
      if (c.kind === 'parked' || c.kind === 'cross' || c.wrecked || c.stationary || c.s === undefined) continue;
      const d = this.route.delta(this.van.s, c.s);
      if (d < -1 && d > -9 && Math.abs((c.lane ?? 0) - lane) < 1.6) {
        c.speed *= 0.5;
        if (c.honk(2)) { this.stats.honks++; this.popups.add('HONK!', tmp.copy(c.pos).setY(2.6), 'honk', { life: 1 }); }
        if (c.kind === 'cop') { c.mode = 'tail'; c.ramCd = Math.max(c.ramCd, 2); }
        this.chaos('cutOff', tmp.copy(c.pos).setY(3), null);
        break;
      }
    }
  }

  dropPackage() {
    if (this.state !== 'playing' || this.remaining <= 0 || this.dropCd > 0 || this.van.rearOpen < 0.6) return;
    const v = this.van;
    const pos = v.rearPoint(new THREE.Vector3());
    const vel = v.vel.clone().multiplyScalar(0.85).addScaledVector(v.fwd, -3).add(new THREE.Vector3((Math.random() - 0.5) * 1.5, 1.2, (Math.random() - 0.5) * 1.5));
    const p = this.packages.spawn('large', pos, vel, { stray: true });
    p.dropped = true;
    p.ang.set(-3 - Math.random() * 3, (Math.random() - 0.5) * 2, (Math.random() - 0.5) * 2);
    this.dropCd = CONFIG.police.dropCooldown;
    this.remaining--;
    this.stats.boxesDropped++;
    v.setRemaining(this.remaining, CONFIG.totalPackages);
    this.hud.setPackages(this.remaining, CONFIG.totalPackages, PACKAGE_TYPES[this.nextType].name);
    play('whoosh', { vol: 0.6, arg: 0.3 });
    play('thudHeavy', { pos, vol: 0.5 });
    if (this.remaining === 0) { this.endT = 0; this.hud.setHint('That\'s the last one.'); this.hintT = 4; }
  }

  makePoliceEvents() {
    const say = (text, pos, cls = 'bad', life = 1.6) => this.popups.add(text, pos, cls, { life });
    return {
      onCopSpawn: (c, first) => {
        if (first && !this.copHintShown) {
          this.copHintShown = true;
          this.hud.setHint('Cops on your tail! Rear doors are open: S / \u2193 / Space drops a box on them.');
          this.hintT = 6;
        }
      },
      onCopHit: (c) => { this.chaos('copDent', tmp.copy(c.pos).setY(3), null); },
      onCopWreck: (c, cause) => {
        this.stats.copsWrecked++;
        this.addShake(0.25);
        const label = { box: 'Cruiser: boxed out!', spikes: 'Own spike strip!', roadblock: 'Cruiser: pancaked', throw: 'Cruiser: off the road' }[cause];
        this.chaos('copWreck', tmp.copy(c.pos).setY(3.5), null, label);
      },
      onRam: () => {
        this.stats.rams++;
        this.addShake(0.7);
        this.hud.flashScreen('rgba(255,42,42,0.25)');
        say('RAMMED!', tmp.copy(this.van.pos).setY(4.5));
      },
      onSpikes: () => {
        this.stats.spikesHit++;
        this.addShake(0.8);
        this.hud.flashScreen('rgba(255,42,42,0.25)');
        say('Tires: shredded', tmp.copy(this.van.pos).setY(4.5));
      },
      onRoadblock: () => {
        this.stats.roadblocksHit++;
        this.addShake(1.2);
        this.slowmo = 0.7;
        this.hud.flashScreen('rgba(255,255,255,0.45)');
        say('THROUGH THE ROADBLOCK', tmp.copy(this.van.pos).setY(5), 'chaos', 2);
      },
      onWarn: (text, pos) => {
        say(text, pos, 'honk', 2.2);
        if (!this.lanesUsed || Math.random() < 0.4) { this.hud.setHint(`${text} Switch lanes with A / D or \u2190 / \u2192.`); this.hintT = 3.5; }
        play('buzzer', { vol: 0.4 });
      },
      onDoors: (open) => { this.wanted.setDrop(open); if (open) play('thud', { pos: this.van.pos, vol: 0.4 }); },
      onBusted: () => this.bust(),
    };
  }

  onStarUp(n) {
    const lines = ['', 'A complaint has been filed.', 'The neighbors called the cops.', 'Spike strips authorized.', 'SWAT is en route.', 'EVERYONE wants a word with you.'];
    this.hud.showBanner('\u2605'.repeat(n), Math.min(3, n - 1));
    this.hud.setHint(lines[n] || ''); this.hintT = 3.5;
    this.hud.flashScreen('rgba(42,107,255,0.22)');
    play('buzzer', { vol: 0.5 });
  }

  bust() {
    if (this.state !== 'playing') return;
    this.stats.busted = true;
    this.state = 'ending';
    this.endT = 0;
    this.van.stopping = true;
    this.slowmo = 1.2;
    this.hud.showBanner('BUSTED!', 3);
    this.hud.flashScreen('rgba(255,42,42,0.4)');
    this.hud.setHint('Pulled over. Corporate has been notified.'); this.hintT = 5;
    play('screech', { vol: 1, arg: 1.4 });
    this.addShake(0.6);
  }

  hidePreview() { this.dots.visible = false; this.ring.visible = false; }

  // While swiping: show which target auto-aim has locked onto and the arc.
  updatePreview() {
    if (!this.aim || this.state !== 'playing') { this.hidePreview(); return; }
    const sw = { x: this.aim.x - this.aim.x0, y: this.aim.y - this.aim.y0 };
    if (Math.hypot(sw.x, sw.y) < 14) { this.hidePreview(); return; }
    const { side, bias } = this.swipeIntent(sw);
    const shot = this.solveAim(side, bias);
    const def = PACKAGE_TYPES[this.nextType];
    const pos = shot.origin.clone();
    const vel = shot.vel.clone();
    const m = new THREE.Matrix4();
    const g = CONFIG.physics.gravity * def.gravityScale;
    const h = 1 / 60;
    const steps = Math.ceil(shot.T / h);
    let n = 0;
    for (let i = 0; i < steps && n < 48; i++) {
      vel.y -= g * h;
      if (def.drag) vel.multiplyScalar(Math.exp(-def.drag * h));
      pos.addScaledVector(vel, h);
      if (i % 3 === 0) { m.makeTranslation(pos.x, pos.y, pos.z); this.dots.setMatrixAt(n++, m); }
    }
    for (let i = n; i < 48; i++) { m.makeScale(0, 0, 0); this.dots.setMatrixAt(i, m); }
    this.dots.instanceMatrix.needsUpdate = true;
    this.dots.visible = true;
    const k = shot.target.kind;
    this.ring.material.color.set(k === 'orderPorch' ? '#2ee86b' : k === 'ground' || k === 'otherPorch' ? '#fff6c8' : '#ff5a3b');
    // ring sits under the target (flat on the ground/porch), pulsing a little
    this.ring.position.set(shot.goal.x, (shot.target.ground ? shot.goal.y : 0) + 0.06, shot.goal.z);
    const s = 1 + Math.sin(this.time * 12) * 0.12 + (shot.target.ground ? 0 : 0.6);
    this.ring.scale.set(s, s, s);
    this.ring.visible = true;
  }

  // ── gameplay event handlers (called by the physics/traffic systems) ───────
  makeEvents() {
    return {
      onImpact: (p, kind, impact, info) => this.onImpact(p, kind, impact, info),
      onSettle: (p) => this.evaluate(p),
      onWindow: (p, house, i) => this.onWindow(p, house, i),
      onRoof: (p, house) => this.onRoof(p, house),
      onProp: (p, b) => this.onProp(p, b),
      onCar: (p, car, info) => this.onCar(p, car, info),
      onPed: (p, ped) => this.onPed(p, ped),
      onNearMiss: (p, ped) => this.onNearMiss(p, ped),
      onHonk: (car) => { this.stats.honks++; this.popups.add('HONK!', tmp.copy(car.pos).setY(2.6), 'honk', { life: 1 }); },
      onCrossBrake: (car) => { this.addShake(0.15); this.popups.add('SCREEEECH', tmp.copy(car.pos).setY(2), 'honk', { life: 1 }); },
      onVanHardBrake: () => { this.addShake(0.35); play('screech', { vol: 0.6, arg: 0.6 }); this.stats.hardBrakes++; },
    };
  }

  addShake(v) { this.shake = Math.min(1.2, this.shake + v); }

  chaos(type, pos, house, labelOverride) {
    const def = CONFIG.chaos[type];
    this.stats.damage[type]++;
    const tier = this.combo.hit();
    const mult = this.combo.multiplier;
    const pts = Math.round(def.pts * mult);
    this.stats.chaosScore += pts;
    if (this.complaints?.add(pts) && this.state === 'playing') this.onStarUp(this.complaints.stars);
    this.stats.maxCombo = Math.max(this.stats.maxCombo, this.combo.count);
    if (house) {
      const m = this.stats.houseChaos;
      m.set(house.address, (m.get(house.address) || 0) + def.cost + (type === 'pedestrian' ? 250 : 0));
    }
    this.popups.add(`${labelOverride || def.label} +${pts}`, pos, 'chaos');
    if (tier) {
      const level = CONFIG.combo.tiers.indexOf(tier);
      this.hud.showBanner(tier.text, level);
      play('combo', { arg: level + 1 });
      if (tier.slowmo) { this.slowmo = 0.9; this.hud.flashScreen('rgba(255,210,31,0.25)'); }
    }
  }

  // Which lot (and which part of it) is this point in?
  classify(pos) {
    for (const h of this.hood.housesNear(pos.x, pos.z, 5)) {
      const L = h.lot || CONFIG.lot;
      h.toLocal(pos, loc);
      if (Math.abs(loc.x) > L.width / 2 || loc.z < L.yardZ0 - 0.5 || loc.z > L.backZ + 4) continue;
      const pr = L.porch;
      if (loc.x > pr.x0 - 0.2 && loc.x < pr.x1 + 0.2 && loc.z > pr.z0 - 0.25 && loc.z < pr.z1 + 0.5) return { house: h, zone: 'porch' };
      return { house: h, zone: 'yard' };
    }
    return { house: null, zone: null };
  }

  recordThrow(p) {
    const d = Math.hypot(p.pos.x - p.startPos.x, p.pos.z - p.startPos.z);
    if (!p.stray && d > this.stats.longestThrow) {
      this.stats.longestThrow = d;
      this.stats.longestThrowType = PACKAGE_TYPES[p.type].name;
    }
  }

  deliveryPoints(pts, pos, label, cls) {
    this.stats.deliveryScore += pts;
    this.popups.add(`${label} ${pts >= 0 ? '+' : ''}${pts}`, pos, cls, { life: 1.6 });
  }

  // final verdict for a package that has come to rest
  evaluate(p) {
    if (p.evaluated || p.stray) { p.evaluated = true; return; }
    p.evaluated = true;
    this.recordThrow(p);
    const { house, zone } = this.classify(p.pos);
    const at = tmp.copy(p.pos).setY(p.pos.y + 1.2);
    if (!house) { this.stats.lost++; this.popups.add('Lost in transit', at, 'meh'); return; }
    if (house.status === 'order' || house.status === 'missed') {
      const pts = zone === 'porch' ? CONFIG.delivery.porch : CONFIG.delivery.yard;
      if (zone === 'porch') this.stats.porch++; else this.stats.yard++;
      house.setStatus('delivered');
      house.delivered++;
      play('scannerBeep');
      this.deliveryPoints(pts, at, zone === 'porch' ? 'Porch drop!' : 'Yard drop', zone === 'porch' ? 'deliver big' : 'deliver');
      if (zone === 'porch') this.particles.burst('confetti', tmp2.copy(p.pos).setY(p.pos.y + 0.6), 18, { speed: 3, up: 5 });
    } else if (house.status === 'delivered') {
      this.stats.duplicate++;
      this.popups.add('Already delivered', at, 'meh');
    } else {
      this.stats.wrong++;
      play('buzzer', { vol: 0.6 });
      this.deliveryPoints(CONFIG.delivery.wrongHouse, at, `Wrong house (#${house.address})`, 'bad');
    }
  }

  shatterFragile(p, forcedZone = null, forcedHouse = null) {
    if (!p.def.fragile || p.shattered) return false;
    p.shattered = true;
    p.evaluated = true;
    this.recordThrow(p);
    play('glass', { pos: p.pos, vol: 0.8 });
    this.particles.burst('glass', p.pos, 20, { speed: 4, up: 4 });
    p.mesh.scale.set(1.15, 0.55, 1.1);
    p.squash = 0;
    const { house, zone } = forcedZone ? { house: forcedHouse, zone: forcedZone } : this.classify(p.pos);
    const at = tmp.copy(p.pos).setY(p.pos.y + 1.4);
    if (zone === 'porch' && house && (house.status === 'order' || house.status === 'missed')) {
      this.stats.porch++; this.stats.fragileDelivered++;
      house.setStatus('delivered'); house.delivered++;
      play('scannerBeep');
      this.deliveryPoints(CONFIG.delivery.porch * 2, at, 'FRAGILE on porch! (contents unverified)', 'deliver big');
    } else {
      if (house && zone && house.status !== 'order') this.stats.wrong++;
      else this.stats.lost++;
      this.deliveryPoints(CONFIG.delivery.wrongHouse * 2, at, 'FRAGILE mishandled', 'bad');
      this.chaos('fragile', tmp2.copy(p.pos).setY(p.pos.y + 2.2), house);
    }
    return true;
  }

  onImpact(p, kind, impact, info) {
    const heavy = p.type === 'large';
    const vol = Math.min(1, impact / 12);
    if (p.def.fragile && !p.shattered) {
      if (kind === 'ground') this.shatterFragile(p);
      else this.shatterFragile(p, 'elsewhere', info.house);
      return;
    }
    if (kind === 'ground') {
      if (p.type === 'envelope') play('thud', { pos: p.pos, vol: vol * 0.4 });
      else play(heavy ? 'thudHeavy' : 'thud', { pos: p.pos, vol });
      if (impact > 4) this.particles.burst('dust', tmp.copy(p.pos).setY(0.1), heavy ? 7 : 4, { speed: 2, up: 0.8, life: 0.8 });
      if (heavy && impact > 7) { this.particles.burst('cardboard', p.pos, 4, { speed: 3, up: 3 }); if (p.pos.distanceTo(this.van.pos) < 30) this.addShake(0.12); }
    } else if (kind === 'door') {
      play('thudHeavy', { pos: p.pos, vol: 0.9 });
      if (!p.doorKnocked) { p.doorKnocked = true; this.popups.add('*knock knock*', tmp.copy(p.pos).setY(p.pos.y + 1), 'meh', { life: 1 }); }
    } else {
      play('thud', { pos: p.pos, vol: vol * 0.8 });
    }
  }

  onWindow(p, house, i) {
    const L = house.lot || CONFIG.lot;
    const w = L.windows[i];
    const pos = house.toWorld(w.x, (w.y0 + w.y1) / 2, L.body.z0);
    if (!house.brokenWindows[i]) {
      house.brokenWindows[i] = true;
      const wm = house.group.userData.parts.windows?.[i];
      if (wm?.material) { wm.material = wm.material.clone(); wm.material.map = brokenWindowTexture(); wm.material.needsUpdate = true; }
      play('glass', { pos });
      this.particles.burst('glass', pos, 26, { speed: 4, up: 3, dir: house.dirToWorld(0, -1, tmp2) });
      this.chaos('window', tmp.copy(pos).setY(pos.y + 1.5), house);
    } else {
      play('crunch', { pos, vol: 0.6 });
    }
    if (p.stray) return;
    p.evaluated = true;
    this.recordThrow(p);
    const at = tmp.copy(pos).setY(pos.y + 2.6);
    if (p.def.fragile) { p.shattered = false; this.shatterFragile(p, 'window', house); return; }
    if (house.status === 'order' || house.status === 'missed') {
      this.stats.window++;
      house.setStatus('delivered'); house.delivered++;
      play('scannerBeep');
      this.deliveryPoints(CONFIG.delivery.window, at, 'Delivered... inside', 'deliver');
    } else if (house.status === 'delivered') {
      this.stats.duplicate++;
    } else {
      this.stats.wrong++;
      this.deliveryPoints(CONFIG.delivery.wrongHouse, at, `Wrong house (#${house.address})`, 'bad');
    }
  }

  onRoof(p, house) {
    play('thud', { pos: p.pos, vol: 0.8 });
    house.roofPackages++;
    this.particles.burst('dust', p.pos, 3, { speed: 1, up: 0.5, life: 0.7 });
    this.chaos('roof', tmp.copy(p.pos).setY(p.pos.y + 1.5), house);
    if (p.def.fragile && !p.shattered) { this.shatterFragile(p, 'roof', house); return; }
    if (!p.stray && !p.evaluated) { p.evaluated = true; this.recordThrow(p); }
  }

  onProp(p, b) {
    const speed = p.speed;
    if (p.def.fragile && !p.shattered) this.shatterFragile(p, 'elsewhere', b.house);
    if (b.broken) return;
    if (b.type !== 'flowerbed' && speed < 2.2 && p.type === 'envelope') { play('thud', { pos: p.pos, vol: 0.3 }); return; }
    if (b.type !== 'flowerbed' && speed < 1.6) return;
    b.broken = true;
    this.breakProp(b, p);
  }

  breakProp(b, p) {
    const pivot = b.parts?.pivot;
    const yaw = b.group.rotation.y;
    const vx = p.vel.x, vz = p.vel.z;
    let lx = vx * Math.cos(yaw) - vz * Math.sin(yaw), lz = vx * Math.sin(yaw) + vz * Math.cos(yaw);
    const ll = Math.hypot(lx, lz) || 1; lx /= ll; lz /= ll;
    const at = tmp.copy(b.pos).setY(b.y1 + 1.2);
    const topple = (angle, dur, extra) => {
      if (!pivot) return;
      this.hood.animate(dur, (k) => {
        const e = k < 1 ? 1 - Math.pow(1 - k, 3) : 1;
        const bounce = Math.sin(k * Math.PI * 3) * (1 - k) * 0.15;
        pivot.rotation.x = (angle * e + bounce) * lz;
        pivot.rotation.z = -(angle * e + bounce) * lx;
        extra?.(k);
      });
    };
    switch (b.type) {
      case 'mailbox':
        play('crunch', { pos: b.pos, vol: 0.9 }); play('thud', { pos: b.pos, vol: 0.6 });
        topple(0.55, 0.45);
        if (b.parts.flag) b.parts.flag.rotation.x = -1.2;
        this.particles.burst('paint', tmp2.copy(b.pos).setY(1.2), 8, { speed: 2.5, up: 3 });
        this.chaos('mailbox', at, b.house);
        break;
      case 'flowerpot':
        play('crunch', { pos: b.pos }); play('thud', { pos: b.pos, vol: 0.5 });
        topple(Math.PI / 2, 0.5);
        this.particles.burst('dirt', tmp2.copy(b.pos).setY(b.y0 + 0.5), 22, { speed: 3, up: 3.5 });
        this.particles.burst('leaf', tmp2.copy(b.pos).setY(b.y0 + 0.8), 10, { speed: 2, up: 3 });
        this.particles.burst('dust', tmp2.copy(b.pos).setY(b.y0 + 0.3), 5, { speed: 1.5, up: 0.6, life: 0.9 });
        this.spillDirt(b.pos.x + p.vel.x * 0.05, b.y0, b.pos.z + p.vel.z * 0.05);
        this.chaos('flowerpot', at, b.house);
        break;
      case 'gnome':
        play('crunch', { pos: b.pos, vol: 0.6 });
        topple(Math.PI / 2, 0.55);
        this.particles.burst('paint', tmp2.copy(b.pos).setY(0.5), 6, { speed: 2, up: 3 });
        this.chaos('gnome', at, b.house);
        break;
      case 'trashcan': {
        play('thudHeavy', { pos: b.pos }); play('crunch', { pos: b.pos, vol: 0.7 });
        const lid = b.parts.lid;
        topple(Math.PI / 2, 0.5, (k) => { if (lid) { lid.position.y = 1.08 + Math.sin(k * Math.PI) * 1.2; lid.rotation.x = k * 4; } });
        this.particles.burst('trash', tmp2.copy(b.pos).setY(0.7), 18, { speed: 3.5, up: 3, dir: tmp.set(p.vel.x, 0, p.vel.z).normalize() });
        this.chaos('trashcan', tmp.copy(b.pos).setY(b.y1 + 1.2), b.house);
        break;
      }
      case 'flowerbed': {
        play('thud', { pos: b.pos, vol: 0.4 });
        const f = b.parts.flowers;
        if (f) this.hood.animate(0.3, (k) => { f.scale.y = 1 - 0.8 * k; });
        this.particles.burst('leaf', tmp2.copy(p.pos).setY(0.4), 16, { speed: 2.5, up: 3 });
        this.particles.burst('dirt', tmp2.copy(p.pos).setY(0.3), 8, { speed: 2, up: 2.5 });
        this.chaos('flowerbed', at, b.house);
        break;
      }
      case 'fence':
        play('crunch', { pos: p.pos, vol: 1 });
        topple(1.25, 0.5);
        this.particles.burst('paint', tmp2.copy(p.pos).setY(0.6), 10, { speed: 3, up: 2.5 });
        this.chaos('fence', tmp.copy(p.pos).setY(2), b.house);
        break;
      default: // downtown street furniture: newsBox, sandwichBoard, cafeTable, planter
        play('crunch', { pos: b.pos, vol: 0.9 }); play('thud', { pos: b.pos, vol: 0.6 });
        topple(Math.PI / 2, 0.5);
        this.particles.burst(b.type === 'planter' ? 'dirt' : 'paint', tmp2.copy(b.pos).setY(b.y0 + 0.6), 12, { speed: 3, up: 3 });
        if (b.type === 'planter') this.particles.burst('leaf', tmp2.copy(b.pos).setY(1), 10, { speed: 2, up: 3 });
        if (b.type === 'newsBox') this.particles.burst('trash', tmp2.copy(b.pos).setY(0.9), 12, { speed: 3, up: 3 });
        if (CONFIG.chaos[b.type]) this.chaos(b.type, at, b.house);
        break;
    }
  }

  spillDirt(x, y, z) {
    const m = new THREE.Mesh(new THREE.CircleGeometry(0.6 + Math.random() * 0.3, 9), mat('#4a2f1b'));
    m.rotation.x = -Math.PI / 2;
    m.position.set(x, y + 0.03, z);
    m.receiveShadow = true;
    this.scene.add(m);
  }

  onCar(p, car, info) {
    if (p.def.fragile && !p.shattered) this.shatterFragile(p, 'elsewhere', null);
    if (car.kind === 'cop') {
      if (info.speed < 3 || p.dropped) return;
      play('crunch', { pos: car.pos, vol: 1 });
      this.particles.burst('paint', tmp2.copy(p.pos), 6, { speed: 2.5, up: 2.5 });
      if (car.dents < 5 && !car.wrecked) car.dent(info.lx, info.lz, info.y, info.zone !== 'side');
      if (info.zone === 'windshield' && car.crack()) play('glass', { pos: car.pos, vol: 0.6 });
      this.police.hitByPackage(car, p, info);
      return;
    }
    if (info.speed < 3) { play('thud', { pos: p.pos, vol: 0.4 }); return; }
    const pos = tmp.copy(car.pos).setY(3);
    const house = this.classify(car.pos).house || this.nearestHouse(car.pos);
    play('crunch', { pos: car.pos, vol: 1 });
    play('thud', { pos: car.pos, vol: 0.8 });
    this.particles.burst('paint', tmp2.copy(p.pos), 6, { speed: 2.5, up: 2.5 });
    if (info.zone === 'windshield' && car.crack()) {
      play('glass', { pos: car.pos, vol: 0.6 });
      this.particles.burst('glass', tmp2.copy(p.pos), 12, { speed: 2.5, up: 2.5 });
      this.chaos('windshield', pos, house);
    } else if (car.dents < 5) {
      car.dent(info.lx, info.lz, info.y, info.zone !== 'side');
      this.chaos('carDent', pos, house);
    }
    if (car.kind === 'parked') {
      if (car.startAlarm()) this.chaos('carAlarm', tmp.copy(car.pos).setY(4), house);
    } else if (car.honk(1)) {
      this.stats.honks++;
      this.popups.add('HONK!', tmp.copy(car.pos).setY(2.6), 'honk', { life: 1 });
    }
  }

  nearestHouse(pos) {
    let best = null, bd = Infinity;
    for (const h of this.hood.housesNear(pos.x, pos.z, 20)) {
      const d = h.origin.distanceToSquared(pos);
      if (d < bd) { bd = d; best = h; }
    }
    return best;
  }

  onPed(p, ped) {
    if (p.def.fragile && !p.shattered) this.shatterFragile(p, 'elsewhere', null);
    ped.hit(p.vel, this.van);
    play('oof', { pos: ped.pos });
    play('thud', { pos: ped.pos, vol: 0.7 });
    this.particles.burst('dust', tmp.copy(ped.pos).setY(1), 5, { speed: 2, up: 1, life: 0.8 });
    this.chaos('pedestrian', tmp.copy(ped.pos).setY(2.8), ped.house);
    if (ped.pos.distanceTo(this.van.pos) < 30) this.addShake(0.1);
  }

  onNearMiss(p, ped) {
    if (ped.state !== 'normal') return;
    ped.startle();
    this.chaos('nearMiss', tmp.copy(ped.pos).setY(2.6), ped.house);
  }

  // ── main update ───────────────────────────────────────────────────────────
  update(realDt, render = true) {
    realDt = Math.min(realDt, 1 / 20);
    if (this.slowmo > 0) { this.slowmo -= realDt; this.timeScale += (0.28 - this.timeScale) * Math.min(1, realDt * 20); }
    else this.timeScale += (1 - this.timeScale) * Math.min(1, realDt * 6);
    const dt = realDt * this.timeScale;
    this.time += dt;
    const playing = this.state === 'playing' || this.state === 'ending';

    if (playing) {
      this.throwCd = Math.max(0, this.throwCd - dt);
      const prevS = this.van.s;
      this.van.update(dt);
      if (Math.floor(this.van.s / this.route.length) > Math.floor(prevS / this.route.length)) {
        this.stats.loops++;
        this.assignOrders(false);
      }
      this.checkRouteEvents();
      this.checkMissed();
      setEngine(this.van.speed);
      if (this.hintT > 0) { this.hintT -= dt; if (this.hintT <= 0) this.hud.setHint(''); }
    }
    setListener(this.van.pos.x, this.van.pos.z);

    this.traffic.update(dt, this.time, this.van, this.state === 'playing');
    this.peds.update(dt, this.time, this.van);
    this.packages.update(dt);
    this.police.update(dt, this.time, this.van, this.state === 'playing');
    this.dropCd = Math.max(0, this.dropCd - dt);
    this.particles.update(dt);
    this.hood.update(dt, this.time);
    this.combo.update(dt);
    this.popups.update(realDt);
    this.hud.setScores(this.stats.deliveryScore, this.stats.chaosScore);
    this.hud.setCombo(this.combo.count, this.combo.timer / CONFIG.combo.window, this.combo.multiplier);
    this.wanted.setStars(this.complaints.stars, this.complaints.progress);
    this.wanted.setBust(this.police.bust, this.police.chasers.length > 0);

    if (this.state === 'playing' && this.endT >= 0) {
      this.endT += dt;
      if (this.endT > 1.4) {
        this.state = 'ending';
        this.endT = 0;
        this.van.stopping = true;
        play('screech', { vol: 1, arg: 1.4 });
        this.addShake(0.5);
      }
    } else if (this.state === 'ending') {
      this.endT += dt;
      const settled = this.packages.active.length === 0;
      if ((this.van.speed < 0.3 && settled && this.endT > 2.2) || this.endT > 8) this.finish();
    }

    this.updatePreview();
    this.placeCamera(false, realDt);
    if (render) this.renderer.render(this.scene, this.camera);
  }

  // Debug/testing helper: advance the simulation without rendering.
  simulate(seconds, step = 1 / 60) {
    for (let t = 0; t < seconds; t += step) this.update(step, false);
  }

  checkRouteEvents() {
    const v = this.van;
    for (const s of this.hood.bumps) {
      if (v.crossed(s)) {
        v.kick(-2.8);
        this.addShake(0.4);
        play('bump', { vol: 0.9 });
        if (Math.random() < 0.45 && this.state === 'playing') {
          const pos = v.group.localToWorld(new THREE.Vector3((Math.random() - 0.5) * 1.2, 3.4, -2.6));
          const vel = v.vel.clone().multiplyScalar(0.85).addScaledVector(v.fwd, -2).add(new THREE.Vector3((Math.random() - 0.5) * 2, 2.5, (Math.random() - 0.5) * 2));
          const p = this.packages.spawn(Math.random() < 0.7 ? 'medium' : 'large', pos, vel, { stray: true });
          p.ang.set(4, 0, 2);
          this.popups.add('Box fell off. Oh well.', tmp.copy(pos).setY(5), 'meh');
        }
      }
    }
    for (const sign of this.hood.stopSigns) {
      if (v.crossed(sign.s) && this.state === 'playing') {
        this.chaos(sign.kind || 'stopSign', tmp.copy(sign.group.position).setY(sign.kind === 'redLight' ? 6.5 : 3.5), null);
        if (sign.group.userData.parts?.sign) {
          const sg = sign.group;
          this.hood.animate(0.8, (k) => { sg.rotation.z = Math.sin(k * 20) * 0.2 * (1 - k); });
        }
      }
    }
  }

  checkMissed() {
    if (this.state !== 'playing') return;
    for (const h of this.hood.houses) {
      if (h.status !== 'order') continue;
      const d = this.route.delta(h.s, this.van.s);
      if (d > 24 && d < 70) {
        // give packages still in flight a moment to arrive
        const pending = this.packages.list.some((p) => (p.state === 'flying' || p.state === 'ground') && !p.stray && p.pos.distanceTo(h.origin) < 35);
        if (pending && d < 45) continue;
        h.setStatus('missed');
        this.stats.missed++;
        this.stats.deliveryScore += CONFIG.delivery.missed;
        play('buzzer', { vol: 0.35 });
        this.popups.add(`Missed #${h.address} ${CONFIG.delivery.missed}`, h.toWorld(0, 8, 24), 'bad', { life: 1.8 });
      }
    }
  }

  finish() {
    if (this.state === 'report') return;
    for (const p of this.packages.list) if (!p.evaluated && p.state !== 'gone') this.evaluate(p);
    this.state = 'report';
    this.stats.endTime = performance.now();
    this.stats.stars = this.complaints.stars;
    this.stats.complaints = Math.round(this.complaints.points);
    this.police.dispose();
    this.wanted.setDrop(false);
    stopEngine();
    this.traffic.stopAllAlarms();
    this.hud.setHint('');
    this.onShiftOver?.(this.stats);
  }

  // ── camera ────────────────────────────────────────────────────────────────
  placeCamera(snap, dt = 0.016) {
    const v = this.van;
    const yawOff = 0.7; // ~40° to the right of the van's heading
    const dir = tmp.copy(v.fwd).multiplyScalar(Math.cos(yawOff)).addScaledVector(v.right, Math.sin(yawOff));
    const reportView = this.state === 'report';
    // pull back a little while cops are chasing so the pursuers stay in view
    const chasing = !reportView && this.police?.chasers.some((c) => this.route.delta(v.s, c.s) > -40) ? 1 : 0;
    this.camChase = (this.camChase || 0) + (chasing - (this.camChase || 0)) * Math.min(1, dt * 1.5);
    const back = reportView ? 16 : 11 + this.camChase * 5, up = reportView ? 12 : 8.5 + this.camChase * 2.5, side = reportView ? 4 : 3.2;
    // sit behind the van, a little to the passenger side, so the open door and the houses are both in view
    const desired = tmp2.copy(v.pos).addScaledVector(v.fwd, -back).addScaledVector(v.right, side).add(new THREE.Vector3(0, up, 0));
    if (!this.camPos) { this.camPos = desired.clone(); this.camLook = v.pos.clone(); }
    const k = snap ? 1 : 1 - Math.exp(-3.2 * dt);
    this.camPos.lerp(desired, k);
    const look = new THREE.Vector3().copy(v.pos).addScaledVector(dir, 11).setY(1.0);
    this.camLook.lerp(look, snap ? 1 : 1 - Math.exp(-5 * dt));
    this.camera.position.copy(this.camPos);
    if (this.shake > 0) {
      const s = this.shake * this.shake * 0.6;
      this.camera.position.x += (Math.random() - 0.5) * s;
      this.camera.position.y += (Math.random() - 0.5) * s;
      this.camera.position.z += (Math.random() - 0.5) * s;
      this.shake = Math.max(0, this.shake - dt * 2.2);
    }
    this.camera.lookAt(this.camLook);
    // keep the shadow camera centred on the action
    this.sun.position.copy(v.pos).add(this.sunOffset);
    this.sun.target.position.copy(v.pos).addScaledVector(dir, 12);
  }
}
