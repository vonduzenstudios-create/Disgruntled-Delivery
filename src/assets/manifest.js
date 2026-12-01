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
  van: null,          // parts: rear_door_l, rear_door_r (hinge pivots). Package pile is drawn separately.
  house: null,        // lot-space model, street toward -Z. parts: window_0, window_1, door
  packageEnvelope: null,
  packageMedium: null,
  packageLarge: null,
  packageFragile: null,
  car: null,          // parts: windshield, body
  copCar: null,       // parts: windshield, body (light bar flashing needs the placeholder's sirens)
  swatVan: null,
  spikeStrip: null,   // centred on the lane, spanning X
  cone: null,
  barrier: null,
  helicopter: null,   // parts: rotor
  pedestrian: null,   // parts: hips, legL, legR, armL, armR, head (pivot groups)
  dog: null,
  gnome: null,
  mailbox: null,
  flowerpot: null,
  trashcan: null,
  tree: null,
  stopSign: null,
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
