import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { FaceStyle, ShirtStyle } from '../types/roblox';

export function detectSoftwareWebGL(): boolean {
  try {
    const gl = document.createElement('canvas').getContext('webgl2');
    if (!gl) return true;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param));
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
  } catch {
    return false;
  }
}

export function createStudioRenderer(
  container: HTMLElement,
  isSoftwareGl: boolean
): THREE.WebGLRenderer {
  const renderer = new THREE.WebGLRenderer({
    antialias: !isSoftwareGl,
    powerPreference: 'high-performance',
  });
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.08;
  renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, 2));
  renderer.setSize(container.clientWidth || 800, container.clientHeight || 600);
  renderer.shadowMap.enabled = !isSoftwareGl;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  container.appendChild(renderer.domElement);
  return renderer;
}

export function applyStudioEnvironment(
  renderer: THREE.WebGLRenderer,
  scene: THREE.Scene
): THREE.Texture {
  const pmremGenerator = new THREE.PMREMGenerator(renderer);
  const envTex = pmremGenerator.fromScene(new RoomEnvironment(), 0.04).texture;
  scene.environment = envTex;
  pmremGenerator.dispose();
  return envTex;
}

export function createStudTexture(
  baseHex: string,
  renderer: THREE.WebGLRenderer,
  repeatX = 1,
  repeatY = 1
): THREE.CanvasTexture {
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = baseHex;
  ctx.fillRect(0, 0, size, size);

  // Subtle tile border
  ctx.strokeStyle = 'rgba(0,0,0,0.12)';
  ctx.lineWidth = 2;
  ctx.strokeRect(1, 1, size - 2, size - 2);

  // 2x2 Roblox studs per tile
  const positions = [
    [size * 0.25, size * 0.25],
    [size * 0.75, size * 0.25],
    [size * 0.25, size * 0.75],
    [size * 0.75, size * 0.75],
  ];

  for (const [cx, cy] of positions) {
    // Drop shadow ring
    ctx.beginPath();
    ctx.arc(cx + 2, cy + 3, 18, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(0,0,0,0.20)';
    ctx.fill();

    // Raised stud body
    ctx.beginPath();
    ctx.arc(cx, cy, 17, 0, Math.PI * 2);
    ctx.fillStyle = baseHex;
    ctx.fill();

    // Specular highlight arc
    ctx.beginPath();
    ctx.arc(cx, cy, 16, Math.PI * 1.1, Math.PI * 1.9);
    ctx.strokeStyle = 'rgba(255,255,255,0.28)';
    ctx.lineWidth = 3;
    ctx.stroke();

    // Inner stud shadow rim
    ctx.beginPath();
    ctx.arc(cx, cy, 16.5, 0, Math.PI * 2);
    ctx.strokeStyle = 'rgba(0,0,0,0.16)';
    ctx.lineWidth = 1.5;
    ctx.stroke();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
  return tex;
}

export function createFaceTexture(
  faceStyle: FaceStyle,
  skinHex: string,
  renderer: THREE.WebGLRenderer
): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = skinHex;
  ctx.fillRect(0, 0, size, size);

  if (faceStyle === 'smile') {
    ctx.fillStyle = '#181A20';
    ctx.beginPath();
    ctx.ellipse(90, 102, 11, 18, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.ellipse(166, 102, 11, 18, 0, 0, Math.PI * 2);
    ctx.fill();

    // Eye catchlights
    ctx.fillStyle = '#FFFFFF';
    ctx.beginPath();
    ctx.arc(87, 95, 3.5, 0, Math.PI * 2);
    ctx.arc(163, 95, 3.5, 0, Math.PI * 2);
    ctx.fill();

    // Classic smile
    ctx.strokeStyle = '#181A20';
    ctx.lineWidth = 10;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.arc(128, 134, 42, 0.2 * Math.PI, 0.8 * Math.PI);
    ctx.stroke();
  } else if (faceStyle === 'cool') {
    // Aviator shades
    ctx.fillStyle = '#111318';
    ctx.fillRect(42, 78, 76, 42);
    ctx.fillRect(138, 78, 76, 42);
    ctx.fillRect(114, 88, 28, 10);
    ctx.fillStyle = 'rgba(255,255,255,0.22)';
    ctx.fillRect(50, 84, 24, 8);
    ctx.fillRect(146, 84, 24, 8);

    // Confident smirk
    ctx.strokeStyle = '#181A20';
    ctx.lineWidth = 9;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(96, 158);
    ctx.quadraticCurveTo(132, 172, 166, 146);
    ctx.stroke();
  } else if (faceStyle === 'cheeky') {
    ctx.fillStyle = '#181A20';
    ctx.beginPath();
    ctx.arc(90, 104, 12, 0, Math.PI * 2);
    ctx.arc(166, 104, 12, 0, Math.PI * 2);
    ctx.fill();

    ctx.strokeStyle = '#181A20';
    ctx.lineWidth = 9;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.arc(128, 136, 38, 0.15 * Math.PI, 0.85 * Math.PI);
    ctx.stroke();

    // Tongue
    ctx.fillStyle = '#EF4444';
    ctx.beginPath();
    ctx.arc(146, 174, 14, 0, Math.PI);
    ctx.fill();
  } else if (faceStyle === 'determined') {
    ctx.fillStyle = '#181A20';
    ctx.beginPath();
    ctx.arc(90, 108, 12, 0, Math.PI * 2);
    ctx.arc(166, 108, 12, 0, Math.PI * 2);
    ctx.fill();

    // Angled eyebrows
    ctx.strokeStyle = '#181A20';
    ctx.lineWidth = 9;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(68, 82);
    ctx.lineTo(106, 94);
    ctx.moveTo(188, 82);
    ctx.lineTo(150, 94);
    ctx.stroke();

    // Grin
    ctx.fillStyle = '#FFFFFF';
    ctx.strokeStyle = '#181A20';
    ctx.lineWidth = 6;
    ctx.beginPath();
    ctx.rect(92, 148, 72, 20);
    ctx.fill();
    ctx.stroke();
  } else if (faceStyle === 'robot') {
    ctx.fillStyle = '#0F172A';
    ctx.fillRect(46, 76, 164, 54);
    ctx.fillStyle = '#06B6D4';
    ctx.fillRect(66, 94, 42, 18);
    ctx.fillRect(148, 94, 42, 18);
    ctx.strokeStyle = '#334155';
    ctx.lineWidth = 6;
    ctx.strokeRect(86, 152, 84, 22);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
  return tex;
}

export function createShirtTexture(
  shirtStyle: ShirtStyle,
  torsoHex: string,
  renderer: THREE.WebGLRenderer
): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = torsoHex;
  ctx.fillRect(0, 0, size, size);

  if (shirtStyle === 'classic') {
    // Classic Roblox tilted square emblem on chest
    ctx.save();
    ctx.translate(128, 108);
    ctx.rotate(0.24);
    ctx.strokeStyle = 'rgba(255,255,255,0.9)';
    ctx.lineWidth = 16;
    ctx.strokeRect(-32, -32, 64, 64);
    ctx.restore();
  } else if (shirtStyle === 'tuxedo') {
    ctx.fillStyle = '#181A20';
    ctx.fillRect(0, 0, size, size);
    // White V-shirt
    ctx.fillStyle = '#F8FAFC';
    ctx.beginPath();
    ctx.moveTo(86, 0);
    ctx.lineTo(170, 0);
    ctx.lineTo(128, 148);
    ctx.closePath();
    ctx.fill();
    // Crimson tie
    ctx.fillStyle = '#DC2626';
    ctx.beginPath();
    ctx.moveTo(118, 12);
    ctx.lineTo(138, 12);
    ctx.lineTo(134, 120);
    ctx.lineTo(128, 136);
    ctx.lineTo(122, 120);
    ctx.closePath();
    ctx.fill();
  } else if (shirtStyle === 'hoodie') {
    ctx.fillStyle = 'rgba(0,0,0,0.22)';
    ctx.fillRect(46, 170, 164, 64);
    ctx.strokeStyle = '#FFFFFF';
    ctx.lineWidth = 6;
    ctx.beginPath();
    ctx.moveTo(110, 8);
    ctx.lineTo(110, 74);
    ctx.moveTo(146, 8);
    ctx.lineTo(146, 74);
    ctx.stroke();
  } else if (shirtStyle === 'cyber') {
    ctx.fillStyle = '#0F172A';
    ctx.fillRect(0, 0, size, size);
    ctx.strokeStyle = '#06B6D4';
    ctx.lineWidth = 8;
    ctx.strokeRect(24, 24, size - 48, size - 48);
    ctx.fillStyle = '#06B6D4';
    ctx.fillRect(122, 24, 12, size - 48);
    ctx.fillStyle = '#F59E0B';
    ctx.fillRect(88, 72, 80, 14);
  } else if (shirtStyle === 'builder') {
    // High-vis vest over shirt
    ctx.fillStyle = '#EA580C';
    ctx.fillRect(0, 0, size, size);
    ctx.fillStyle = '#E2E8F0';
    ctx.fillRect(0, 165, size, 24);
    ctx.fillRect(42, 0, 26, size);
    ctx.fillRect(188, 0, 26, size);
  } else if (shirtStyle === 'astro') {
    ctx.fillStyle = '#E2E8F0';
    ctx.fillRect(0, 0, size, size);
    ctx.fillStyle = '#334155';
    ctx.fillRect(70, 56, 116, 72);
    ctx.fillStyle = '#F59E0B';
    ctx.fillRect(82, 68, 36, 20);
    ctx.fillStyle = '#06B6D4';
    ctx.fillRect(130, 68, 42, 20);
    ctx.fillStyle = '#DC2626';
    ctx.fillRect(0, 196, size, 20);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
  return tex;
}
