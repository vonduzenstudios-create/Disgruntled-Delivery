// Procedural low-poly placeholder models. Each builder returns a THREE.Group
// (facing +Z, Y up, origin at ground level) with `userData.parts` listing the
// sub-objects gameplay animates. Replace any of these with a real model via
// src/assets/manifest.js — see assets.js for how overrides are resolved.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import {
  BRAND, vanSideTexture, boxTexture, fragileTexture, envelopeTexture,
  windowTexture, stopSignTexture, addressTexture,
} from './textures.js';

// ── shared materials / geometry helpers ─────────────────────────────────────
const matCache = new Map();
export function mat(color, opts = {}) {
  const key = color + JSON.stringify(opts);
  if (!matCache.has(key)) {
    matCache.set(key, new THREE.MeshStandardMaterial({ color, roughness: 0.75, metalness: 0.0, ...opts }));
  }
  return matCache.get(key);
}
const geoCache = new Map();
function boxGeo(w, h, d) {
  const key = `b${w},${h},${d}`;
  if (!geoCache.has(key)) geoCache.set(key, new THREE.BoxGeometry(w, h, d));
  return geoCache.get(key);
}
function box(w, h, d, material, x = 0, y = 0, z = 0, shadow = true) {
  const m = new THREE.Mesh(boxGeo(w, h, d), material);
  m.position.set(x, y, z);
  m.castShadow = shadow; m.receiveShadow = true;
  return m;
}
function cyl(rt, rb, h, material, seg = 10) {
  const m = new THREE.Mesh(new THREE.CylinderGeometry(rt, rb, h, seg), material);
  m.castShadow = true; m.receiveShadow = true;
  return m;
}
function sphere(r, material, seg = 10) {
  const m = new THREE.Mesh(new THREE.SphereGeometry(r, seg, Math.max(6, seg - 2)), material);
  m.castShadow = true;
  return m;
}
const pick = (arr) => arr[Math.floor(Math.random() * arr.length)];

// Merge many small boxes into one mesh (one draw call). Each part: [w,h,d,x,y,z,color]
const vcMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.8 });
export function mergedBoxes(parts, material = vcMat) {
  const c = new THREE.Color();
  const geos = parts.map(([w, h, d, x, y, z, color]) => {
    const g = new THREE.BoxGeometry(w, h, d);
    g.translate(x, y, z);
    c.set(color || '#ffffff');
    const n = g.attributes.position.count;
    const arr = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) { arr[i * 3] = c.r; arr[i * 3 + 1] = c.g; arr[i * 3 + 2] = c.b; }
    g.setAttribute('color', new THREE.BufferAttribute(arr, 3));
    return g;
  });
  const m = new THREE.Mesh(mergeGeometries(geos), material);
  m.castShadow = true; m.receiveShadow = true;
  return m;
}

// ── packages ────────────────────────────────────────────────────────────────
const packageMats = {};
function packageMaterial(type) {
  if (type === 'fragile') return (packageMats.fragile ??= new THREE.MeshStandardMaterial({ map: fragileTexture(), roughness: 0.9 }));
  if (type === 'envelope') return (packageMats.envelope ??= new THREE.MeshStandardMaterial({ map: envelopeTexture(), roughness: 0.6 }));
  const v = Math.floor(Math.random() * 3);
  return (packageMats['box' + v] ??= new THREE.MeshStandardMaterial({ map: boxTexture(v), roughness: 0.9 }));
}
export function packageModel({ type, size }) {
  const g = new THREE.Group();
  const m = box(size[0], size[1], size[2], packageMaterial(type));
  g.add(m);
  g.userData.parts = { mesh: m };
  return g;
}

// ── van ─────────────────────────────────────────────────────────────────────
// Faces +Z. The open sliding door is on the passenger side, which is -X here.
export function vanModel() {
  const g = new THREE.Group();
  const teal = mat(BRAND.teal);
  const tealDark = mat(BRAND.tealDark);
  const dark = mat('#1d2226');
  const body = new THREE.Group();
  g.add(body);

  body.add(box(2.3, 2.3, 4.3, teal, 0, 1.65, -0.65));            // cargo box
  body.add(box(2.2, 1.75, 1.25, teal, 0, 1.37, 2.12));            // cab
  body.add(box(2.15, 0.9, 0.7, teal, 0, 0.95, 3.07));             // hood
  body.add(box(2.35, 0.25, 0.25, dark, 0, 0.55, 3.45));           // bumper
  body.add(box(2.35, 0.25, 0.2, dark, 0, 0.55, -2.85));           // rear bumper
  body.add(box(2.32, 0.18, 5.9, tealDark, 0, 0.6, 0.25));         // skirt

  // windshield
  const glass = new THREE.MeshStandardMaterial({ color: '#9fd6ee', roughness: 0.15, metalness: 0.2, transparent: true, opacity: 0.55 });
  const ws = new THREE.Mesh(new THREE.PlaneGeometry(2.0, 0.95), glass);
  ws.position.set(0, 1.85, 2.76); ws.rotation.x = -0.35;
  body.add(ws);
  // cab side windows
  const sideWin = new THREE.Mesh(new THREE.PlaneGeometry(0.9, 0.6), glass);
  sideWin.position.set(1.105, 1.85, 2.15); sideWin.rotation.y = Math.PI / 2; body.add(sideWin);
  const sideWin2 = sideWin.clone(); sideWin2.position.x = -1.105; sideWin2.rotation.y = -Math.PI / 2; body.add(sideWin2);

  // logo panels on both sides of the cargo box
  const logoMat = new THREE.MeshStandardMaterial({ map: vanSideTexture(), roughness: 0.6 });
  const logoL = new THREE.Mesh(new THREE.PlaneGeometry(4.1, 2.05), logoMat);
  logoL.position.set(1.16, 1.65, -0.65); logoL.rotation.y = Math.PI / 2; body.add(logoL);
  // passenger side: logo only on the rear half (front half is the open door)
  const logoR = new THREE.Mesh(new THREE.PlaneGeometry(2.0, 2.05), logoMat.clone());
  logoR.material.map = vanSideTexture().clone(); logoR.material.map.needsUpdate = true;
  logoR.material.map.repeat.set(0.5, 1); logoR.material.map.offset.set(0.5, 0);
  logoR.position.set(-1.16, 1.65, -1.75); logoR.rotation.y = -Math.PI / 2; body.add(logoR);

  // open door: dark interior recess on the passenger side
  const recess = box(0.06, 1.95, 1.9, mat('#2a2116'), -1.14, 1.55, 0.55, false);
  body.add(recess);
  // the slid-open door panel sits just outside the rear half
  const doorPanel = box(0.08, 2.0, 1.85, tealDark, -1.24, 1.6, -1.55);
  body.add(doorPanel);
  // door frame trim
  body.add(box(0.1, 0.12, 2.0, mat(BRAND.yellow), -1.17, 2.58, 0.55, false));

  // roof rack
  body.add(box(2.0, 0.08, 3.8, dark, 0, 2.84, -0.7));

  // lights
  const head = mat('#fff8d0', { emissive: '#fff2a0', emissiveIntensity: 0.6 });
  body.add(box(0.35, 0.2, 0.06, head, 0.75, 1.15, 3.43, false));
  body.add(box(0.35, 0.2, 0.06, head, -0.75, 1.15, 3.43, false));
  const tail = mat('#ff3030', { emissive: '#aa0000', emissiveIntensity: 0.5 });

  // wheels
  const wheels = [];
  const tire = mat('#1a1a1a');
  for (const [x, z] of [[1.05, 2.3], [-1.05, 2.3], [1.05, -1.9], [-1.05, -1.9]]) {
    const w = cyl(0.44, 0.44, 0.36, tire, 14);
    w.rotation.z = Math.PI / 2; w.position.set(x, 0.44, z);
    const hub = cyl(0.2, 0.2, 0.38, mat('#cfd6da'), 8); hub.rotation.z = Math.PI / 2; hub.position.copy(w.position);
    g.add(w); g.add(hub); wheels.push(w);
  }

  // Slots where the visible package pile sits (local space). Order matters:
  // the last slots are removed first as the ammo runs out.
  const slots = [];
  // inside the doorway, poking out
  for (let row = 0; row < 4; row++) for (let col = 0; col < 4; col++) {
    slots.push({ x: -0.95 - Math.random() * 0.25, y: 0.75 + row * 0.47, z: -0.15 + col * 0.45, s: 0.42 + Math.random() * 0.12, parent: 'body' });
  }
  // roof stack
  for (let row = 0; row < 2; row++) for (let col = 0; col < 6; col++) {
    slots.push({ x: -0.6 + (col % 3) * 0.6 + (Math.random() - 0.5) * 0.1, y: 3.12 + row * 0.5, z: -2.0 + Math.floor(col / 3) * 0.9 + row * 0.35, s: 0.45 + Math.random() * 0.15, parent: 'body' });
  }
  // dashboard
  for (let i = 0; i < 5; i++) {
    slots.push({ x: -0.8 + i * 0.4, y: 1.55, z: 2.45, s: 0.25 + Math.random() * 0.08, parent: 'body' });
  }

  // rear barn doors (hinged at the outer edges) over a dark cargo interior.
  // They swing open when the cops are tailing so big boxes can go out the back.
  const rearInterior = box(2.1, 2.05, 0.04, mat('#2a2116'), 0, 1.6, -2.81, false);
  rearInterior.name = 'rear_interior';
  body.add(rearInterior);
  const rearDoors = [];
  for (const side of [1, -1]) {
    const pivot = new THREE.Group();
    pivot.name = side > 0 ? 'rear_door_l' : 'rear_door_r';
    pivot.position.set(side * 1.15, 1.65, -2.84);
    pivot.add(box(1.12, 2.22, 0.07, teal, -side * 0.56, 0, 0));
    pivot.add(box(0.06, 0.5, 0.04, mat(BRAND.yellow), -side * 1.02, -0.1, -0.05, false));
    pivot.add(box(0.25, 0.45, 0.04, tail, -side * 0.2, -0.25, -0.05, false));
    pivot.userData.openAngle = -side * 1.95;
    body.add(pivot);
    rearDoors.push(pivot);
  }

  g.userData.parts = { body, wheels, slots, doorPanel, rear_door_l: rearDoors[0], rear_door_r: rearDoors[1], rear_interior: rearInterior };
  return g;
}

// ── house (lot space: x along street, z away from street; front faces -Z) ──
const HOUSE_COLORS = ['#f3d9a4', '#a8d5e2', '#f6b8b8', '#c7e3a3', '#f2e6d0', '#d8c3f0', '#ffe08a', '#b8e0c8'];
const ROOF_COLORS = ['#7a3b2e', '#4f5d73', '#8a5a44', '#3e4a3d', '#9c4b3f', '#5b4a6b'];
const DOOR_COLORS = ['#c0392b', '#2c3e50', '#16a085', '#8e44ad', '#d35400', '#f1c40f'];

export function houseModel({ lot, address }) {
  const g = new THREE.Group();
  const wallMat = mat(pick(HOUSE_COLORS));
  const roofMat = mat(pick(ROOF_COLORS), { flatShading: true });
  const b = lot.body, r = lot.roof, p = lot.porch;

  const bodyMesh = box(b.x1 - b.x0, b.h, b.z1 - b.z0, wallMat, 0, b.h / 2, (b.z0 + b.z1) / 2);
  g.add(bodyMesh);

  // gable roof (triangular prism along x)
  const halfD = (r.z1 - r.z0) / 2;
  const shape = new THREE.Shape();
  shape.moveTo(-halfD, 0); shape.lineTo(halfD, 0); shape.lineTo(0, r.ridge - b.h); shape.closePath();
  const roofGeo = new THREE.ExtrudeGeometry(shape, { depth: r.x1 - r.x0, bevelEnabled: false });
  roofGeo.rotateY(Math.PI / 2);
  roofGeo.computeBoundingBox();
  const c = new THREE.Vector3(); roofGeo.boundingBox.getCenter(c);
  roofGeo.translate(-c.x, -c.y, -c.z);
  const roofMesh = new THREE.Mesh(roofGeo, roofMat);
  roofMesh.position.set(0, b.h + (r.ridge - b.h) / 2, (r.z0 + r.z1) / 2);
  roofMesh.castShadow = true; roofMesh.receiveShadow = true;
  g.add(roofMesh);

  // static details merged into one mesh (one draw call per house)
  const det = [];
  det.push([0.9, 2.2, 0.9, 3.5, b.h + 1.9, (r.z0 + r.z1) / 2 + 2, '#9b5a43']);                 // chimney
  det.push([p.x1 - p.x0, p.h, p.z1 - p.z0, 0, p.h / 2, (p.z0 + p.z1) / 2, '#d9cbb3']);       // porch
  det.push([1.8, p.h / 2, 0.5, 0, p.h / 4, p.z0 - 0.25, '#cdbfa6']);                         // step
  det.push([1.6, 0.04, p.z0 - lot.yardZ0, 0, 0.02, (p.z0 + lot.yardZ0) / 2, '#d8d2c4']);    // front path
  det.push([lot.door.w + 0.3, 0.18, 0.16, lot.door.x, p.h + lot.door.h - 0.1, b.z0 - 0.05, '#ffffff']);
  det.push([0.14, 0.14, 0.14, lot.door.x + 0.5, 1.4, b.z0 - 0.13, '#f1c40f']);               // knob
  for (const w of lot.windows) {
    det.push([w.w + 0.25, 0.14, 0.14, w.x, w.y0 - 0.07, b.z0 - 0.06, '#ffffff']);
    det.push([w.w + 0.25, 0.14, 0.14, w.x, w.y1 + 0.07, b.z0 - 0.06, '#ffffff']);
    det.push([0.4, w.y1 - w.y0, 0.08, w.x - w.w / 2 - 0.3, (w.y0 + w.y1) / 2, b.z0 - 0.05, '#34495e']);
    det.push([0.4, w.y1 - w.y0, 0.08, w.x + w.w / 2 + 0.3, (w.y0 + w.y1) / 2, b.z0 - 0.05, '#34495e']);
  }
  g.add(mergedBoxes(det));

  // door
  const door = box(lot.door.w, lot.door.h, 0.12, mat(pick(DOOR_COLORS)), lot.door.x, p.h + lot.door.h / 2 - 0.2, b.z0 - 0.04);
  g.add(door);

  // address plate
  const plate = new THREE.Mesh(new THREE.PlaneGeometry(0.7, 0.35), new THREE.MeshStandardMaterial({ map: addressTexture(address) }));
  plate.position.set(lot.door.x - 1.3, 2.3, b.z0 - 0.02); plate.rotation.y = Math.PI;
  g.add(plate);

  // windows (separate so they can shatter)
  const windows = [];
  for (const w of lot.windows) {
    const wm = new THREE.Mesh(new THREE.PlaneGeometry(w.w, w.y1 - w.y0), new THREE.MeshStandardMaterial({ map: windowTexture(), roughness: 0.2, metalness: 0.1 }));
    wm.position.set(w.x, (w.y0 + w.y1) / 2, b.z0 - 0.03);
    wm.rotation.y = Math.PI;
    g.add(wm);
    windows.push(wm);
  }

  // order-status outline: inverted hull shells around body + roof
  const outlineMat = new THREE.MeshBasicMaterial({ color: '#2ee86b', side: THREE.BackSide, transparent: true, opacity: 0.9 });
  const outline = new THREE.Group();
  const bodyShell = new THREE.Mesh(bodyMesh.geometry, outlineMat);
  bodyShell.position.copy(bodyMesh.position); bodyShell.scale.set(1.04, 1.03, 1.045);
  const roofShell = new THREE.Mesh(roofGeo, outlineMat);
  roofShell.position.copy(roofMesh.position); roofShell.scale.set(1.035, 1.08, 1.04);
  outline.add(bodyShell, roofShell);
  outline.visible = false;
  g.add(outline);

  g.userData.parts = { body: bodyMesh, roof: roofMesh, door, windows, outline, outlineMat };
  return g;
}

// floating package icon over order houses
export function orderIconModel() {
  const g = new THREE.Group();
  const m = new THREE.MeshBasicMaterial({ color: '#2ee86b' });
  const cube = new THREE.Mesh(boxGeo(1.1, 0.85, 0.9), m);
  const tape = new THREE.Mesh(boxGeo(0.3, 0.87, 0.92), new THREE.MeshBasicMaterial({ color: '#ffffff' }));
  g.add(cube, tape);
  const pin = new THREE.Mesh(new THREE.ConeGeometry(0.35, 0.7, 4), m);
  pin.rotation.x = Math.PI; pin.position.y = -0.95;
  g.add(pin);
  g.userData.parts = { mat: m };
  return g;
}

// ── yard props ──────────────────────────────────────────────────────────────
export function mailboxModel() {
  const g = new THREE.Group();
  const post = box(0.12, 1.05, 0.12, mat('#6b4a2b'), 0, 0.52, 0);
  const pivot = new THREE.Group();
  const boxMesh = box(0.42, 0.42, 0.75, mat(pick(['#2c3e50', '#7f8c8d', '#1f5f8b', '#2d3436'])), 0, 1.2, 0);
  const flag = box(0.04, 0.3, 0.1, mat('#e74c3c'), 0.24, 1.3, -0.15, false);
  pivot.add(post, boxMesh, flag);
  g.add(pivot);
  g.userData.parts = { pivot, flag };
  return g;
}

export function flowerpotModel() {
  const g = new THREE.Group();
  const pivot = new THREE.Group();
  const pot = cyl(0.32, 0.22, 0.5, mat('#c0612b'), 10);
  pot.position.y = 0.25;
  const soil = cyl(0.29, 0.29, 0.04, mat('#4a2f1b'), 10); soil.position.y = 0.49;
  const plant = sphere(0.36, mat(pick(['#2f9e44', '#3fae55', '#278a3a'])), 7);
  plant.position.y = 0.78; plant.scale.y = 0.85;
  const bloom = sphere(0.12, mat(pick(['#ff5ea8', '#ffd23f', '#ff7b39', '#c77dff'])), 6);
  bloom.position.set(0.12, 1.0, 0.1);
  pivot.add(pot, soil, plant, bloom);
  g.add(pivot);
  g.userData.parts = { pivot };
  return g;
}

export function gnomeModel() {
  const g = new THREE.Group();
  const pivot = new THREE.Group();
  const bodyM = cyl(0.16, 0.24, 0.45, mat('#2e6fd8'), 8); bodyM.position.y = 0.22;
  const head = sphere(0.15, mat('#f6c9a0'), 8); head.position.y = 0.56;
  const beard = new THREE.Mesh(new THREE.ConeGeometry(0.14, 0.3, 8), mat('#ffffff'));
  beard.position.set(0, 0.42, 0.1); beard.rotation.x = Math.PI; beard.castShadow = true;
  const hat = new THREE.Mesh(new THREE.ConeGeometry(0.17, 0.5, 8), mat('#e0302f'));
  hat.position.y = 0.88; hat.castShadow = true;
  pivot.add(bodyM, head, beard, hat);
  g.add(pivot);
  g.userData.parts = { pivot };
  return g;
}

export function trashcanModel() {
  const g = new THREE.Group();
  const pivot = new THREE.Group();
  const can = cyl(0.38, 0.33, 1.05, mat('#3d5a45'), 10); can.position.y = 0.52;
  const lid = cyl(0.41, 0.41, 0.08, mat('#2f4636'), 10); lid.position.y = 1.08;
  pivot.add(can, lid);
  g.add(pivot);
  g.userData.parts = { pivot, lid };
  return g;
}

export function flowerbedModel(len = 4) {
  const g = new THREE.Group();
  const bed = box(len, 0.18, 1.2, mat('#5a3a22'), 0, 0.09, 0, false);
  g.add(bed);
  const cols = ['#ff5ea8', '#ffd23f', '#ff7b39', '#c77dff', '#ff4d4d', '#ffffff'];
  const parts = [];
  for (let i = 0; i < Math.round(len * 3); i++) {
    const x = -len / 2 + 0.2 + Math.random() * (len - 0.4), z = -0.4 + Math.random() * 0.8;
    parts.push([0.04, 0.35, 0.04, x, 0.33, z, '#2f8a3a'], [0.16, 0.12, 0.16, x, 0.52, z, pick(cols)]);
  }
  const flowers = mergedBoxes(parts);
  flowers.castShadow = false;
  g.add(flowers);
  g.userData.parts = { flowers };
  return g;
}

export function fenceModel(len = 6) {
  const g = new THREE.Group();
  const pivot = new THREE.Group();
  const n = Math.max(2, Math.round(len / 0.45));
  const parts = [];
  for (let i = 0; i <= n; i++) parts.push([0.1, 1.0, 0.06, -len / 2 + (i / n) * len, 0.5, 0, '#fbfbf5']);
  parts.push([len, 0.09, 0.07, 0, 0.75, 0.02, '#fbfbf5'], [len, 0.09, 0.07, 0, 0.35, 0.02, '#fbfbf5']);
  pivot.add(mergedBoxes(parts));
  g.add(pivot);
  g.userData.parts = { pivot };
  return g;
}

export function treeModel() {
  const g = new THREE.Group();
  const h = 2 + Math.random() * 1.6;
  const trunk = cyl(0.22, 0.3, h, mat('#7a5230'), 7); trunk.position.y = h / 2;
  g.add(trunk);
  const leaf = mat(pick(['#3f9b3a', '#4caf50', '#2e8b57', '#5cb85c', '#6aa84f']), { flatShading: true });
  const n = 2 + Math.floor(Math.random() * 2);
  const geos = [];
  for (let i = 0; i < n; i++) {
    const ico = new THREE.IcosahedronGeometry(1.5 + Math.random() * 0.8, 0);
    ico.translate((Math.random() - 0.5) * 1.2, h + 0.6 + i * 0.9, (Math.random() - 0.5) * 1.2);
    geos.push(ico);
  }
  const crown = new THREE.Mesh(mergeGeometries(geos), leaf);
  crown.castShadow = true;
  g.add(crown);
  g.userData.parts = {};
  return g;
}

export function stopSignModel() {
  const g = new THREE.Group();
  g.add(box(0.1, 2.4, 0.1, mat('#9aa3a8'), 0, 1.2, 0));
  const sign = new THREE.Mesh(new THREE.CircleGeometry(0.42, 8), new THREE.MeshStandardMaterial({ map: stopSignTexture(), side: THREE.DoubleSide }));
  sign.position.set(0, 2.35, 0.06); sign.rotation.z = Math.PI / 8;
  g.add(sign);
  g.userData.parts = { sign };
  return g;
}

// ── cars ────────────────────────────────────────────────────────────────────
const CAR_COLORS = ['#e74c3c', '#3498db', '#f1c40f', '#ecf0f1', '#9b59b6', '#2ecc71', '#e67e22', '#34495e', '#ff7eb6'];
export function carModel({ color } = {}) {
  const g = new THREE.Group();
  const paint = mat(color || pick(CAR_COLORS), { roughness: 0.45, metalness: 0.15 });
  const body = box(1.9, 0.75, 4.2, paint, 0, 0.72, 0);
  g.add(body);
  const cabin = box(1.7, 0.7, 2.1, paint, 0, 1.45, -0.25);
  g.add(cabin);
  const glassMat = new THREE.MeshStandardMaterial({ color: '#2c4a5e', roughness: 0.1, metalness: 0.4 });
  const windshield = new THREE.Mesh(new THREE.PlaneGeometry(1.6, 0.78), glassMat.clone());
  windshield.position.set(0, 1.43, 0.86); windshield.rotation.x = -0.45;
  g.add(windshield);
  const rear = new THREE.Mesh(new THREE.PlaneGeometry(1.55, 0.6), glassMat);
  rear.position.set(0, 1.45, -1.32); rear.rotation.y = Math.PI; rear.rotation.x = -0.3;
  g.add(rear);
  for (const s of [1, -1]) {
    const sw = new THREE.Mesh(new THREE.PlaneGeometry(1.8, 0.5), glassMat);
    sw.position.set(0.86 * s, 1.47, -0.25); sw.rotation.y = (Math.PI / 2) * s;
    g.add(sw);
  }
  const tire = mat('#1a1a1a');
  for (const [x, z] of [[0.9, 1.35], [-0.9, 1.35], [0.9, -1.35], [-0.9, -1.35]]) {
    const w = cyl(0.36, 0.36, 0.3, tire, 12); w.rotation.z = Math.PI / 2; w.position.set(x, 0.36, z); g.add(w);
  }
  const headMat = new THREE.MeshStandardMaterial({ color: '#fff8d0', emissive: '#000000' });
  const tailMat = new THREE.MeshStandardMaterial({ color: '#c0392b', emissive: '#000000' });
  const lights = [];
  for (const s of [1, -1]) {
    const h = box(0.4, 0.18, 0.05, headMat, 0.6 * s, 0.85, 2.11, false); g.add(h);
    const t = box(0.4, 0.18, 0.05, tailMat, 0.6 * s, 0.85, -2.11, false); g.add(t);
  }
  lights.push(headMat, tailMat);
  g.userData.parts = { body, cabin, windshield, lights, paint };
  return g;
}

// ── police ──────────────────────────────────────────────────────────────────
// Light bar materials are per-model so each car can flash on its own phase.
function lightBar(g, y, width = 1.3) {
  const red = new THREE.MeshStandardMaterial({ color: '#ff2a2a', emissive: '#000000', roughness: 0.4 });
  const blue = new THREE.MeshStandardMaterial({ color: '#2a6bff', emissive: '#000000', roughness: 0.4 });
  const bar = new THREE.Group();
  bar.name = 'lightbar';
  bar.position.y = y;
  bar.add(box(width + 0.1, 0.08, 0.36, mat('#222222'), 0, 0, 0, false));
  bar.add(box(width / 2, 0.16, 0.3, red, -width / 4, 0.12, 0, false));
  bar.add(box(width / 2, 0.16, 0.3, blue, width / 4, 0.12, 0, false));
  bar.userData.sirens = { red, blue };
  g.add(bar);
  return bar;
}

export function copCarModel() {
  const g = carModel({ color: '#1c2531' });
  const white = mat('#f4f6f8', { roughness: 0.45, metalness: 0.15 });
  // white doors, black-and-white style
  for (const sx of [1, -1]) g.add(box(0.04, 0.6, 2.0, white, 0.965 * sx, 0.78, -0.1, false));
  g.add(box(1.92, 0.05, 1.1, white, 0, 1.1, 1.5, false)); // hood stripe
  const lightbar = lightBar(g, 1.86, 1.25);
  g.add(box(1.7, 0.32, 0.18, mat('#111111'), 0, 0.62, 2.22)); // push bar
  g.userData.parts.lightbar = lightbar;
  g.userData.parts.sirens = lightbar.userData.sirens;
  return g;
}

export function swatVanModel() {
  const g = new THREE.Group();
  const dark = mat('#2b3138', { roughness: 0.6 });
  const black = mat('#15181b');
  const body = box(2.2, 1.9, 4.6, dark, 0, 1.45, -0.2);
  g.add(body);
  const cabin = box(2.1, 1.3, 1.0, dark, 0, 1.15, 2.3);
  g.add(cabin);
  g.add(box(2.3, 0.35, 0.3, black, 0, 0.6, 2.85));
  const glass = new THREE.MeshStandardMaterial({ color: '#2c4a5e', roughness: 0.1, metalness: 0.4 });
  const windshield = new THREE.Mesh(new THREE.PlaneGeometry(1.8, 0.5), glass);
  windshield.position.set(0, 1.55, 2.81); g.add(windshield);
  g.add(box(2.22, 0.3, 3.6, mat('#d9b310'), 0, 1.75, -0.4, false)); // stripe
  for (const [x, z] of [[1.0, 1.9], [-1.0, 1.9], [1.0, -1.6], [-1.0, -1.6]]) {
    const w = cyl(0.48, 0.48, 0.38, mat('#1a1a1a'), 12); w.rotation.z = Math.PI / 2; w.position.set(x, 0.48, z); g.add(w);
  }
  const lightbar = lightBar(g, 2.45, 1.6);
  g.userData.parts = { body, cabin, windshield, lights: [], lightbar, sirens: lightbar.userData.sirens };
  return g;
}

export function spikeStripModel({ width = 3.4 } = {}) {
  const g = new THREE.Group();
  g.add(box(width, 0.06, 0.42, mat('#3b3f44'), 0, 0.03, 0, false));
  const spikeMat = mat('#c9ced3', { metalness: 0.6, roughness: 0.3 });
  const spikeGeo = new THREE.ConeGeometry(0.06, 0.22, 4);
  for (let i = 0; i < 14; i++) for (const z of [-0.12, 0.12]) {
    const sp = new THREE.Mesh(spikeGeo, spikeMat);
    sp.position.set(-width / 2 + 0.15 + (i * (width - 0.3)) / 13, 0.16, z);
    g.add(sp);
  }
  for (const sx of [1, -1]) g.add(coneModel().translateX(sx * (width / 2 + 0.5)));
  g.userData.parts = {};
  return g;
}

export function coneModel() {
  const g = new THREE.Group();
  const c = new THREE.Mesh(new THREE.ConeGeometry(0.25, 0.75, 10), mat('#ff6a00'));
  c.position.y = 0.4; c.castShadow = true; g.add(c);
  const band = new THREE.Mesh(new THREE.CylinderGeometry(0.15, 0.18, 0.12, 10), mat('#ffffff'));
  band.position.y = 0.45; g.add(band);
  g.add(box(0.55, 0.05, 0.55, mat('#ff6a00'), 0, 0.03, 0, false));
  return g;
}

export function barrierModel({ width = 2.6 } = {}) {
  const g = new THREE.Group();
  const stripes = new THREE.CanvasTexture((() => {
    const c = document.createElement('canvas'); c.width = 128; c.height = 16;
    const x = c.getContext('2d');
    for (let i = 0; i < 8; i++) { x.fillStyle = i % 2 ? '#ffffff' : '#ff5a00'; x.beginPath(); x.moveTo(i * 16 - 8, 16); x.lineTo(i * 16 + 8, 0); x.lineTo(i * 16 + 24, 0); x.lineTo(i * 16 + 8, 16); x.fill(); }
    return c;
  })());
  stripes.colorSpace = THREE.SRGBColorSpace;
  g.add(box(width, 0.3, 0.08, new THREE.MeshStandardMaterial({ map: stripes }), 0, 0.95, 0));
  for (const sx of [1, -1]) {
    const leg = box(0.08, 1.0, 0.5, mat('#e8e8e8'), sx * (width / 2 - 0.2), 0.5, 0);
    g.add(leg);
  }
  g.userData.parts = {};
  return g;
}

export function helicopterModel() {
  const g = new THREE.Group();
  const paint = mat('#1c2531');
  const white = mat('#f4f6f8');
  const cab = sphere(1.3, paint, 12); cab.scale.set(1, 0.9, 1.5); g.add(cab);
  const glass = sphere(1.05, new THREE.MeshStandardMaterial({ color: '#7fb6d8', roughness: 0.1, metalness: 0.3 }), 12);
  glass.scale.set(0.9, 0.75, 0.9); glass.position.set(0, 0.15, 0.9); g.add(glass);
  g.add(box(0.35, 0.35, 4.2, paint, 0, 0.3, -3.2));
  g.add(box(0.1, 1.0, 0.5, white, 0, 0.8, -5.2));
  for (const sx of [1, -1]) g.add(box(0.1, 0.1, 2.6, mat('#222'), sx * 0.8, -1.25, 0));
  const rotor = new THREE.Group();
  rotor.position.y = 1.35;
  rotor.add(box(9, 0.06, 0.3, mat('#222'), 0, 0, 0, false));
  rotor.add(box(0.3, 0.06, 9, mat('#222'), 0, 0, 0, false));
  g.add(rotor);
  const sirens = lightBar(g, 1.05, 0.8).userData.sirens;
  // searchlight cone (pointing down; the game aims the whole helicopter)
  const beam = new THREE.Mesh(
    new THREE.ConeGeometry(4.5, 20, 20, 1, true),
    new THREE.MeshBasicMaterial({ color: '#fff6c8', transparent: true, opacity: 0.07, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending }),
  );
  beam.position.y = -10.5;
  beam.castShadow = false;
  g.add(beam);
  g.userData.parts = { rotor, sirens, beam };
  return g;
}

// ── people ──────────────────────────────────────────────────────────────────
const SKIN = ['#f6c9a0', '#e0ac69', '#c68642', '#8d5524', '#ffdbac'];
const SHIRT = ['#ff6b6b', '#4dabf7', '#ffd43b', '#69db7c', '#da77f2', '#ff922b', '#f8f9fa', '#20c997'];
const PANTS = ['#364fc7', '#495057', '#2b8a3e', '#862e9c', '#212529', '#e8590c'];
export function pedestrianModel({ kind = 'walker' } = {}) {
  const g = new THREE.Group();
  const skin = mat(pick(SKIN));
  const shirt = mat(kind === 'jogger' ? pick(['#ff3f8e', '#00c2ff', '#b8ff3f', '#ff8a00']) : pick(SHIRT));
  const pants = mat(kind === 'jogger' ? '#222' : pick(PANTS));
  const root = new THREE.Group();        // pivot at hip height
  root.position.y = 0.9;
  g.add(root);
  const upper = new THREE.Group();
  root.add(upper);
  upper.add(box(0.5, 0.62, 0.28, shirt, 0, 0.33, 0));
  const head = new THREE.Group(); head.position.y = 0.86; upper.add(head);
  const headMesh = sphere(0.2, skin, 10); head.add(headMesh);
  const hair = sphere(0.205, mat(pick(['#2b1b0e', '#6b3e1e', '#e5c07b', '#111', '#b5651d', '#ccc'])), 10);
  hair.scale.set(1, 0.6, 1); hair.position.y = 0.08; head.add(hair);
  if (kind === 'jogger') { const band = cyl(0.21, 0.21, 0.06, mat('#fff'), 10); band.position.y = 0.06; head.add(band); }
  const mkArm = (s) => {
    const a = new THREE.Group(); a.position.set(0.32 * s, 0.6, 0);
    a.add(box(0.14, 0.58, 0.14, shirt, 0, -0.27, 0));
    const hand = sphere(0.08, skin, 6); hand.position.y = -0.6; a.add(hand);
    upper.add(a); return a;
  };
  const armL = mkArm(1), armR = mkArm(-1);
  const mkLeg = (s) => {
    const l = new THREE.Group(); l.position.set(0.13 * s, 0, 0);
    l.add(box(0.18, 0.82, 0.2, pants, 0, -0.43, 0));
    l.add(box(0.2, 0.1, 0.3, mat('#222'), 0, -0.86, 0.05));
    root.add(l); return l;
  };
  const legL = mkLeg(1), legR = mkLeg(-1);
  g.userData.parts = { root, upper, head, armL, armR, legL, legR };
  return g;
}

export function dogModel() {
  const g = new THREE.Group();
  const fur = mat(pick(['#c68642', '#2b2b2b', '#f5deb3', '#8b5a2b', '#fff']));
  const body = box(0.32, 0.3, 0.7, fur, 0, 0.42, 0); g.add(body);
  const head = box(0.26, 0.26, 0.3, fur, 0, 0.62, 0.42); g.add(head);
  const snout = box(0.14, 0.12, 0.14, mat('#333'), 0, 0.58, 0.6, false); g.add(snout);
  const tail = box(0.06, 0.06, 0.3, fur, 0, 0.58, -0.45, false); tail.rotation.x = 0.7; g.add(tail);
  const legs = [];
  for (const [x, z] of [[0.11, 0.25], [-0.11, 0.25], [0.11, -0.25], [-0.11, -0.25]]) {
    const l = box(0.08, 0.3, 0.08, fur, x, 0.15, z, false); g.add(l); legs.push(l);
  }
  g.userData.parts = { tail, legs };
  return g;
}

export function starsModel() {
  const g = new THREE.Group();
  const shape = new THREE.Shape();
  for (let i = 0; i < 10; i++) {
    const r = i % 2 ? 0.06 : 0.14, a = (i / 10) * Math.PI * 2;
    if (i === 0) shape.moveTo(Math.cos(a) * r, Math.sin(a) * r); else shape.lineTo(Math.cos(a) * r, Math.sin(a) * r);
  }
  const geo = new THREE.ShapeGeometry(shape);
  const m = new THREE.MeshBasicMaterial({ color: '#ffe14d', side: THREE.DoubleSide });
  for (let i = 0; i < 3; i++) {
    const s = new THREE.Mesh(geo, m);
    g.add(s);
  }
  g.userData.parts = {};
  return g;
}

export const builders = {
  van: vanModel,
  house: houseModel,
  packageEnvelope: packageModel,
  packageMedium: packageModel,
  packageLarge: packageModel,
  packageFragile: packageModel,
  car: carModel,
  copCar: copCarModel,
  swatVan: swatVanModel,
  spikeStrip: spikeStripModel,
  cone: coneModel,
  barrier: barrierModel,
  helicopter: helicopterModel,
  pedestrian: pedestrianModel,
  dog: dogModel,
  gnome: gnomeModel,
  mailbox: mailboxModel,
  flowerpot: flowerpotModel,
  trashcan: trashcanModel,
  flowerbed: flowerbedModel,
  fence: fenceModel,
  tree: treeModel,
  stopSign: stopSignModel,
  orderIcon: orderIconModel,
  stars: starsModel,
};
