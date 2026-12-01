// ─────────────────────────────────────────────────────────────────────────────
// ASSET MANIFEST — the one place to swap placeholder art and audio for real
// asset packs (e.g. CC0 packs from Kenney, Quaternius, Poly Pizza, Freesound).
//
// Every entry defaults to `null`, which means "use the procedural placeholder
// built in code". Point an entry at a file and the game uses that instead.
//
// Models (glTF / .glb):
//   key: { url: 'assets/models/van.glb', scale: 1, rotationY: 0, offset: [0, 0, 0] }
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

export const MODEL_OVERRIDES = {
  van: null,          // parts: none required. Package pile is drawn separately.
  house: null,        // lot-space model, street toward -Z. parts: window_0, window_1, door
  packageEnvelope: null,
  packageMedium: null,
  packageLarge: null,
  packageFragile: null,
  car: null,          // parts: windshield, body
  pedestrian: null,   // parts: hips, legL, legR, armL, armR, head (pivot groups)
  dog: null,
  gnome: null,
  mailbox: null,
  flowerpot: null,
  trashcan: null,
  tree: null,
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
};
