// CHAOS LAB — procedural material textures (offscreen canvas, zero files, zero network).
// Every texture is mostly near-white with subtle darker detail, so it multiplies
// with the part's existing colour and keeps the palette — the game looks richer
// (grain, brushed metal, speckle, tread) without becoming a different-looking game.
// One cached CanvasTexture per material kind; small canvases, reused everywhere.
import * as THREE from 'three';

const cache = new Map();

function canvas(size) {
  const c = document.createElement('canvas');
  c.width = c.height = size;
  return [c, c.getContext('2d')];
}

function finish(c) {
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = 4;
  return tex;
}

// Wood grain: vertical wavy streaks + a knot, on near-white.
function woodTexture() {
  const [c, g] = canvas(256);
  g.fillStyle = '#fdfbf7';
  g.fillRect(0, 0, 256, 256);
  for (let x = 0; x < 256; x += 7) {
    const a = 0.05 + Math.random() * 0.1;
    g.strokeStyle = `rgba(122, 74, 22, ${a})`;
    g.lineWidth = 1 + Math.random() * 2.5;
    g.beginPath();
    let px = x;
    g.moveTo(px, 0);
    for (let y = 0; y <= 256; y += 32) {
      px = x + Math.sin(y * 0.05 + x) * 4;
      g.lineTo(px, y);
    }
    g.stroke();
  }
  // a knot or two
  for (let i = 0; i < 2; i++) {
    const kx = 40 + Math.random() * 176, ky = 40 + Math.random() * 176;
    for (let r = 12; r > 2; r -= 3) {
      g.strokeStyle = `rgba(122, 74, 22, ${0.1 + (12 - r) * 0.008})`;
      g.lineWidth = 1.5;
      g.beginPath();
      g.ellipse(kx, ky, r * 0.7, r, 0.3, 0, Math.PI * 2);
      g.stroke();
    }
  }
  return finish(c);
}

// Brushed metal: fine horizontal streaks.
function metalTexture() {
  const [c, g] = canvas(128);
  g.fillStyle = '#fbfbfb';
  g.fillRect(0, 0, 128, 128);
  for (let i = 0; i < 220; i++) {
    const y = Math.random() * 128;
    const light = Math.random() > 0.5;
    g.strokeStyle = light ? `rgba(255,255,255,${0.25 + Math.random() * 0.3})` : `rgba(0,0,0,${0.04 + Math.random() * 0.08})`;
    g.lineWidth = 0.6 + Math.random() * 1.2;
    g.beginPath();
    g.moveTo(0, y);
    g.lineTo(128, y + (Math.random() - 0.5) * 3);
    g.stroke();
  }
  return finish(c);
}

// Concrete: speckle noise + a couple of hairline cracks.
function concreteTexture() {
  const [c, g] = canvas(128);
  g.fillStyle = '#f7f7f5';
  g.fillRect(0, 0, 128, 128);
  for (let i = 0; i < 1400; i++) {
    const v = Math.random();
    g.fillStyle = v > 0.5 ? `rgba(0,0,0,${0.03 + Math.random() * 0.09})` : `rgba(255,255,255,${0.1 + Math.random() * 0.15})`;
    g.fillRect(Math.random() * 128, Math.random() * 128, 1 + Math.random() * 2, 1 + Math.random() * 2);
  }
  for (let i = 0; i < 2; i++) {
    g.strokeStyle = 'rgba(0,0,0,0.14)';
    g.lineWidth = 1;
    g.beginPath();
    let x = Math.random() * 128, y = Math.random() * 128;
    g.moveTo(x, y);
    for (let s = 0; s < 5; s++) {
      x += (Math.random() - 0.5) * 36;
      y += (Math.random() - 0.5) * 36;
      g.lineTo(x, y);
    }
    g.stroke();
  }
  return finish(c);
}

// Rubber: diagonal tread chevrons.
function rubberTexture() {
  const [c, g] = canvas(128);
  g.fillStyle = '#e9e9e9';
  g.fillRect(0, 0, 128, 128);
  g.strokeStyle = 'rgba(0,0,0,0.28)';
  g.lineWidth = 7;
  for (let x = -64; x < 200; x += 32) {
    g.beginPath();
    g.moveTo(x, 0);
    g.lineTo(x + 32, 64);
    g.lineTo(x, 128);
    g.stroke();
  }
  return finish(c);
}

// Barrel: vertical ribs + a horizontal band, painted metal.
function barrelTexture() {
  const [c, g] = canvas(128);
  g.fillStyle = '#f4f4f4';
  g.fillRect(0, 0, 128, 128);
  for (let x = 0; x < 128; x += 16) {
    g.fillStyle = 'rgba(0,0,0,0.10)';
    g.fillRect(x, 0, 3, 128);
    g.fillStyle = 'rgba(255,255,255,0.35)';
    g.fillRect(x + 3, 0, 2, 128);
  }
  g.fillStyle = 'rgba(0,0,0,0.12)';
  g.fillRect(0, 56, 128, 10);
  return finish(c);
}

// Explosive: faint diagonal stripes (the fuse band already marks it).
function explosiveTexture() {
  const [c, g] = canvas(128);
  g.fillStyle = '#f8f8f8';
  g.fillRect(0, 0, 128, 128);
  g.strokeStyle = 'rgba(0,0,0,0.07)';
  g.lineWidth = 5;
  for (let x = -64; x < 200; x += 28) {
    g.beginPath();
    g.moveTo(x, 128);
    g.lineTo(x + 64, 0);
    g.stroke();
  }
  return finish(c);
}

// Wheel tread: chunky blocks.
function wheelTexture() {
  const [c, g] = canvas(128);
  g.fillStyle = '#d5d5d5';
  g.fillRect(0, 0, 128, 128);
  g.fillStyle = 'rgba(0,0,0,0.4)';
  for (let y = 0; y < 128; y += 16) {
    for (let x = ((y / 16) % 2) * 16; x < 128; x += 32) {
      g.fillRect(x + 2, y + 2, 28, 12);
    }
  }
  return finish(c);
}

// Motor: dark vent slats.
function motorTexture() {
  const [c, g] = canvas(128);
  g.fillStyle = '#f0f0f0';
  g.fillRect(0, 0, 128, 128);
  for (let y = 12; y < 128; y += 20) {
    g.fillStyle = 'rgba(0,0,0,0.28)';
    g.fillRect(10, y, 108, 6);
    g.fillStyle = 'rgba(255,255,255,0.4)';
    g.fillRect(10, y + 6, 108, 2);
  }
  return finish(c);
}

const BUILDERS = {
  wood: woodTexture,
  metal: metalTexture,
  concrete: concreteTexture,
  rubber: rubberTexture,
  barrel: barrelTexture,
  explosive: explosiveTexture,
  wheel: wheelTexture,
  motor: motorTexture,
};

// One shared texture per material kind (null when a kind has none).
export function getTexture(kind) {
  if (!BUILDERS[kind]) return null;
  if (!cache.has(kind)) cache.set(kind, BUILDERS[kind]());
  return cache.get(kind);
}
