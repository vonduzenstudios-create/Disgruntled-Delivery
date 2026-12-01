// Procedural placeholders for the bigger world: downtown shops and apartment
// blocks (delivery targets), skyline towers, traffic lights, street furniture
// that breaks, lamps, boats and bridge towers. Same rules as procedural.js:
// each builder returns a THREE.Group facing +Z, Y up, origin at ground level,
// with `userData.parts` for anything gameplay animates. Any of these can be
// swapped for a real model through src/assets/manifest.js.
import * as THREE from 'three';
import { mat, mergedBoxes } from './procedural.js';
import { windowTexture } from './textures.js';

const pick = (arr) => arr[Math.floor(Math.random() * arr.length)];

function box(w, h, d, material, x = 0, y = 0, z = 0, shadow = true) {
  const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), material);
  m.position.set(x, y, z);
  m.castShadow = shadow; m.receiveShadow = true;
  return m;
}
function cyl(rt, rb, h, material, seg = 10) {
  const m = new THREE.Mesh(new THREE.CylinderGeometry(rt, rb, h, seg), material);
  m.castShadow = true; m.receiveShadow = true;
  return m;
}

// ── canvas textures ─────────────────────────────────────────────────────────
const texCache = new Map();
function canvasTex(key, w, h, draw, repeat = false) {
  if (key && texCache.has(key)) return texCache.get(key);
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping;
  if (key) texCache.set(key, t);
  return t;
}

// One tile = one window bay of an office or apartment floor (4m x 3.5m).
function facadeTexture(style) {
  return canvasTex('facade' + style, 64, 64, (ctx, w, h) => {
    ctx.fillStyle = '#ffffff'; ctx.fillRect(0, 0, w, h);
    if (style === 'office') {
      const g = ctx.createLinearGradient(0, 0, w, h);
      g.addColorStop(0, '#9fd2ee'); g.addColorStop(1, '#4b86ad');
      ctx.fillStyle = g; ctx.fillRect(4, 6, w - 8, h - 12);
      ctx.fillStyle = 'rgba(255,255,255,0.35)'; ctx.fillRect(4, 6, 14, h - 12);
    } else {
      ctx.fillStyle = '#e9e2d6'; ctx.fillRect(16, 10, 32, 6);
      const lit = Math.random() < 0.3;
      ctx.fillStyle = lit ? '#ffe7a8' : '#5f8fb0'; ctx.fillRect(18, 16, 28, 36);
      ctx.fillStyle = 'rgba(255,255,255,0.4)'; ctx.fillRect(18, 16, 8, 36);
      ctx.fillStyle = '#e9e2d6'; ctx.fillRect(14, 52, 36, 5);
    }
  }, true);
}

function storefrontTexture() {
  return canvasTex('storefront', 128, 64, (ctx, w, h) => {
    const g = ctx.createLinearGradient(0, 0, 0, h);
    g.addColorStop(0, '#cfeefc'); g.addColorStop(1, '#6aa7cc');
    ctx.fillStyle = g; ctx.fillRect(0, 0, w, h);
    // goods on display
    const cols = ['#ff6b6b', '#ffd43b', '#69db7c', '#4dabf7', '#da77f2', '#ff922b'];
    for (let i = 0; i < 9; i++) {
      ctx.fillStyle = pick(cols);
      const bw = 6 + Math.random() * 8, bh = 8 + Math.random() * 16;
      ctx.fillRect(6 + i * 13, h - 8 - bh, bw, bh);
    }
    ctx.fillStyle = '#5a4632'; ctx.fillRect(0, h - 8, w, 8);
    ctx.fillStyle = 'rgba(255,255,255,0.5)';
    ctx.beginPath(); ctx.moveTo(14, 0); ctx.lineTo(34, 0); ctx.lineTo(6, h); ctx.lineTo(-14, h); ctx.fill();
  });
}

function awningTexture(color) {
  return canvasTex('awning' + color, 64, 16, (ctx, w, h) => {
    for (let i = 0; i < 8; i++) { ctx.fillStyle = i % 2 ? '#ffffff' : color; ctx.fillRect(i * 8, 0, 8, h); }
  });
}

const SHOP_NAMES = [
  'BEAN THERE', 'DONUT DISTURB', 'THAI TANIC', 'PANE & SIMPLE', 'LETTUCE EAT', 'CURL UP & DYE',
  'BREWS BROTHERS', 'WOK THIS WAY', 'NACHO AVERAGE', 'SEW WHAT', 'CENTRAL PERKS', 'BOOK NOOK',
  'SOLE MATES', 'JUICE BOX', 'PLANT DADDY', 'GYRO HERO', 'DOUGH NUTS', 'PAWN STAR', 'FRAME GAME',
];
function signTexture(text, bg) {
  return canvasTex(null, 256, 48, (ctx, w, h) => {
    ctx.fillStyle = bg; ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = '#fffbe8'; ctx.font = '900 28px Arial, sans-serif'; ctx.textAlign = 'center';
    ctx.fillText(text, w / 2, h / 2 + 10);
  });
}

// Scales a BoxGeometry's UVs so a repeating facade texture keeps one window
// bay per `tileW` x `tileH` metres on every face.
function tiledBox(w, h, d, tileW = 4, tileH = 3.5) {
  const g = new THREE.BoxGeometry(w, h, d);
  const uv = g.attributes.uv;
  // face order: +x, -x, +y, -y, +z, -z (4 verts each)
  const dims = [[d, h], [d, h], [w, d], [w, d], [w, h], [w, h]];
  for (let f = 0; f < 6; f++) {
    const [fu, fv] = dims[f];
    for (let i = 0; i < 4; i++) {
      const k = f * 4 + i;
      uv.setXY(k, uv.getX(k) * Math.max(1, Math.round(fu / tileW)), uv.getY(k) * Math.max(1, Math.round(fv / tileH)));
    }
  }
  return g;
}

// ── downtown target buildings ───────────────────────────────────────────────
const SHOP_WALLS = ['#c96f53', '#e3b778', '#8fb9a8', '#d9d2c5', '#b56b6b', '#9aa9c4', '#e8c3a0', '#7f8c8d'];
const AWNINGS = ['#e74c3c', '#16a085', '#2980b9', '#f39c12', '#8e44ad', '#27ae60'];

// lot-space model, street toward -Z (same convention as the house).
// parts: window_0, window_1, door
export function shopModel({ lot, kind = 'shop' }) {
  const g = new THREE.Group();
  const b = lot.body, p = lot.porch;
  const w = b.x1 - b.x0, d = b.z1 - b.z0;
  const apartment = kind === 'apartment';
  const wallMat = mat(apartment ? pick(['#a5573f', '#8c4a3a', '#b9795c', '#c8b49a']) : pick(SHOP_WALLS));
  const bodyMesh = box(w, b.h, d, wallMat, (b.x0 + b.x1) / 2, b.h / 2, (b.z0 + b.z1) / 2);
  g.add(bodyMesh);

  // upper floors: a repeating window grid on the front and sides
  const upper = b.h - 4.2;
  if (upper > 1.5) {
    const tex = facadeTexture(apartment ? 'apartment' : 'shop');
    const fm = new THREE.MeshStandardMaterial({ map: tex, color: wallMat.color, roughness: 0.8 });
    const geo = new THREE.PlaneGeometry(w - 0.6, upper - 0.6);
    const uv = geo.attributes.uv;
    for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * Math.max(1, Math.round(w / 4)), uv.getY(i) * Math.max(1, Math.round(upper / 3.5)));
    const front = new THREE.Mesh(geo, fm);
    front.position.set(0, 4.2 + upper / 2 - 0.2, b.z0 - 0.03); front.rotation.y = Math.PI;
    g.add(front);
  }

  const det = [];
  // parapet
  det.push([w + 0.3, 0.7, 0.3, 0, b.h + 0.35, b.z0, '#e6e0d4'], [w + 0.3, 0.7, 0.3, 0, b.h + 0.35, b.z1, '#e6e0d4']);
  det.push([0.3, 0.7, d, b.x0, b.h + 0.35, (b.z0 + b.z1) / 2, '#e6e0d4'], [0.3, 0.7, d, b.x1, b.h + 0.35, (b.z0 + b.z1) / 2, '#e6e0d4']);
  // rooftop clutter
  det.push([2.2, 1.2, 1.8, (Math.random() - 0.5) * w * 0.5, b.h + 0.6, b.z0 + d * 0.6, '#b8bdc2']);
  // storefront band and doorstep
  det.push([w + 0.1, 0.5, 0.25, 0, 3.75, b.z0 - 0.1, apartment ? '#d7cbb6' : '#2d2d2d']);
  det.push([p.x1 - p.x0, p.h, p.z1 - p.z0, 0, p.h / 2, (p.z0 + p.z1) / 2, '#cfc8bb']);
  // window frames
  for (const win of lot.windows) {
    det.push([win.w + 0.3, 0.18, 0.18, win.x, win.y0 - 0.09, b.z0 - 0.08, '#30363b']);
    det.push([win.w + 0.3, 0.18, 0.18, win.x, win.y1 + 0.09, b.z0 - 0.08, '#30363b']);
    det.push([0.18, win.y1 - win.y0, 0.18, win.x - win.w / 2 - 0.1, (win.y0 + win.y1) / 2, b.z0 - 0.08, '#30363b']);
    det.push([0.18, win.y1 - win.y0, 0.18, win.x + win.w / 2 + 0.1, (win.y0 + win.y1) / 2, b.z0 - 0.08, '#30363b']);
  }
  if (apartment) {
    // fire escape zig-zag on the front
    for (let y = 5.5; y < b.h - 1; y += 3.5) {
      det.push([4.2, 0.12, 1.2, -w * 0.25, y, b.z0 - 0.6, '#2b2b2b']);
      det.push([4.2, 0.9, 0.05, -w * 0.25, y + 0.45, b.z0 - 1.2, '#2b2b2b']);
    }
    det.push([2.8, 0.15, 1.6, 0, 3.2, b.z0 - 0.8, '#2c3e50']); // entrance canopy
  }
  if (b.h > 12) det.push([1.6, 2.6, 1.6, w * 0.25, b.h + 1.3, b.z0 + d * 0.4, '#8b6a4a']); // water tank
  g.add(mergedBoxes(det));

  // door
  const door = box(lot.door.w, lot.door.h, 0.12, mat(apartment ? '#5b3a29' : '#3d4b55'), lot.door.x, p.h + lot.door.h / 2, b.z0 - 0.04);
  g.add(door);

  // storefront windows (separate so they can shatter)
  const windows = [];
  const glass = apartment ? windowTexture() : storefrontTexture();
  for (const win of lot.windows) {
    const wm = new THREE.Mesh(new THREE.PlaneGeometry(win.w, win.y1 - win.y0), new THREE.MeshStandardMaterial({ map: glass, roughness: 0.2, metalness: 0.1 }));
    wm.position.set(win.x, (win.y0 + win.y1) / 2, b.z0 - 0.03);
    wm.rotation.y = Math.PI;
    g.add(wm);
    windows.push(wm);
  }

  if (!apartment) {
    // striped awnings and a shop sign
    const aw = new THREE.MeshStandardMaterial({ map: awningTexture(pick(AWNINGS)), roughness: 0.9 });
    for (const win of lot.windows) {
      const a = box(win.w + 0.6, 0.08, 1.4, aw, win.x, 3.3, b.z0 - 0.7);
      a.rotation.x = -0.35;
      g.add(a);
    }
    const sign = new THREE.Mesh(new THREE.PlaneGeometry(Math.min(w - 2, 9), 1.5), new THREE.MeshStandardMaterial({ map: signTexture(pick(SHOP_NAMES), pick(['#1d3557', '#2d6a4f', '#6a040f', '#3c096c', '#14213d'])) }));
    sign.position.set(0, 4.6, b.z0 - 0.05); sign.rotation.y = Math.PI;
    g.add(sign);
  }

  const outlineMat = new THREE.MeshBasicMaterial({ color: '#2ee86b', side: THREE.BackSide, transparent: true, opacity: 0.9 });
  const outline = new THREE.Mesh(bodyMesh.geometry, outlineMat);
  outline.position.copy(bodyMesh.position);
  outline.scale.set(1 + 0.6 / w, 1 + 0.5 / b.h, 1 + 0.6 / d);
  outline.visible = false;
  g.add(outline);

  g.userData.parts = { body: bodyMesh, door, windows, outline, outlineMat };
  return g;
}
export const apartmentModel = (opts) => shopModel({ ...opts, kind: 'apartment' });

// ── skyline ─────────────────────────────────────────────────────────────────
const TOWER_TINTS = ['#ffffff', '#dfe8f0', '#f3e3cf', '#cfd8dc', '#e8d6d0'];
const towerMats = {};
export function towerModel({ w = 20, d = 20, h = 40, style } = {}) {
  const g = new THREE.Group();
  style ??= h > 30 ? 'office' : 'apartment';
  const tint = pick(TOWER_TINTS);
  const m = (towerMats[style + tint] ??= new THREE.MeshStandardMaterial({ map: facadeTexture(style), color: tint, roughness: 0.6, metalness: style === 'office' ? 0.15 : 0 }));
  const body = new THREE.Mesh(tiledBox(w, h, d), m);
  body.position.y = h / 2;
  body.castShadow = true; body.receiveShadow = true;
  g.add(body);
  const top = [];
  top.push([w * 0.5, 2.5, d * 0.5, 0, h + 1.25, 0, '#9ea7ad']);
  if (h > 45 && Math.random() < 0.6) top.push([0.4, 8, 0.4, w * 0.15, h + 6.5, 0, '#c0392b']);
  g.add(mergedBoxes(top));
  g.userData.parts = { body };
  return g;
}

// ── street furniture ────────────────────────────────────────────────────────
// Traffic light on the right-hand curb; the arm reaches over the lanes (-X).
export function trafficLightModel() {
  const g = new THREE.Group();
  const pole = mat('#3b4045');
  g.add(box(0.22, 5.6, 0.22, pole, 0, 2.8, 0));
  g.add(box(7.5, 0.18, 0.18, pole, -3.75, 5.4, 0));
  const head = new THREE.Group();
  const lamps = [];
  for (const x of [-4.2, -7.4]) {
    head.add(box(0.5, 1.4, 0.4, mat('#202326'), x, 4.85, 0));
    for (let i = 0; i < 3; i++) {
      const lm = new THREE.MeshStandardMaterial({ color: ['#ff3b30', '#ffcc00', '#34c759'][i], emissive: i === 0 ? '#ff2010' : '#000000', emissiveIntensity: 1.2 });
      const l = new THREE.Mesh(new THREE.CircleGeometry(0.16, 10), lm);
      l.position.set(x, 5.3 - i * 0.42, 0.21);
      head.add(l);
      lamps.push(lm);
    }
  }
  g.add(head);
  g.userData.parts = { sign: head, lamps };
  return g;
}

export function newsBoxModel() {
  const g = new THREE.Group();
  const pivot = new THREE.Group();
  const c = pick(['#1e6fd9', '#d62828', '#f4a261', '#2a9d8f']);
  pivot.add(mergedBoxes([
    [0.55, 0.85, 0.5, 0, 0.75, 0, c],
    [0.45, 0.35, 0.02, 0, 0.9, 0.26, '#dfe9f0'],
    [0.08, 0.35, 0.08, -0.2, 0.17, 0, '#555'], [0.08, 0.35, 0.08, 0.2, 0.17, 0, '#555'],
  ]));
  g.add(pivot);
  g.userData.parts = { pivot };
  return g;
}

export function sandwichBoardModel() {
  const g = new THREE.Group();
  const pivot = new THREE.Group();
  const a = box(0.7, 1.0, 0.05, mat('#2b2b2b'), 0, 0.5, 0.18); a.rotation.x = -0.25;
  const b = box(0.7, 1.0, 0.05, mat('#2b2b2b'), 0, 0.5, -0.18); b.rotation.x = 0.25;
  const chalk = box(0.55, 0.12, 0.02, mat('#f5f5f5'), 0, 0.7, 0.32, false); chalk.rotation.x = -0.25;
  pivot.add(a, b, chalk);
  g.add(pivot);
  g.userData.parts = { pivot };
  return g;
}

export function cafeTableModel() {
  const g = new THREE.Group();
  const pivot = new THREE.Group();
  const umbrellaC = pick(AWNINGS);
  pivot.add(mergedBoxes([
    [0.9, 0.06, 0.9, 0, 0.75, 0, '#f2f2f2'],
    [0.08, 0.75, 0.08, 0, 0.375, 0, '#555'],
    [0.45, 0.06, 0.45, 0.85, 0.45, 0, '#6d4c41'], [0.06, 0.5, 0.45, 1.05, 0.7, 0, '#6d4c41'],
    [0.45, 0.06, 0.45, -0.85, 0.45, 0, '#6d4c41'], [0.06, 0.5, 0.45, -1.05, 0.7, 0, '#6d4c41'],
    [0.05, 1.7, 0.05, 0, 1.6, 0, '#ddd'],
  ]));
  const umb = new THREE.Mesh(new THREE.ConeGeometry(1.3, 0.55, 8), mat(umbrellaC, { flatShading: true }));
  umb.position.y = 2.4; umb.castShadow = true;
  pivot.add(umb);
  g.add(pivot);
  g.userData.parts = { pivot };
  return g;
}

export function planterModel() {
  const g = new THREE.Group();
  const pivot = new THREE.Group();
  pivot.add(box(0.9, 0.7, 0.9, mat('#b7b2a8'), 0, 0.35, 0));
  const bush = new THREE.Mesh(new THREE.IcosahedronGeometry(0.62, 0), mat(pick(['#3f9b3a', '#2e8b57', '#6aa84f']), { flatShading: true }));
  bush.position.y = 1.05; bush.castShadow = true;
  pivot.add(bush);
  g.add(pivot);
  g.userData.parts = { pivot };
  return g;
}

export function streetLampModel() {
  const g = new THREE.Group();
  g.add(mergedBoxes([
    [0.16, 6, 0.16, 0, 3, 0, '#3b4045'],
    [1.6, 0.12, 0.12, -0.8, 6, 0, '#3b4045'],
    [0.6, 0.18, 0.35, -1.5, 5.9, 0, '#fff3c4'],
  ]));
  g.userData.parts = {};
  return g;
}

export function boatModel() {
  const g = new THREE.Group();
  const hull = pick(['#ffffff', '#e63946', '#1d3557', '#f1c40f']);
  g.add(mergedBoxes([
    [3, 1.1, 9, 0, 0.55, 0, hull],
    [2.2, 0.15, 8, 0, 1.15, 0, '#c8a97e'],
    [2, 1.4, 2.6, 0, 1.9, -1.2, '#f5f5f5'],
    [1.6, 0.5, 1.6, 0, 0.6, 4.6, hull],
  ]));
  g.userData.parts = {};
  return g;
}

// A suspension-bridge tower: two legs and a crossbeam spanning `span` metres.
export function bridgeTowerModel({ span = 22, h = 28 } = {}) {
  const g = new THREE.Group();
  g.add(mergedBoxes([
    [1.6, h, 1.6, -span / 2, h / 2 - 6, 0, '#c0392b'],
    [1.6, h, 1.6, span / 2, h / 2 - 6, 0, '#c0392b'],
    [span + 1.6, 1.4, 1.4, 0, h - 7, 0, '#c0392b'],
    [span + 1.6, 1.0, 1.2, 0, h * 0.55 - 6, 0, '#c0392b'],
  ]));
  g.userData.parts = {};
  return g;
}

export const cityBuilders = {
  shop: shopModel,
  apartment: apartmentModel,
  tower: towerModel,
  trafficLight: trafficLightModel,
  newsBox: newsBoxModel,
  sandwichBoard: sandwichBoardModel,
  cafeTable: cafeTableModel,
  planter: planterModel,
  streetLamp: streetLampModel,
  boat: boatModel,
  bridgeTower: bridgeTowerModel,
};
