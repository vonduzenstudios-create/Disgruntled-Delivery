// Canvas-drawn textures: the Amazone logo, package tape, cracked glass, etc.
// Swap any of these for image files by replacing the function body with a
// THREE.TextureLoader().load('...') call.
import * as THREE from 'three';

export const BRAND = {
  teal: '#0aa5a5',
  tealDark: '#067a7c',
  tealDeep: '#04484b',
  yellow: '#ffd21f',
  yellowDeep: '#f2b705',
  cardboard: '#c8955a',
  cardboardDark: '#a8763f',
};

const cache = new Map();
function cached(key, fn) {
  if (!cache.has(key)) cache.set(key, fn());
  return cache.get(key);
}

function canvasTex(w, h, draw) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  const ctx = c.getContext('2d');
  draw(ctx, w, h);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

// Lightning-bolt "z", drawn inside a box of size s (top-left at x,y).
function drawBolt(ctx, x, y, s) {
  ctx.beginPath();
  ctx.moveTo(x + s * 0.08, y + s * 0.12);
  ctx.lineTo(x + s * 0.92, y + s * 0.12);
  ctx.lineTo(x + s * 0.42, y + s * 0.5);
  ctx.lineTo(x + s * 0.72, y + s * 0.5);
  ctx.lineTo(x + s * 0.12, y + s * 0.98);
  ctx.lineTo(x + s * 0.34, y + s * 0.6);
  ctx.lineTo(x + s * 0.08, y + s * 0.6);
  ctx.lineTo(x + s * 0.46, y + s * 0.26);
  ctx.lineTo(x + s * 0.08, y + s * 0.26);
  ctx.closePath();
  ctx.fill();
}

// Draws the lowercase "amazone" wordmark with a lightning-bolt z.
// (cx, cy) is the centre of the wordmark; size is the cap height in px.
export function drawLogo(ctx, cx, cy, size, color, boltColor = color) {
  ctx.save();
  ctx.font = `900 ${size}px "Arial Black", "Helvetica Neue", Arial, sans-serif`;
  ctx.textBaseline = 'alphabetic';
  const a = ctx.measureText('ama').width;
  const b = ctx.measureText('one').width;
  const boltW = size * 0.72;
  const gap = size * 0.04;
  const total = a + gap + boltW + gap + b;
  let x = cx - total / 2;
  const base = cy + size * 0.36;
  ctx.fillStyle = color;
  ctx.fillText('ama', x, base);
  x += a + gap;
  ctx.fillStyle = boltColor;
  drawBolt(ctx, x, base - size * 0.78, boltW);
  x += boltW + gap;
  ctx.fillStyle = color;
  ctx.fillText('one', x, base);
  ctx.restore();
}

export function vanSideTexture() {
  return cached('vanSide', () => canvasTex(1024, 512, (ctx, w, h) => {
    ctx.fillStyle = BRAND.teal; ctx.fillRect(0, 0, w, h);
    // speed stripes
    ctx.fillStyle = BRAND.yellow;
    ctx.fillRect(0, h * 0.78, w, h * 0.06);
    ctx.fillStyle = BRAND.tealDark;
    ctx.fillRect(0, h * 0.86, w, h * 0.14);
    drawLogo(ctx, w * 0.5, h * 0.38, 150, '#ffffff', BRAND.yellow);
    ctx.fillStyle = BRAND.yellow;
    ctx.font = 'italic 700 46px Arial, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('Welcome to the Zone.', w * 0.5, h * 0.64);
  }));
}

export function boxTexture(variant = 0) {
  return cached('box' + variant, () => canvasTex(256, 256, (ctx, w, h) => {
    const tones = ['#c8955a', '#d2a26a', '#b98549'];
    ctx.fillStyle = tones[variant % tones.length]; ctx.fillRect(0, 0, w, h);
    // cardboard grain
    ctx.globalAlpha = 0.08; ctx.fillStyle = '#5a3a14';
    for (let i = 0; i < 40; i++) ctx.fillRect(0, Math.random() * h, w, 1 + Math.random() * 2);
    ctx.globalAlpha = 1;
    // tape
    ctx.fillStyle = BRAND.yellow; ctx.fillRect(w * 0.36, 0, w * 0.28, h);
    ctx.fillStyle = 'rgba(255,255,255,0.25)'; ctx.fillRect(w * 0.36, 0, w * 0.04, h);
    ctx.save();
    ctx.translate(w / 2, h / 2); ctx.rotate(-Math.PI / 2);
    drawLogo(ctx, 0, 0, 30, BRAND.tealDeep, BRAND.teal);
    ctx.restore();
    // edge darkening
    ctx.strokeStyle = 'rgba(80,50,20,0.35)'; ctx.lineWidth = 6; ctx.strokeRect(0, 0, w, h);
  }));
}

export function fragileTexture() {
  return cached('fragile', () => canvasTex(256, 256, (ctx, w, h) => {
    ctx.fillStyle = '#d6aa72'; ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = '#d8262b'; ctx.fillRect(0, h * 0.38, w, h * 0.24);
    ctx.fillStyle = '#fff';
    ctx.font = '900 42px Arial Black, Arial, sans-serif'; ctx.textAlign = 'center';
    ctx.fillText('FRAGILE', w / 2, h * 0.56);
    // wine glass icon
    ctx.strokeStyle = '#d8262b'; ctx.lineWidth = 7;
    ctx.beginPath(); ctx.moveTo(w * 0.42, h * 0.08); ctx.lineTo(w * 0.58, h * 0.08);
    ctx.quadraticCurveTo(w * 0.6, h * 0.26, w * 0.5, h * 0.28);
    ctx.quadraticCurveTo(w * 0.4, h * 0.26, w * 0.42, h * 0.08); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(w * 0.5, h * 0.28); ctx.lineTo(w * 0.5, h * 0.34);
    ctx.moveTo(w * 0.44, h * 0.35); ctx.lineTo(w * 0.56, h * 0.35); ctx.stroke();
    drawLogo(ctx, w / 2, h * 0.82, 28, BRAND.tealDeep, BRAND.teal);
    ctx.strokeStyle = 'rgba(80,50,20,0.35)'; ctx.lineWidth = 6; ctx.strokeRect(0, 0, w, h);
  }));
}

export function envelopeTexture() {
  return cached('envelope', () => canvasTex(256, 192, (ctx, w, h) => {
    ctx.fillStyle = '#f4e7b8'; ctx.fillRect(0, 0, w, h);
    // bubble padding hint
    ctx.fillStyle = 'rgba(255,255,255,0.35)';
    for (let y = 8; y < h; y += 16) for (let x = (y / 16) % 2 ? 8 : 0; x < w; x += 16) {
      ctx.beginPath(); ctx.arc(x, y, 4, 0, Math.PI * 2); ctx.fill();
    }
    ctx.fillStyle = BRAND.teal; ctx.fillRect(0, h * 0.72, w, h * 0.28);
    drawLogo(ctx, w / 2, h * 0.86, 26, '#fff', BRAND.yellow);
    ctx.fillStyle = '#fff'; ctx.fillRect(w * 0.08, h * 0.12, w * 0.45, h * 0.3);
    ctx.fillStyle = '#333';
    for (let i = 0; i < 4; i++) ctx.fillRect(w * 0.11, h * (0.16 + i * 0.06), w * (0.38 - i * 0.05), 4);
  }));
}

export function windowTexture() {
  return cached('window', () => canvasTex(128, 128, (ctx, w, h) => {
    const g = ctx.createLinearGradient(0, 0, w, h);
    g.addColorStop(0, '#bfe9ff'); g.addColorStop(0.5, '#7fc4ea'); g.addColorStop(1, '#4c93c2');
    ctx.fillStyle = g; ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = 'rgba(255,255,255,0.55)';
    ctx.beginPath(); ctx.moveTo(10, 60); ctx.lineTo(60, 10); ctx.lineTo(75, 10); ctx.lineTo(10, 75); ctx.fill();
    ctx.fillStyle = '#ffffff'; ctx.fillRect(w / 2 - 3, 0, 6, h); ctx.fillRect(0, h / 2 - 3, w, 6);
  }));
}

export function brokenWindowTexture() {
  return cached('windowBroken', () => canvasTex(128, 128, (ctx, w, h) => {
    ctx.fillStyle = '#1c2530'; ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = 'rgba(150,210,240,0.85)';
    const shard = (pts) => { ctx.beginPath(); ctx.moveTo(pts[0], pts[1]); for (let i = 2; i < pts.length; i += 2) ctx.lineTo(pts[i], pts[i + 1]); ctx.fill(); };
    shard([0, 0, 50, 0, 20, 30, 0, 45]);
    shard([128, 0, 128, 60, 100, 20, 80, 0]);
    shard([0, 128, 0, 80, 30, 110, 55, 128]);
    shard([128, 128, 90, 128, 110, 95, 128, 70]);
    ctx.fillStyle = '#ffffff'; ctx.fillRect(0, 0, w, 5); ctx.fillRect(0, h - 5, w, 5);
    ctx.fillRect(0, 0, 5, h); ctx.fillRect(w - 5, 0, 5, h);
  }));
}

export function crackedWindshieldTexture() {
  return cached('crack', () => canvasTex(256, 128, (ctx, w, h) => {
    ctx.fillStyle = '#2c4a5e'; ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = 'rgba(240,250,255,0.95)'; ctx.lineWidth = 2;
    const cx = w * (0.35 + Math.random() * 0.3), cy = h * 0.45;
    for (let i = 0; i < 14; i++) {
      const a = (i / 14) * Math.PI * 2 + Math.random() * 0.3;
      let x = cx, y = cy;
      ctx.beginPath(); ctx.moveTo(x, y);
      for (let k = 0; k < 4; k++) {
        x += Math.cos(a + (Math.random() - 0.5) * 0.6) * (18 + Math.random() * 20);
        y += Math.sin(a + (Math.random() - 0.5) * 0.6) * (10 + Math.random() * 12);
        ctx.lineTo(x, y);
      }
      ctx.stroke();
    }
    for (let r = 10; r < 50; r += 14) {
      ctx.beginPath(); ctx.ellipse(cx, cy, r * 1.6, r * 0.9, 0, 0, Math.PI * 2); ctx.stroke();
    }
  }));
}

export function stopSignTexture() {
  return cached('stop', () => canvasTex(128, 128, (ctx, w, h) => {
    ctx.fillStyle = '#d81e27';
    ctx.beginPath();
    for (let i = 0; i < 8; i++) {
      const a = Math.PI / 8 + (i * Math.PI) / 4;
      ctx.lineTo(w / 2 + Math.cos(a) * 62, h / 2 + Math.sin(a) * 62);
    }
    ctx.fill();
    ctx.strokeStyle = '#fff'; ctx.lineWidth = 5; ctx.stroke();
    ctx.fillStyle = '#fff'; ctx.font = '900 36px Arial, sans-serif'; ctx.textAlign = 'center';
    ctx.fillText('STOP', w / 2, h / 2 + 13);
  }));
}

export function streetSignTexture(text) {
  return cached('street' + text, () => canvasTex(256, 64, (ctx, w, h) => {
    ctx.fillStyle = '#1b7a3a'; ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = '#fff'; ctx.lineWidth = 4; ctx.strokeRect(4, 4, w - 8, h - 8);
    ctx.fillStyle = '#fff'; ctx.font = '700 32px Arial, sans-serif'; ctx.textAlign = 'center';
    ctx.fillText(text, w / 2, h / 2 + 11);
  }));
}

export function addressTexture(num) {
  return canvasTex(128, 64, (ctx, w, h) => {
    ctx.fillStyle = '#2b2b2b'; ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = '#f5e6c4'; ctx.font = '700 40px Georgia, serif'; ctx.textAlign = 'center';
    ctx.fillText(String(num), w / 2, h / 2 + 14);
  });
}

export function skyTexture() {
  return cached('sky', () => {
    const t = canvasTex(4, 256, (ctx, w, h) => {
      const g = ctx.createLinearGradient(0, 0, 0, h);
      g.addColorStop(0, '#5aa6e0');
      g.addColorStop(0.45, '#9fd0ef');
      g.addColorStop(0.72, '#ffd9a8');
      g.addColorStop(0.85, '#ffb27a');
      g.addColorStop(1, '#f59a6c');
      ctx.fillStyle = g; ctx.fillRect(0, 0, w, h);
    });
    return t;
  });
}

export function grassTexture() {
  return cached('grass', () => {
    const t = canvasTex(256, 256, (ctx, w, h) => {
      ctx.fillStyle = '#6dbb47'; ctx.fillRect(0, 0, w, h);
      for (let i = 0; i < 1400; i++) {
        ctx.fillStyle = Math.random() < 0.5 ? 'rgba(80,150,50,0.5)' : 'rgba(140,210,90,0.45)';
        ctx.fillRect(Math.random() * w, Math.random() * h, 2, 3 + Math.random() * 3);
      }
    });
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    return t;
  });
}
