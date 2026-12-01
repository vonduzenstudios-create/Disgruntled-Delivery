// Central tuning knobs. Most "feel" numbers live here so they can be tweaked
// without digging through gameplay code.

export const CONFIG = {
  totalPackages: 60,

  world: {
    halfW: 210,        // half width of the rectangular delivery loop (x)
    halfH: 130,        // half height of the loop (z)
    roadHalf: 8,       // half width of every road, curb to curb
    sidewalkOuter: 10, // distance from road centre to the outer edge of the sidewalk
    laneOffset: 3,     // right-lane centre, measured from the road centreline
    cornerRadius: 14,
    crossExtend: 90,   // how far the cross streets run past the loop
  },

  // House lot layout, in "lot space": x runs along the street, z is the
  // distance from the road centreline (towards the house).
  lot: {
    width: 25,
    porch: { x0: -2.4, x1: 2.4, z0: 17, z1: 19.5, h: 0.45 },
    body: { x0: -6, x1: 6, z0: 19.5, z1: 29.5, h: 3.6 },
    roof: { x0: -6.7, x1: 6.7, z0: 18.8, z1: 30.2, ridge: 6.8 },
    windows: [
      { x: -3.6, w: 2.1, y0: 1.1, y1: 2.75 },
      { x: 3.6, w: 2.1, y0: 1.1, y1: 2.75 },
    ],
    door: { x: 0, w: 1.5, h: 2.4 },
    yardZ0: 10,
    backZ: 31,
  },

  van: {
    straightSpeed: 14,
    cornerSpeed: 7.5,
    accel: 5,
    brake: 14,
    laneChangeRate: 2.2,
  },

  physics: {
    gravity: 15,
  },

  throw: {
    minSpeed: 5,
    maxSpeed: 21,
    dragForFull: 300,     // px of drag for full power
    flickForFull: 3200,   // px/s flick speed for full power
    minElev: 0.33,        // radians
    maxElev: 0.85,
    cooldown: 0.12,
  },

  combo: {
    window: 2.6,          // seconds to chain the next chaos event
    tiers: [
      { count: 2, text: 'Oops.' },
      { count: 3, text: 'Yikes!' },
      { count: 5, text: 'MENACE!', slowmo: true },
      { count: 8, text: 'UNHINGED!!', slowmo: true },
    ],
  },

  delivery: {
    porch: 100,
    yard: 40,
    window: 25,
    wrongHouse: -50,
    missed: -75,
  },

  // Chaos points and the made-up repair cost for each kind of mayhem.
  chaos: {
    window:     { pts: 50, cost: 480, label: 'Window: shattered' },
    flowerpot:  { pts: 20, cost: 65, label: 'Flowerpot: toppled' },
    gnome:      { pts: 30, cost: 120, label: 'Gnome: down' },
    mailbox:    { pts: 30, cost: 210, label: 'Mailbox: crooked' },
    trashcan:   { pts: 20, cost: 40, label: 'Trash: everywhere' },
    flowerbed:  { pts: 10, cost: 85, label: 'Flower bed: flattened' },
    fence:      { pts: 15, cost: 175, label: 'Fence: compromised' },
    carDent:    { pts: 40, cost: 1350, label: 'Car: dented' },
    carAlarm:   { pts: 60, cost: 90, label: 'Car alarm: activated' },
    windshield: { pts: 45, cost: 640, label: 'Windshield: cracked' },
    pedestrian: { pts: 75, cost: 0, label: 'Pedestrian: bonked' },
    roof:       { pts: 35, cost: 300, label: 'Package: on roof' },
    fragile:    { pts: 30, cost: 899, label: 'Fragile: was fragile' },
    nearMiss:   { pts: 10, cost: 0, label: 'Near miss!' },
    stopSign:   { pts: 10, cost: 0, label: 'Stop sign: ignored' },
  },
};

// Package types. `weight` is the chance of drawing that type from the pile.
export const PACKAGE_TYPES = {
  envelope: {
    name: 'Padded Envelope', weight: 30,
    size: [0.62, 0.07, 0.44], speedMult: 1.18, gravityScale: 0.72, drag: 0.55,
    restitution: 0.15, damage: 0.4, flutter: true,
  },
  medium: {
    name: 'Medium Box', weight: 42,
    size: [0.72, 0.52, 0.58], speedMult: 1.0, gravityScale: 1, drag: 0.04,
    restitution: 0.32, damage: 1, flutter: false,
  },
  large: {
    name: 'Large Box', weight: 20,
    size: [1.05, 0.82, 0.9], speedMult: 0.74, gravityScale: 1.1, drag: 0.02,
    restitution: 0.22, damage: 2.2, flutter: false,
  },
  fragile: {
    name: 'FRAGILE Box', weight: 8,
    size: [0.7, 0.6, 0.6], speedMult: 0.95, gravityScale: 1, drag: 0.04,
    restitution: 0.1, damage: 1.2, flutter: false, fragile: true,
  },
};
