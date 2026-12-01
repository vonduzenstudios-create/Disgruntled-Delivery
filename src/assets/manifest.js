// ─────────────────────────────────────────────────────────────────────────────
// ASSET MANIFEST — the one place to swap placeholder art and audio for real
// asset packs (e.g. CC0 packs from Kenney, Quaternius, Poly Pizza, Freesound).
//
// Every entry defaults to `null`, which means "use the procedural placeholder
// built in code". Point an entry at a file and the game uses that instead.
//
// Models (glTF / .glb):
//   key: { url: 'assets/models/van.glb', scale: 1, rotationY: 0, offset: [0, 0, 0] }
//   - url can be a list of variants; each makeModel() call picks one at random
//     (or pass { variant: index | 'name' } / { seed } to choose).
//   - fit: { x | y | z: metres } scales the model so that axis matches,
//     instead of a fixed `scale`. Handy when variants differ in size.
//   - parts: { gameName: 'nodeName' | ['node', ...] } maps the names gameplay
//     looks for onto the model's own node names.
//   - rootHeight: wraps the model in a pivot used as parts.root (pedestrians bob it).
//   - restPose: 'clipName' uses that animation's first frame as the rest pose
//     under gameplay's part rotations (Kenney characters are rigged in a T-pose).
//   - keep: ['windows', ...] keeps those procedural parts on top of the model.
//   - texture: replacement colour map (recolours a Kenney model's palette).
//   - slotOffset: [x, y, z] shifts the van's package-pile slots to fit the model.
//   - Gameplay never reads collision from meshes. Colliders come from the
//     layout numbers in src/config.js, so a swapped model only has to look right.
//   - Models should face +Z (forward) with Y up, origin at ground level.
//   - Optional named nodes let swapped models keep their reactions working.
//     See the "parts" notes beside each key below. If a node is missing, the
//     gameplay still works; that one visual reaction is simply skipped.
//
// Sounds (.ogg / .mp3 / .wav):
//   key: 'assets/audio/glass.ogg'   or   ['assets/audio/glass1.ogg', 'assets/audio/glass2.ogg']
//   - An array picks a random variant each time.
// ─────────────────────────────────────────────────────────────────────────────

// Current art: Kenney's CC0 kits (www.kenney.nl), one consistent low-poly
// style. Files and licences live in assets/models/kenney/<kit>/. See
// assets/models/kenney/README.md for every model available to pick from.
const K = 'assets/models/kenney';
const CAR_KIT = `${K}/car-kit`;
const SUBURBAN = `${K}/city-suburban`;
const COMMERCIAL = `${K}/city-commercial`;
const ROADS = `${K}/city-roads`;
const PEOPLE = `${K}/mini-characters`;
const list = (dir, names) => names.map((n) => `${dir}/${n}.glb`);

const WHEELS = ['wheel-front-left', 'wheel-front-right', 'wheel-back-left', 'wheel-back-right'];

export const MODEL_OVERRIDES = {
  // ── Keys the game uses today ──────────────────────────────────────────────
  van: {              // parts: rear_door_l, rear_door_r (hinge pivots). Package pile is drawn separately.
    url: `${CAR_KIT}/delivery.glb`, fit: { z: 5.8 }, offset: [0, 0, 0.3],
    texture: `${CAR_KIT}/Textures/colormap-amazone.png`, // Kenney green swapped for Amazone teal
    parts: { wheels: WHEELS }, slotOffset: [0, -0.35, 0],
    keep: ['rear_door_l', 'rear_door_r', 'rear_interior'], // placeholder barn doors, shown only while open
  },
  house: null,        // lot-space model, street toward -Z. parts: window_0, window_1, door
  packageEnvelope: null,
  packageMedium: null,
  packageLarge: null,
  packageFragile: null,
  car: {              // parts: windshield, body
    url: list(CAR_KIT, ['sedan', 'suv', 'taxi', 'hatchback-sports', 'sedan-sports', 'suv-luxury', 'van', 'truck']),
    fit: { z: 4.2 }, parts: { wheels: WHEELS },
  },
  pedestrian: {       // parts: hips, legL, legR, armL, armR, head (pivot groups)
    url: list(PEOPLE, ['a', 'b', 'c', 'd', 'e', 'f'].flatMap((v) => [`character-male-${v}`, `character-female-${v}`])),
    fit: { y: 2.3 }, rootHeight: 0.9, restPose: 'idle',
    parts: { legL: 'leg-left', legR: 'leg-right', armL: 'arm-left', armR: 'arm-right', head: 'head', upper: 'torso' },
  },
  dog: { url: `${K}/cube-pets/animal-dog.glb`, fit: { y: 0.95 } },
  copCar: {           // parts: lightbar (kept from the placeholder so it can flash)
    url: `${CAR_KIT}/police.glb`, fit: { z: 4.4 }, parts: { wheels: WHEELS }, keep: ['lightbar'],
  },
  swatVan: null,
  spikeStrip: null,   // centred on the lane, spanning X
  barrier: null,
  helicopter: null,   // parts: rotor
  gnome: null,
  mailbox: null,
  flowerpot: { url: `${SUBURBAN}/planter.glb`, fit: { x: 0.8 } },
  trashcan: null,
  tree: { url: list(SUBURBAN, ['tree-large', 'tree-small']), fit: { y: 7 } },
  stopSign: null,
  // the bigger world (see src/assets/cityModels.js)
  shop: null,         // lot-space model like house (CONFIG.cityLot). parts: window_0, window_1, door
  apartment: null,    // same as shop, taller
  tower: null,        // skyline filler, opts { w, d, h }; scale is applied by the builder
  trafficLight: null, // on the right curb, arm reaching over the road toward -X. parts: sign (wobbles)
  newsBox: null,      // parts: pivot
  sandwichBoard: null,// parts: pivot
  cafeTable: null,    // parts: pivot
  planter: null,      // parts: pivot
  streetLamp: null,
  boat: null,
  bridgeTower: null,

  // ── Ready for upcoming features (no placeholder yet: check hasModel(key)) ─
  police: { url: `${CAR_KIT}/police.glb`, fit: { z: 4.4 }, parts: { wheels: WHEELS } },
  policeTruck: { url: `${CAR_KIT}/tractor-police.glb`, fit: { z: 4.4 } },
  firetruck: { url: `${CAR_KIT}/firetruck.glb`, fit: { z: 6.5 }, parts: { wheels: WHEELS } },
  ambulance: { url: `${CAR_KIT}/ambulance.glb`, fit: { z: 5.5 }, parts: { wheels: WHEELS } },
  garbageTruck: { url: `${CAR_KIT}/garbage-truck.glb`, fit: { z: 6.5 } },
  cone: { url: `${CAR_KIT}/cone.glb`, fit: { y: 0.75 } },
  cityBuilding: {     // mid-rise shops/offices, ~1 unit footprint in the kit
    url: list(COMMERCIAL, 'abcdefghijklmn'.split('').map((c) => `building-${c}`)), scale: 14,
  },
  skyscraper: { url: list(COMMERCIAL, 'abcde'.split('').map((c) => `building-skyscraper-${c}`)), scale: 14 },
  suburbanHouse: { url: list(SUBURBAN, 'abcdefghijklmnopqrstu'.split('').map((c) => `building-type-${c}`)), scale: 12 },
  streetLight: { url: list(ROADS, ['light-square', 'light-curved']), fit: { y: 6 } },
  bridge: { url: `${ROADS}/road-bridge.glb`, scale: 16 },          // one 16 m road tile
  bridgePillar: { url: `${ROADS}/bridge-pillar.glb`, scale: 16 },
  roadBarrier: { url: `${ROADS}/construction-barrier.glb`, fit: { z: 2.4 } },
  roadLight: { url: `${ROADS}/construction-light.glb`, fit: { y: 1.2 } },
};

export const SOUND_OVERRIDES = {
  whoosh: null,
  thud: null,
  thudHeavy: null,
  glass: null,
  carAlarm: null,     // should loop seamlessly
  honk: null,
  oof: null,
  scannerBeep: null,
  screech: null,
  bump: null,
  combo: null,
  buzzer: null,
  engine: null,       // should loop seamlessly
  crunch: null,
  siren: null,        // should loop seamlessly
};
