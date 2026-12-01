// Central tuning knobs. Most "feel" numbers live here so they can be tweaked
// without digging through gameplay code.

export const CONFIG = {
  totalPackages: 60,

  world: {
    roadHalf: 8,       // half width of a suburban road, curb to curb
    sidewalkOuter: 10, // distance from road centre to the outer edge of the sidewalk
    // Lane centres to the right of the route centreline (the van's direction of
    // travel). Oncoming lanes are the negatives. Every road has 2 lanes each way.
    lanes: [1.9, 5.5],
    laneOffset: 5.5,   // the van's default lane (the curb lane)
    cornerRadius: 22,
    viewDistance: 340, // world chunks further than this from the van are hidden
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
    walkZ: [8.6, 9.7],   // sidewalk band pedestrians use
    pedChance: 0.55,     // pedestrians spawned per lot
    orderChance: 0.42,   // chance a lot is a customer when orders are dealt
  },

  // Downtown lots: shops and apartment blocks on wider streets with a parking
  // lane and a deep sidewalk. Same collider shape as a house (doorstep instead
  // of a porch, flat roof) so packages, scoring and auto-aim treat them alike.
  cityLot: {
    width: 21,
    roadHalf: 10.5,
    sidewalkOuter: 16,
    porch: { x0: -1.9, x1: 1.9, z0: 15.0, z1: 16.6, h: 0.22 },
    body: { x0: -9.8, x1: 9.8, z0: 16.6, z1: 33, h: 8 },
    roof: { x0: -9.8, x1: 9.8, z0: 16.6, z1: 33, ridge: 8.02 },
    windows: [
      { x: -5.6, w: 5.2, y0: 0.6, y1: 3.1 },
      { x: 5.6, w: 5.2, y0: 0.6, y1: 3.1 },
    ],
    door: { x: 0, w: 1.9, h: 2.7 },
    yardZ0: 10.5,
    backZ: 34,
    walkZ: [11.6, 14.4],
    pedChance: 1.5,
    orderChance: 0.3,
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
    cooldown: 0.12,       // aiming tunables live in src/aim.js (AIM)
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
    redLight:   { pts: 15, cost: 0, label: 'Red light: ignored' },
    newsBox:    { pts: 25, cost: 260, label: 'Newspaper box: toppled' },
    sandwichBoard: { pts: 20, cost: 90, label: 'Sidewalk sign: flattened' },
    cafeTable:  { pts: 30, cost: 310, label: 'Cafe table: upended' },
    planter:    { pts: 20, cost: 140, label: 'Planter: toppled' },
    cutOff:     { pts: 15, cost: 0, label: 'Cut them off!' },
    copWreck:   { pts: 150, cost: 38000, label: 'Cruiser: off the road' },
    copDent:    { pts: 40, cost: 1800, label: 'Cop car: dented' },
  },

  // The complaint system (5 stars, top right) and the escalating police
  // response. Complaints come from every chaos event (its chaos points).
  police: {
    starAt: [150, 500, 1100, 1900, 3000], // complaint points needed for stars 1..5
    // what the authorities throw at you at each star level (index = stars)
    levels: [
      { maxCops: 0 },
      { maxCops: 1, spawnEvery: 5, ram: false, spikeEvery: 0, blockEvery: 0 },
      { maxCops: 2, spawnEvery: 5, ram: true, spikeEvery: 24, blockEvery: 0 },
      { maxCops: 3, spawnEvery: 4, ram: true, spikeEvery: 18, blockEvery: 30 },
      { maxCops: 4, spawnEvery: 3.5, ram: true, spikeEvery: 15, blockEvery: 22, swat: 0.35, heli: true },
      { maxCops: 5, spawnEvery: 3, ram: true, spikeEvery: 11, blockEvery: 16, swat: 0.5, heli: true, speedBonus: 3 },
    ],
    chaseSpeed: 9,       // how much faster than the van a far-behind cop drives
    tailGap: 9,          // metres behind the van the lead cop sits
    rearDoorRange: 45,   // rear doors open while a cop is this close behind
    dropCooldown: 0.5,
    // the pull-over meter: fill it and the shift ends early (BUSTED)
    bust: { ram: 14, spikes: 18, roadblock: 26, boxedIn: 7, decay: 3 },
    flatTireTime: 5,     // seconds of reduced speed after a spike strip
    flatTireSpeed: 6,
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
