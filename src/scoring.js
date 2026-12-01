// Delivery Score (what Amazone corporate cares about), Chaos Score (what you
// care about), the Chaos Combo chain, and every stat the Shift Report needs.
import { CONFIG } from './config.js';

export function newStats() {
  return {
    thrown: 0,
    porch: 0, yard: 0, window: 0, wrong: 0, missed: 0, lost: 0, duplicate: 0,
    fragileDelivered: 0,
    damage: Object.fromEntries(Object.keys(CONFIG.chaos).map((k) => [k, 0])),
    honks: 0, hardBrakes: 0,
    longestThrow: 0, longestThrowType: '',
    maxCombo: 0,
    deliveryScore: 0, chaosScore: 0,
    houseChaos: new Map(),
    startTime: performance.now(), endTime: 0,
    loops: 0,
    // complaints & police
    stars: 0, complaints: 0,
    copsWrecked: 0, rams: 0, spikesHit: 0, roadblocksHit: 0, boxesDropped: 0,
    busted: false,
  };
}

export class Combo {
  constructor() { this.reset(); }
  reset() { this.count = 0; this.timer = 0; this.tierShown = 0; }
  get multiplier() { return this.count <= 1 ? 1 : Math.min(6, 1 + (this.count - 1) * 0.5); }
  // returns the tier reached by this hit (or null)
  hit() {
    this.count = this.timer > 0 ? this.count + 1 : 1;
    this.timer = CONFIG.combo.window;
    let tier = null;
    for (const t of CONFIG.combo.tiers) if (this.count === t.count) tier = t;
    return tier;
  }
  update(dt) {
    if (this.timer > 0) { this.timer -= dt; if (this.timer <= 0) { this.count = 0; this.timer = 0; } }
  }
}

export function totalDamages(stats) {
  let total = 0;
  for (const [k, n] of Object.entries(stats.damage)) total += n * (CONFIG.chaos[k]?.cost || 0);
  return total;
}

export function grade(value, steps) {
  const letters = ['A+', 'A', 'B', 'C', 'D'];
  for (let i = 0; i < steps.length; i++) if (value >= steps[i]) return letters[i];
  return 'F';
}

export function deliveryGrade(stats) {
  const perPkg = stats.deliveryScore / Math.max(1, stats.thrown);
  return grade(perPkg, [70, 52, 36, 20, 6]);
}
export function chaosGrade(stats) {
  return grade(stats.chaosScore, [6000, 3500, 1800, 800, 250]);
}

export function driverTitle(stats) {
  const dg = stats.deliveryScore / Math.max(1, stats.thrown);
  const c = stats.chaosScore;
  const d = stats.damage;
  if (stats.busted) return 'Currently in Custody';
  if (stats.copsWrecked >= 4) return 'Most Wanted Courier';
  if (dg >= 45 && c >= 3500) return 'Legend of the Cul-de-Sac';
  if (dg >= 45 && c < 800) return 'Zone Employee of the Month';
  if (d.pedestrian >= 6) return 'HR Has Been Notified';
  if (dg < 12 && c >= 2500) return 'HR Has Been Notified';
  if (c >= 2200) return 'Neighborhood Menace';
  if (dg < 10 && c < 600) return 'Is This Your First Day?';
  if (c >= 800) return 'Mildly Concerning';
  return 'Adequately Disgruntled';
}
