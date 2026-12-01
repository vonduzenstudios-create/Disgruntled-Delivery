// The van's fixed route: a rounded rectangle driven clockwise (seen from
// above with +X east and +Z south), so the van's right side always faces the
// inside of the loop, where the customers' houses are.
import { CONFIG } from '../config.js';

export class Route {
  constructor() {
    const { halfW: W, halfH: H, cornerRadius: R } = CONFIG.world;
    this.W = W; this.H = H; this.R = R;
    const segs = [];
    const line = (x0, z0, x1, z1) => segs.push({ kind: 'line', x0, z0, x1, z1, len: Math.hypot(x1 - x0, z1 - z0) });
    const arc = (cx, cz, a0, a1) => segs.push({ kind: 'arc', cx, cz, a0, a1, len: Math.abs(a1 - a0) * R });
    line(-W + R, -H, W - R, -H);
    arc(W - R, -H + R, -Math.PI / 2, 0);
    line(W, -H + R, W, H - R);
    arc(W - R, H - R, 0, Math.PI / 2);
    line(W - R, H, -W + R, H);
    arc(-W + R, H - R, Math.PI / 2, Math.PI);
    line(-W, H - R, -W, -H + R);
    arc(-W + R, -H + R, Math.PI, Math.PI * 1.5);
    let s = 0;
    for (const sg of segs) { sg.s0 = s; s += sg.len; }
    this.segs = segs;
    this.length = s;

    // The four streets of the loop. `origin` is where each street crosses the
    // central cross street; lot "along" coordinates are measured from there.
    const names = ['Maple St', 'Oak Ave', 'Elm St', 'Birch Ln'];
    const lines = segs.filter((g) => g.kind === 'line');
    this.edges = lines.map((g, i) => {
      const dx = (g.x1 - g.x0) / g.len, dz = (g.z1 - g.z0) / g.len;
      const half = (i % 2 === 0 ? W : H);
      return {
        index: i, name: names[i],
        origin: { x: (g.x0 + g.x1) / 2, z: (g.z0 + g.z1) / 2 },
        dir: { x: dx, z: dz },
        right: { x: -dz, z: dx },
        s0: g.s0 + g.len / 2,
        half,
      };
    });

    // Intersections the van blasts through: the middle of every street (where
    // the cross streets are) and every corner.
    this.intersections = [];
    for (const e of this.edges) this.intersections.push({ s: e.s0, x: e.origin.x, z: e.origin.z, cross: true, edge: e.index });
    for (const g of segs.filter((q) => q.kind === 'arc')) {
      const am = (g.a0 + g.a1) / 2;
      this.intersections.push({ s: g.s0, x: g.cx + Math.cos(am) * R * 1.41, z: g.cz + Math.sin(am) * R * 1.41, cross: false });
    }
    this.intersections.sort((a, b) => a.s - b.s);
  }

  wrap(s) { return ((s % this.length) + this.length) % this.length; }

  // Returns position and unit tangent at distance s along the centreline.
  sample(s, out = {}) {
    s = this.wrap(s);
    let sg = this.segs[this.segs.length - 1];
    for (const g of this.segs) { if (s < g.s0 + g.len) { sg = g; break; } }
    const t = (s - sg.s0) / sg.len;
    if (sg.kind === 'line') {
      out.x = sg.x0 + (sg.x1 - sg.x0) * t;
      out.z = sg.z0 + (sg.z1 - sg.z0) * t;
      out.tx = (sg.x1 - sg.x0) / sg.len; out.tz = (sg.z1 - sg.z0) / sg.len;
      out.curve = 0;
    } else {
      const a = sg.a0 + (sg.a1 - sg.a0) * t;
      out.x = sg.cx + Math.cos(a) * this.R;
      out.z = sg.cz + Math.sin(a) * this.R;
      out.tx = -Math.sin(a); out.tz = Math.cos(a);
      out.curve = 1 / this.R;
    }
    out.rx = -out.tz; out.rz = out.tx;
    return out;
  }

  // Distance from s to the start of the next corner (0 while inside one).
  distToCorner(s) {
    s = this.wrap(s);
    let best = Infinity;
    for (const g of this.segs) {
      if (g.kind !== 'arc') continue;
      if (s >= g.s0 && s < g.s0 + g.len) return 0;
      let d = g.s0 - s; if (d < 0) d += this.length;
      best = Math.min(best, d);
    }
    return best;
  }

  // Signed forward distance from a to b along the loop, in (-L/2, L/2].
  delta(a, b) {
    let d = this.wrap(b - a);
    if (d > this.length / 2) d -= this.length;
    return d;
  }
}
