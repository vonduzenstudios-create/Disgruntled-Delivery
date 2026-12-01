// The asset-swap layer. Gameplay code asks for models by key with makeModel()
// and never builds geometry itself. If src/assets/manifest.js points a key at
// a glTF file (or a list of variants), that model is used; otherwise the
// procedural placeholder is.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { clone as cloneSkinned } from 'three/addons/utils/SkeletonUtils.js';
import { MODEL_OVERRIDES } from './manifest.js';
import { builders as baseBuilders } from './procedural.js';
import { cityBuilders } from './cityModels.js';

const builders = { ...baseBuilders, ...cityBuilders };

// key -> { cfg, variants: [{ url, scene, size }] }
const loaded = {};

function urlsOf(cfg) {
  if (!cfg) return [];
  const u = cfg.url;
  return Array.isArray(u) ? u : u ? [u] : [];
}

export async function preloadModels() {
  const entries = Object.entries(MODEL_OVERRIDES).filter(([, cfg]) => urlsOf(cfg).length);
  if (!entries.length) return;
  const loader = new GLTFLoader();
  const cache = new Map(); // url -> Promise<gltf | null>, so shared files load once
  const load = (url) => {
    if (!cache.has(url)) {
      cache.set(url, loader.loadAsync(url).then((gltf) => {
        gltf.scene.traverse((o) => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
        return gltf;
      }).catch((err) => {
        console.warn(`[assets] Could not load model ${url}; using placeholder.`, err);
        return null;
      }));
    }
    return cache.get(url);
  };
  await Promise.all(entries.map(async ([key, cfg]) => {
    const urls = urlsOf(cfg);
    const results = await Promise.all(urls.map(load));
    const map = cfg.texture ? await loadTexture(cfg.texture) : null;
    const variants = [];
    results.forEach((gltf, i) => {
      if (!gltf) return;
      if (map) retexture(gltf.scene, map);
      const size = new THREE.Box3().setFromObject(gltf.scene).getSize(new THREE.Vector3());
      variants.push({ url: urls[i], scene: gltf.scene, size, skinned: hasSkin(gltf.scene), rest: restPose(gltf, cfg.restPose) });
    });
    if (variants.length) loaded[key] = { cfg, variants };
  }));
}

// A replacement colour map (e.g. the van recoloured in brand teal). Kenney
// models all sample one palette texture, so swapping it recolours the model.
const texCache = new Map();
function loadTexture(url) {
  if (!texCache.has(url)) {
    texCache.set(url, new THREE.TextureLoader().loadAsync(url).then((t) => {
      t.flipY = false; // glTF UV convention
      t.colorSpace = THREE.SRGBColorSpace;
      return t;
    }).catch((err) => { console.warn(`[assets] Could not load texture ${url}.`, err); return null; }));
  }
  return texCache.get(url);
}

function retexture(root, map) {
  root.traverse((o) => {
    if (!o.isMesh) return;
    const swap = (m) => {
      if (!m.map) return m;
      const c = m.clone();
      map.magFilter = m.map.magFilter; map.minFilter = m.map.minFilter;
      c.map = map;
      return c;
    };
    o.material = Array.isArray(o.material) ? o.material.map(swap) : swap(o.material);
  });
}

// First-frame rotations of a named animation clip, by node name. Used as a
// rest offset so gameplay's own part rotations start from a natural pose
// (e.g. Kenney characters are rigged in a T-pose; 'idle' has arms down).
function restPose(gltf, clipName) {
  if (!clipName) return null;
  const clip = gltf.animations.find((a) => a.name === clipName);
  if (!clip) return null;
  const rest = {};
  for (const track of clip.tracks) {
    const [node, prop] = track.name.split('.');
    if (prop !== 'quaternion') continue;
    rest[node] = new THREE.Quaternion().fromArray(track.values, 0);
  }
  return rest;
}

// Compose `rest` under the node's own rotation every time its matrix updates,
// so gameplay can keep writing plain rotation.x / .z values.
const tmpQ = new THREE.Quaternion();
function applyRestOffset(node, rest) {
  node.updateMatrix = function updateMatrixWithRest() {
    tmpQ.copy(this.quaternion).multiply(rest);
    this.matrix.compose(this.position, tmpQ, this.scale);
    this.matrixWorldNeedsUpdate = true;
  };
}

function hasSkin(root) {
  let s = false;
  root.traverse((o) => { if (o.isSkinnedMesh) s = true; });
  return s;
}

/** True when a key has either a loaded model override or a procedural builder. */
export function hasModel(key) {
  return !!loaded[key] || !!builders[key];
}

/** The loaded override for a key (or undefined): its config and variant list. */
export function modelInfo(key) {
  return loaded[key];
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

// Pick a variant: opts.variant (index or url substring) wins, then a stable
// pick from opts.seed, then random.
function pickVariant(variants, opts) {
  const v = opts.variant;
  if (typeof v === 'number') return variants[((v % variants.length) + variants.length) % variants.length];
  if (typeof v === 'string') return variants.find((x) => x.url.includes(v)) || variants[0];
  if (typeof opts.seed === 'number') return variants[Math.abs(Math.floor(opts.seed)) % variants.length];
  return variants[Math.floor(Math.random() * variants.length)];
}

export function makeModel(key, opts = {}) {
  const o = loaded[key];
  if (o) return makeFromOverride(key, o, opts);
  const builder = builders[key];
  if (!builder) throw new Error(`No model builder for "${key}"`);
  return builder(opts);
}

function makeFromOverride(key, o, opts) {
  const { cfg } = o;
  const variant = pickVariant(o.variants, opts);
  const g = new THREE.Group();
  const inner = variant.skinned ? cloneSkinned(variant.scene) : variant.scene.clone(true);

  // Scale: either a fixed factor, or fit one axis to a target size in metres.
  let scale = cfg.scale ?? 1;
  if (cfg.fit) {
    const [axis, target] = Object.entries(cfg.fit)[0];
    const sizeOnAxis = variant.size[axis];
    if (sizeOnAxis > 0) scale = target / sizeOnAxis;
  }
  const { rotationY = 0, offset = [0, 0, 0] } = cfg;
  inner.scale.setScalar(scale);
  inner.rotation.y = rotationY;
  inner.position.fromArray(offset);

  // Optional pivot group named `root` at a given height, so gameplay that bobs
  // `parts.root.position.y` (pedestrians) moves the whole model around it.
  // `body` is a wrapper the gameplay can bounce, tilt and attach things to
  // (the van's package pile) in game units, unaffected by the model's scale.
  const body = new THREE.Group();
  body.name = '__body';
  body.add(inner);
  let mount = g;
  let pivot = null;
  if (cfg.rootHeight != null) {
    pivot = new THREE.Group();
    pivot.name = '__pivot';
    pivot.position.y = cfg.rootHeight;
    inner.position.y -= cfg.rootHeight;
    g.add(pivot);
    mount = pivot;
  }
  mount.add(body);

  // Keep procedural helper parts that gameplay relies on but a model may lack
  // (e.g. the van's pile slots, a house's status outline).
  const fallback = builders[key]?.(opts);
  const fbParts = fallback?.userData.parts || {};
  const named = collectParts(inner);
  const parts = { ...named, body };

  // Map gameplay part names onto the model's own node names.
  // e.g. parts: { legL: 'leg-left', wheels: ['wheel-front-left', ...] }
  for (const [gameName, nodeName] of Object.entries(cfg.parts || {})) {
    if (Array.isArray(nodeName)) {
      const list = nodeName.map((n) => named[n]).filter(Boolean);
      if (list.length) parts[gameName] = list;
    } else if (named[nodeName]) {
      parts[gameName] = named[nodeName];
    }
  }
  if (pivot) parts.root = pivot;
  if (variant.rest) {
    for (const [name, q] of Object.entries(variant.rest)) if (named[name]) applyRestOffset(named[name], q);
  }

  if (fbParts.slots) {
    const [sx = 0, sy = 0, sz = 0] = cfg.slotOffset || [];
    parts.slots = fbParts.slots.map((s) => ({ ...s, x: s.x + sx, y: s.y + sy, z: s.z + sz }));
  }
  if (fbParts.outline) { g.add(fbParts.outline); parts.outline = fbParts.outline; parts.outlineMat = fbParts.outlineMat; }

  // Carry over named procedural parts the model doesn't provide (e.g. breakable
  // windows on a house facade), so their reactions keep working.
  for (const name of cfg.keep || []) {
    const fp = fbParts[name];
    if (!fp || parts[name]) continue;
    for (const obj of Array.isArray(fp) ? fp : [fp]) if (obj?.isObject3D) g.add(obj);
    parts[name] = fp;
  }

  g.userData.parts = parts;
  g.userData.override = true;
  g.userData.variant = variant.url;
  return g;
}
