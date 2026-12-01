// The asset-swap layer. Gameplay code asks for models by key with makeModel()
// and never builds geometry itself. If src/assets/manifest.js points a key at
// a glTF file, that model is used; otherwise the procedural placeholder is.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MODEL_OVERRIDES } from './manifest.js';
import { builders as baseBuilders } from './procedural.js';
import { cityBuilders } from './cityModels.js';

const builders = { ...baseBuilders, ...cityBuilders };

const loaded = {};

export async function preloadModels() {
  const entries = Object.entries(MODEL_OVERRIDES).filter(([, v]) => v && v.url);
  if (!entries.length) return;
  const loader = new GLTFLoader();
  await Promise.all(entries.map(async ([key, cfg]) => {
    try {
      const gltf = await loader.loadAsync(cfg.url);
      gltf.scene.traverse((o) => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
      loaded[key] = { scene: gltf.scene, cfg };
    } catch (err) {
      console.warn(`[assets] Could not load model override "${key}" (${cfg.url}); using placeholder.`, err);
    }
  }));
}

// Names that gameplay looks for inside swapped models (see manifest.js).
function collectParts(root) {
  const parts = {};
  root.traverse((o) => {
    if (!o.name) return;
    const m = o.name.match(/^(window)_(\d+)$/);
    if (m) { (parts.windows ??= [])[+m[2]] = o; return; }
    parts[o.name] = o;
  });
  return parts;
}

export function makeModel(key, opts = {}) {
  const o = loaded[key];
  if (o) {
    const g = new THREE.Group();
    const inner = o.scene.clone(true);
    const { scale = 1, rotationY = 0, offset = [0, 0, 0] } = o.cfg;
    inner.scale.setScalar(scale);
    inner.rotation.y = rotationY;
    inner.position.fromArray(offset);
    g.add(inner);
    // Keep procedural helper parts that gameplay relies on but a model may lack
    // (e.g. the van's pile slots, a house's status outline).
    const fallback = builders[key]?.(opts);
    const fbParts = fallback?.userData.parts || {};
    const parts = collectParts(inner);
    if (fbParts.slots) parts.slots = fbParts.slots;
    if (!parts.body) parts.body = inner;
    if (fbParts.outline) { g.add(fbParts.outline); parts.outline = fbParts.outline; parts.outlineMat = fbParts.outlineMat; }
    g.userData.parts = parts;
    g.userData.override = true;
    return g;
  }
  const builder = builders[key];
  if (!builder) throw new Error(`No model builder for "${key}"`);
  return builder(opts);
}
