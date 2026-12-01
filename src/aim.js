// Auto-aim for swipe throws. The player only picks a side (swipe left/right,
// tilted up for "further ahead", down for "behind me"); this module works out
// which target they most likely meant and solves a launch velocity that hits
// it, accounting for the van's own velocity (packages inherit it), moving
// targets (lead), gravity and per-package drag.
//
// Self-contained on purpose: it only reads public-ish fields of the world
// systems (hood.houses, traffic.cars, peds.list, van), so other systems can
// change underneath it. Add new kinds of targets in `gatherTargets`.
import * as THREE from 'three';
import { CONFIG, PACKAGE_TYPES } from './config.js';

const tmp = new THREE.Vector3();

// Tunables (kept here so the throw feel can be tweaked in one place).
export const AIM = {
  range: 38,            // m, max horizontal distance considered
  minLateral: 1.2,      // m, a target must be at least this far to the chosen side
  maxThrowSpeed: 27,    // m/s relative to the van (scaled by package speedMult)
  angleSigma: 0.55,     // rad, how forgiving the swipe-angle match is
  rangeSoft: 24,        // m, distance falloff for preferring close targets
  // Base "how likely did they mean this" weights per target kind.
  priority: {
    orderPorch: 10,
    window: 5,
    ped: 5,
    car: 4.5,
    prop: 3,
    otherPorch: 1.2,
  },
};

// World-space launch point on either side of the van (side: +1 right, -1 left).
export function throwOrigin(van, side, out = new THREE.Vector3()) {
  // van local -x is its right side (see Van.doorPoint)
  out.set(-1.25 * side, 1.55, 0.55);
  return van.group.localToWorld(out);
}

function carVel(car, out) {
  if (car.kind === 'parked' || !car.speed) return out.set(0, 0, 0);
  return out.set(Math.sin(car.yaw) * car.speed, 0, Math.cos(car.yaw) * car.speed);
}

// Every candidate target as { kind, label, pos (at t=0), vel, lob, ref }.
export function gatherTargets(world, center) {
  const out = [];
  const R2 = AIM.range * AIM.range;
  const near = (p) => (p.x - center.x) ** 2 + (p.z - center.z) ** 2 < R2;
  const zero = new THREE.Vector3();

  for (const h of world.hood.houses) {
    if ((h.origin.x - center.x) ** 2 + (h.origin.z - center.z) ** 2 > (AIM.range + 30) ** 2) continue;
    const L = h.lot || CONFIG.lot; // suburban house or downtown shop / apartment
    const wantsIt = h.status === 'order' || h.status === 'missed';
    // porch: aim at the front half so the package stops against the door
    const porch = h.toWorld(0, L.porch.h, L.porch.z0 + (L.porch.z1 - L.porch.z0) * 0.4);
    if (near(porch)) {
      out.push({ kind: wantsIt ? 'orderPorch' : 'otherPorch', pos: porch, vel: zero, lob: 0.3, ref: h, ground: true });
    }
    L.windows.forEach((w, i) => {
      if (h.brokenWindows?.[i]) return;
      const p = h.toWorld(w.x, (w.y0 + w.y1) / 2, L.body.z0 - 0.05);
      if (near(p)) out.push({ kind: 'window', pos: p, vel: zero, lob: 0, ref: h, index: i });
    });
    for (const b of h.breakables || []) {
      if (b.broken || b.type === 'flowerbed' || b.type === 'fence') continue;
      const p = h.toWorld(b.lx, (b.y0 + b.y1) / 2, b.lz);
      if (near(p)) out.push({ kind: 'prop', pos: p, vel: zero, lob: 0.1, ref: b });
    }
  }
  for (const car of world.traffic?.cars || []) {
    if (!near(car.pos)) continue;
    out.push({ kind: 'car', pos: tmp.copy(car.pos).setY(1.5).clone(), vel: carVel(car, new THREE.Vector3()), lob: 0.15, ref: car });
  }
  for (const ped of world.peds?.list || []) {
    if (!near(ped.pos) || (ped.canBeHit && !ped.canBeHit())) continue;
    out.push({ kind: 'ped', pos: ped.pos.clone().setY(Math.min(1.2, (ped.height || 1.8) * 0.6)), vel: (ped.vel || zero).clone().setY(0), lob: 0, ref: ped });
  }
  return out;
}

// Simulates the package's flight (same integration order as PackageSystem)
// and returns where it is after `T` seconds.
function simulate(origin, vel, def, T, out) {
  const g = CONFIG.physics.gravity * def.gravityScale;
  const steps = Math.max(8, Math.ceil(T * 60));
  const h = T / steps;
  out.copy(origin);
  const v = tmp.copy(vel);
  for (let i = 0; i < steps; i++) {
    v.y -= g * h;
    if (def.drag) v.multiplyScalar(Math.exp(-def.drag * h));
    out.addScaledVector(v, h);
  }
  return out;
}

// Solves the launch velocity (world frame, i.e. including van velocity) that
// takes a package from `origin` to the target's predicted position.
export function solveThrow(origin, target, def, vanVel) {
  const flat = Math.hypot(target.pos.x - origin.x, target.pos.z - origin.z);
  // flight time grows with distance; porches get a softer lob so boxes stick
  let T = THREE.MathUtils.clamp(0.32 + flat * 0.042 + (target.lob || 0), 0.4, 1.7);
  if (def.drag > 0.3) T *= 0.9; // floaty envelopes: flatter, quicker
  const g = CONFIG.physics.gravity * def.gravityScale;
  const aimPt = new THREE.Vector3().copy(target.pos).addScaledVector(target.vel, T);
  const goal = aimPt.clone();
  const vel = new THREE.Vector3();
  const landed = new THREE.Vector3();
  for (let it = 0; it < 4; it++) {
    vel.set((aimPt.x - origin.x) / T, (aimPt.y - origin.y) / T + 0.5 * g * T, (aimPt.z - origin.z) / T);
    if (!def.drag) break;
    simulate(origin, vel, def, T, landed);
    aimPt.add(tmp.copy(goal).sub(landed)); // shift the aim point by the miss
  }
  const rel = vel.clone().sub(vanVel);
  return { vel, T, relSpeed: rel.length(), goal };
}

// Picks the most likely intended target.
// side: +1 right, -1 left, 0 = either (pure up/down swipe).
// bias: -1..1, the swipe's vertical tilt (up = further ahead).
export function pickTarget({ van, world, type, side, bias = 0 }) {
  const def = PACKAGE_TYPES[type];
  const fwd = van.fwd, right = van.right;
  const desired = THREE.MathUtils.clamp(bias, -1, 1) * 1.1; // rad from perpendicular, + is ahead
  const maxSpeed = AIM.maxThrowSpeed * def.speedMult;
  let best = null;
  const sides = side ? [side] : [1, -1];
  for (const sd of sides) {
    const origin = throwOrigin(van, sd);
    for (const t of gatherTargets(world, origin)) {
      const dx = t.pos.x - origin.x, dz = t.pos.z - origin.z;
      const lat = (dx * right.x + dz * right.z) * sd;
      const ahead = dx * fwd.x + dz * fwd.z;
      if (lat < AIM.minLateral) continue;
      // judge the angle where the target will be when the package gets there
      const roughT = 0.35 + Math.hypot(dx, dz) * 0.042;
      const fx = dx + t.vel.x * roughT - van.vel.x * roughT * 0.5;
      const fz = dz + t.vel.z * roughT - van.vel.z * roughT * 0.5;
      const ang = Math.atan2(fx * fwd.x + fz * fwd.z, Math.max(0.1, (fx * right.x + fz * right.z) * sd));
      const da = (ang - desired) / AIM.angleSigma;
      const dist = Math.hypot(dx, dz);
      let score = (AIM.priority[t.kind] || 1) * Math.exp(-da * da) / (1 + (dist / AIM.rangeSoft) ** 2);
      if (ahead < -4 && bias > -0.3) score *= 0.4; // rarely meant to throw backwards
      if (best && score <= best.score) continue;
      const sol = solveThrow(origin, t, def, van.vel);
      if (sol.relSpeed > maxSpeed) continue;
      best = { score, target: t, side: sd, origin, ...sol };
    }
  }
  if (best) return best;
  // nothing plausible: lob it onto the ground ~12 m out at the swiped angle
  const sd = side || 1;
  const origin = throwOrigin(van, sd);
  const a = desired;
  const d = 12;
  const pos = new THREE.Vector3(
    origin.x + (right.x * sd * Math.cos(a) + fwd.x * Math.sin(a)) * d, 0.3,
    origin.z + (right.z * sd * Math.cos(a) + fwd.z * Math.sin(a)) * d);
  const t = { kind: 'ground', pos, vel: new THREE.Vector3(), lob: 0.2 };
  return { score: 0, target: t, side: sd, origin, ...solveThrow(origin, t, def, van.vel) };
}
