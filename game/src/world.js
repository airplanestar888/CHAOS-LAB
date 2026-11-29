// CHAOS LAB — 3D lab environment (three.js): floor, walls, props, lighting.
import * as THREE from 'three';
import { getTexture } from './textures.js';

export const LAB = { half: 14, wallH: 9, floorY: 0 };

// Procedural floor texture: dark steel + 1 m grid + 5 m bold lines + metre numbers.
function floorTexture() {
  const c = document.createElement('canvas');
  c.width = c.height = 1024;
  const g = c.getContext('2d');
  g.fillStyle = '#23262b';
  g.fillRect(0, 0, 1024, 1024);
  // subtle plate noise
  for (let i = 0; i < 2600; i++) {
    g.fillStyle = `rgba(255,255,255,${Math.random() * 0.03})`;
    g.fillRect(Math.random() * 1024, Math.random() * 1024, 2, 2);
  }
  const px = 1024 / 28; // 28 m across the texture
  g.strokeStyle = 'rgba(255,255,255,0.10)';
  g.lineWidth = 1;
  for (let i = 0; i <= 28; i++) {
    g.beginPath(); g.moveTo(i * px, 0); g.lineTo(i * px, 1024); g.stroke();
    g.beginPath(); g.moveTo(0, i * px); g.lineTo(1024, i * px); g.stroke();
  }
  g.strokeStyle = 'rgba(255,122,26,0.55)';
  g.lineWidth = 3;
  for (let i = 0; i <= 28; i += 5) {
    g.beginPath(); g.moveTo(i * px, 0); g.lineTo(i * px, 1024); g.stroke();
    g.beginPath(); g.moveTo(0, i * px); g.lineTo(1024, i * px); g.stroke();
  }
  g.fillStyle = 'rgba(255,255,255,0.35)';
  g.font = 'bold 20px system-ui, sans-serif';
  for (let m = 0; m <= 25; m += 5) {
    g.fillText(`${m}m`, 8 + m * px, 24);
    g.fillText(`${m}m`, 8, 24 + m * px);
  }
  // centre drop-zone ring
  g.strokeStyle = 'rgba(255,122,26,0.9)';
  g.lineWidth = 5;
  g.beginPath(); g.arc(512, 512, 54, 0, Math.PI * 2); g.stroke();
  g.fillStyle = 'rgba(255,122,26,0.85)';
  g.font = 'bold 22px system-ui, sans-serif';
  g.textAlign = 'center';
  g.fillText('DROP ZONE', 512, 516);
  const tex = new THREE.CanvasTexture(c);
  tex.anisotropy = 8;
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

// Hazard stripe texture (orange / charcoal diagonal).
function hazardTexture() {
  const c = document.createElement('canvas');
  c.width = 256; c.height = 64;
  const g = c.getContext('2d');
  g.fillStyle = '#1c1e22'; g.fillRect(0, 0, 256, 64);
  g.fillStyle = '#ff7a1a';
  for (let x = -64; x < 320; x += 64) {
    g.beginPath();
    g.moveTo(x, 64); g.lineTo(x + 32, 0); g.lineTo(x + 64, 0); g.lineTo(x + 32, 64);
    g.closePath(); g.fill();
  }
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = THREE.RepeatWrapping;
  tex.repeat.set(8, 1);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

// Back-wall sign: "CHAOS LAB" in stencil orange.
function signTexture() {
  const c = document.createElement('canvas');
  c.width = 1024; c.height = 256;
  const g = c.getContext('2d');
  g.fillStyle = '#14161a'; g.fillRect(0, 0, 1024, 256);
  g.strokeStyle = '#ff7a1a'; g.lineWidth = 6; g.strokeRect(10, 10, 1004, 236);
  g.fillStyle = '#ff7a1a';
  g.font = '900 110px system-ui, sans-serif';
  g.textAlign = 'center';
  g.fillText('CHAOS LAB', 512, 140);
  g.fillStyle = '#9aa3ad';
  g.font = '600 34px system-ui, sans-serif';
  g.fillText('PHYSICS PLAYGROUND  ·  SECTOR 07  ·  AUTHORISED CHAOS ONLY', 512, 205);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function createRenderer(canvas) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.05;
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  return renderer;
}

export function createScene() {
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x0b0d10);
  scene.fog = new THREE.Fog(0x0b0d10, 34, 78);

  const camera = new THREE.PerspectiveCamera(55, 1, 0.1, 200);
  camera.position.set(13, 10.5, 17);

  // Lights
  scene.add(new THREE.HemisphereLight(0xbfd4e6, 0x1a1c20, 0.85));
  const sun = new THREE.DirectionalLight(0xfff2e0, 2.4);
  sun.position.set(10, 18, 8);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  sun.shadow.camera.left = -20; sun.shadow.camera.right = 20;
  sun.shadow.camera.top = 20; sun.shadow.camera.bottom = -20;
  sun.shadow.camera.far = 55;
  sun.shadow.bias = -0.0004;
  scene.add(sun);
  const rim = new THREE.DirectionalLight(0x6fb7ff, 0.5);
  rim.position.set(-12, 9, -10);
  scene.add(rim);
  // orange warning point lights
  const warn1 = new THREE.PointLight(0xff7a1a, 18, 22, 1.8);
  warn1.position.set(-11, 7.5, -11);
  scene.add(warn1);
  const warn2 = new THREE.PointLight(0xff7a1a, 12, 20, 1.8);
  warn2.position.set(11, 7.5, -11);
  scene.add(warn2);

  const H = LAB.half, W = LAB.wallH;
  const steel = new THREE.MeshStandardMaterial({ color: 0x2a2e35, roughness: 0.85, metalness: 0.25 });
  const steelDark = new THREE.MeshStandardMaterial({ color: 0x1d2025, roughness: 0.9, metalness: 0.2 });
  const hazard = new THREE.MeshStandardMaterial({ map: hazardTexture(), roughness: 0.8, metalness: 0.1 });

  // Floor (textured, receives shadows)
  const floor = new THREE.Mesh(
    new THREE.BoxGeometry(H * 2, 0.4, H * 2),
    new THREE.MeshStandardMaterial({ map: floorTexture(), roughness: 0.75, metalness: 0.35 }),
  );
  floor.position.y = -0.2;
  floor.receiveShadow = true;
  scene.add(floor);

  // Walls: back + left + right (front stays open for the camera)
  const wallGeo = new THREE.BoxGeometry(H * 2, W, 0.5);
  const back = new THREE.Mesh(wallGeo, steel);
  back.position.set(0, W / 2, -H);
  back.receiveShadow = true;
  scene.add(back);
  const sideGeo = new THREE.BoxGeometry(0.5, W, H * 2);
  const left = new THREE.Mesh(sideGeo, steel);
  left.position.set(-H, W / 2, 0);
  left.receiveShadow = true;
  scene.add(left);
  const right = new THREE.Mesh(sideGeo, steelDark);
  right.position.set(H, W / 2, 0);
  right.receiveShadow = true;
  scene.add(right);

  // Hazard stripe along the base of each wall
  const stripGeo = new THREE.BoxGeometry(H * 2, 0.55, 0.06);
  const stripB = new THREE.Mesh(stripGeo, hazard);
  stripB.position.set(0, 0.28, -H + 0.28);
  scene.add(stripB);
  const stripGeoS = new THREE.BoxGeometry(0.06, 0.55, H * 2);
  const stripL = new THREE.Mesh(stripGeoS, hazard);
  stripL.position.set(-H + 0.28, 0.28, 0);
  scene.add(stripL);
  const stripR = new THREE.Mesh(stripGeoS, hazard);
  stripR.position.set(H - 0.28, 0.28, 0);
  scene.add(stripR);

  // Back-wall sign
  const sign = new THREE.Mesh(
    new THREE.PlaneGeometry(12, 3),
    new THREE.MeshStandardMaterial({ map: signTexture(), roughness: 0.7, metalness: 0.1, emissive: 0xffffff, emissiveMap: signTexture(), emissiveIntensity: 0.25 }),
  );
  sign.position.set(0, 6.2, -H + 0.27);
  scene.add(sign);

  // Pillars
  const pillarGeo = new THREE.CylinderGeometry(0.55, 0.7, W, 10);
  const metalTex = getTexture('metal');
  const pillarMat = new THREE.MeshStandardMaterial({ color: 0x3a3f47, roughness: 0.6, metalness: 0.5, map: metalTex, bumpMap: metalTex, bumpScale: 0.02 });
  for (const [x, z] of [[-11.5, -11.5], [11.5, -11.5], [-11.5, 11.5], [11.5, 11.5]]) {
    const p = new THREE.Mesh(pillarGeo, pillarMat);
    p.position.set(x, W / 2, z);
    p.castShadow = true; p.receiveShadow = true;
    scene.add(p);
    const cap = new THREE.Mesh(
      new THREE.CylinderGeometry(0.62, 0.62, 0.25, 10),
      new THREE.MeshStandardMaterial({ color: 0xff7a1a, roughness: 0.4, metalness: 0.3, emissive: 0xff7a1a, emissiveIntensity: 0.35 }),
    );
    cap.position.set(x, W - 0.4, z);
    scene.add(cap);
  }

  // Test platform (raised steel deck, back-left) + ramp
  const platform = new THREE.Mesh(
    new THREE.BoxGeometry(6, 0.5, 4),
    new THREE.MeshStandardMaterial({ color: 0x39404a, roughness: 0.55, metalness: 0.55, map: metalTex, bumpMap: metalTex, bumpScale: 0.02 }),
  );
  platform.position.set(-8.5, 1.0, -8.5);
  platform.castShadow = true; platform.receiveShadow = true;
  scene.add(platform);
  const ramp = new THREE.Mesh(
    new THREE.BoxGeometry(3.2, 0.3, 4.4),
    new THREE.MeshStandardMaterial({ color: 0x2f343c, roughness: 0.6, metalness: 0.5, map: metalTex, bumpMap: metalTex, bumpScale: 0.02 }),
  );
  ramp.position.set(-8.5, 0.55, -5.4);
  ramp.rotation.x = -0.42;
  ramp.castShadow = true; ramp.receiveShadow = true;
  scene.add(ramp);

  // Overhead gantry beam + hanging hook (decor)
  const beam = new THREE.Mesh(
    new THREE.BoxGeometry(16, 0.6, 0.8),
    new THREE.MeshStandardMaterial({ color: 0x454b55, roughness: 0.5, metalness: 0.6 }),
  );
  beam.position.set(0, 8.2, -4);
  beam.castShadow = true;
  scene.add(beam);
  const cable = new THREE.Mesh(
    new THREE.CylinderGeometry(0.05, 0.05, 2.2, 6),
    new THREE.MeshStandardMaterial({ color: 0x111214, roughness: 0.9 }),
  );
  cable.position.set(3.5, 6.9, -4);
  scene.add(cable);

  // Wall pipes (right wall)
  const pipeMat = new THREE.MeshStandardMaterial({ color: 0x4a515c, roughness: 0.4, metalness: 0.7 });
  for (let i = 0; i < 3; i++) {
    const pipe = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.16, H * 2, 8), pipeMat);
    pipe.rotation.x = Math.PI / 2;
    pipe.position.set(H - 0.55, 2.2 + i * 0.9, 0);
    scene.add(pipe);
  }

  // Static decor crates stacked in a corner (not physics bodies)
  const decorMat = new THREE.MeshStandardMaterial({ color: 0x6b5a3e, roughness: 0.9, metalness: 0.05 });
  const decor = [[-12, 0.6, 8, 1.2], [-12, 1.8, 8, 1.2], [-10.6, 0.6, 8.4, 1.0]];
  for (const [x, y, z, s] of decor) {
    const b = new THREE.Mesh(new THREE.BoxGeometry(s, s, s), decorMat);
    b.position.set(x, y, z);
    b.rotation.y = 0.3;
    b.castShadow = true; b.receiveShadow = true;
    scene.add(b);
  }

  return { scene, camera, sun };
}

export function resize(renderer, camera) {
  const w = window.innerWidth, h = window.innerHeight;
  renderer.setSize(w, h, false);
  camera.aspect = w / h;
  camera.updateProjectionMatrix();
}
