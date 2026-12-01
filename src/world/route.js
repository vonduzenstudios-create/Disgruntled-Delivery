// The van's fixed route: a closed loop of straight legs joined by rounded
// corners, built from the waypoints in layout.js. Driven clockwise (seen from
// above with +X east and +Z south), so the van's right side faces the inside
// of the loop. Positive lane offsets are to the right of the centreline.
import { CONFIG } from '../config.js';
import { LAYOUT } from './layout.js';

export class Route {
  constructor(layout = LAYOUT) {
    const R = CONFIG.world.cornerRadius;
    this.R = R;
    const P = layout.waypoints;
    const n = P.length;
    const norm = (x, z) => { const l = Math.hypot(x, z); return { x: x / l, z: z / l }; };

    // Corner fillets: where each corner's arc starts and ends.
    const corners = P.map((p, i) => {
      const a = P[(i - 1 + n) % n], b = P[(i + 1) % n];
      const dIn = norm(p[0] - a[0], p[1] - a[1]);
      const dOut = norm(b[0] - p[0], b[1] - p[1]);
      const cross = dIn.x * dOut.z - dIn.z * dOut.x;
      const turn = Math.acos(Math.max(-1, Math.min(1, dIn.x * dOut.x + dIn.z * dOut.z)));
      const t = R * Math.tan(turn / 2);
      const sign = cross >= 0 ? 1 : -1; // +1 = right turn (angle increases)
      const A = { x: p[0] - dIn.x * t, z: p[1] - dIn.z * t };
      const B = { x: p[0] + dOut.x * t, z: p[1] + dOut.z * t };
      const rIn = { x: -dIn.z, z: dIn.x };
      const C = { x: A.x + rIn.x * R * sign, z: A.z + rIn.z * R * sign };
      const a0 = Math.atan2(A.z - C.z, A.x - C.x);
      return { A, B, C, a0, a1: a0 + sign * turn, sign, t, x: p[0], z: p[1] };
    });

    // Segments start with leg 0's straight (so s = 0 is the start of leg 0).
    const segs = [];
    this.edges = [];
    for (let i = 0; i < n; i++) {
      const c0 = corners[i], c1 = corners[(i + 1) % n];
      const legLen = Math.hypot(c1.x - c0.x, c1.z - c0.z);
      const line = { kind: 'line', x0: c0.B.x, z0: c0.B.z, x1: c1.A.x, z1: c1.A.z };
      line.len = Math.hypot(line.x1 - line.x0, line.z1 - line.z0);
      segs.push(line);
      const dx = (c1.x - c0.x) / legLen, dz = (c1.z - c0.z) / legLen;
      // A leg: "along" is measured from its starting waypoint.
      this.edges.push({
        index: i, line, trimStart: c0.t, trimEnd: c1.t, len: legLen,
        origin: { x: c0.x, z: c0.z }, end: { x: c1.x, z: c1.z },
        dir: { x: dx, z: dz }, right: { x: -dz, z: dx },
        zones: layout.legs[i]?.zones || [],
      });
      segs.push({ kind: 'arc', cx: c1.C.x, cz: c1.C.z, a0: c1.a0, a1: c1.a1, sign: c1.sign, len: Math.abs(c1.a1 - c1.a0) * R, corner: c1 });
    }
    let s = 0;
    for (const sg of segs) { sg.s0 = s; s += sg.len; }
    this.segs = segs;
    this.length = s;
    for (const e of this.edges) {
      e.s0 = e.line.s0 - e.trimStart; // s of the (virtual) starting waypoint
      e.name = e.zones[0]?.name || `Leg ${e.index}`;
    }

    // Intersections the van blasts through: corners plus wherever a cross
    // street meets the route. Filled in by the world builder via addCrossing().
    this.intersections = [];
    for (const g of segs.filter((q) => q.kind === 'arc')) {
      this.intersections.push({ s: g.s0 + g.len / 2, x: g.corner.x, z: g.corner.z, cross: false, corner: true });
    }
    this.intersections.sort((a, b) => a.s - b.s);
  }

  addCrossing(it) {
    this.intersections.push(it);
    this.intersections.sort((a, b) => a.s - b.s);
  }

  // Which zone (district) is at route distance s? Corners count as the
  // district of the leg they lead into.
  zoneAt(s) {
    s = this.wrap(s);
    for (const e of this.edges) {
      const along = s - e.s0;
      if (along >= -e.trimStart && along <= e.len + 1e-6) {
        for (const z of e.zones) if (along >= z.from - 1 && along <= z.to + 1) return z;
        return e.zones[e.zones.length - 1];
      }
    }
    return this.edges[0].zones[0];
  }

  // Route distance of a point on a leg (given its along distance).
  sOnEdge(edge, along) { return this.wrap(edge.s0 + along); }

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
      out.tx = -Math.sin(a) * sg.sign; out.tz = Math.cos(a) * sg.sign;
      out.curve = sg.sign / this.R;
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
