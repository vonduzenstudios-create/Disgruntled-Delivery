// The complaint system: every bit of mayhem adds complaint points, and enough
// complaints earn you stars (up to 5). Stars never go back down during a shift;
// the authorities don't forget.
import { CONFIG } from '../config.js';

const AT = CONFIG.police.starAt;

export class Complaints {
  constructor() { this.reset(); }

  reset() { this.points = 0; this.stars = 0; }

  // Returns true when this pushed the player up a star.
  add(pts) {
    if (!(pts > 0)) return false;
    this.points += pts;
    let n = 0;
    for (const t of AT) if (this.points >= t) n++;
    if (n > this.stars) { this.stars = n; return true; }
    return false;
  }

  // 0..1 progress toward the next star (1 at five stars)
  get progress() {
    if (this.stars >= AT.length) return 1;
    const lo = this.stars ? AT[this.stars - 1] : 0, hi = AT[this.stars];
    return Math.max(0, Math.min(1, (this.points - lo) / (hi - lo)));
  }
}
