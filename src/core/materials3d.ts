import * as THREE from 'three';
import { Material3D } from '../types';

export interface Material3DPair {
  /** [0] = front/back caps, [1] = extruded laser/CNC side bevels */
  materials: [THREE.Material, THREE.Material];
  edgeColor: number;
  edgeOpacity: number;
}

export interface CyclesMaterialSet {
  presets: Record<Material3D, Material3DPair>;
  textures: THREE.Texture[];
  dispose: () => void;
}

function seededHash(x: number, y: number): number {
  const n = Math.sin(x * 127.1 + y * 311.7) * 43758.5453123;
  return n - Math.floor(n);
}

/**
 * Generates a tileable 512x512 natural wood grain albedo + grayscale bump/roughness pair.
 */
function createWoodCanvases(maxAnisotropy: number): {
  colorTex: THREE.CanvasTexture;
  bumpTex: THREE.CanvasTexture;
} {
  const size = 512;
  const colorCanvas = document.createElement('canvas');
  colorCanvas.width = size;
  colorCanvas.height = size;
  const cCtx = colorCanvas.getContext('2d')!;

  const bumpCanvas = document.createElement('canvas');
  bumpCanvas.width = size;
  bumpCanvas.height = size;
  const bCtx = bumpCanvas.getContext('2d')!;

  const cImg = cCtx.createImageData(size, size);
  const bImg = bCtx.createImageData(size, size);
  const cData = cImg.data;
  const bData = bImg.data;

  for (let y = 0; y < size; y++) {
    const ny = (y / size) * Math.PI * 2;
    for (let x = 0; x < size; x++) {
      const nx = (x / size) * Math.PI * 2;

      // Seamless periodic multi-harmonic cathedral grain along X/Y
      const warp =
        Math.sin(nx * 2.0 + Math.sin(ny * 1.0) * 0.6) * 0.35 +
        Math.sin(nx * 5.0 + ny * 2.0) * 0.12;
      const ringCoord = (y / size) * 14.0 + warp * 2.4;
      const ringWave = 0.5 + 0.5 * Math.sin(ringCoord * Math.PI * 2);
      const sharpRing = Math.pow(ringWave, 2.2);

      // Fine longitudinal wood pores
      const pore =
        Math.sin(ny * 36.0 + Math.sin(nx * 3.0) * 1.5) * 0.5 +
        0.5;
      const grainJitter = seededHash(x % 256, Math.floor(y / 2)) * 0.12;

      const darkness = sharpRing * 0.58 + pore * 0.18 + grainJitter * 0.24;

      // Warm Baltic birch / honey maple palette calibrated for AgX filmic roll-off
      const r = Math.round(220 - darkness * 66);
      const g = Math.round(176 - darkness * 64);
      const b = Math.round(126 - darkness * 54);

      const idx = (y * size + x) * 4;
      cData[idx] = r;
      cData[idx + 1] = g;
      cData[idx + 2] = b;
      cData[idx + 3] = 255;

      // Bump/roughness grayscale (darker pores = lower bump & higher roughness)
      const h = Math.round(196 - darkness * 95);
      bData[idx] = h;
      bData[idx + 1] = h;
      bData[idx + 2] = h;
      bData[idx + 3] = 255;
    }
  }

  cCtx.putImageData(cImg, 0, 0);
  bCtx.putImageData(bImg, 0, 0);

  const colorTex = new THREE.CanvasTexture(colorCanvas);
  colorTex.colorSpace = THREE.SRGBColorSpace;
  colorTex.wrapS = THREE.RepeatWrapping;
  colorTex.wrapT = THREE.RepeatWrapping;
  colorTex.repeat.set(0.16, 0.16);
  colorTex.anisotropy = maxAnisotropy;

  const bumpTex = new THREE.CanvasTexture(bumpCanvas);
  bumpTex.wrapS = THREE.RepeatWrapping;
  bumpTex.wrapT = THREE.RepeatWrapping;
  bumpTex.repeat.set(0.16, 0.16);
  bumpTex.anisotropy = maxAnisotropy;

  return { colorTex, bumpTex };
}

/**
 * Generates a tileable 512x512 brushed satin metal micro-streak texture.
 */
function createBrushedMetalTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const size = 512;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const img = ctx.createImageData(size, size);
  const data = img.data;

  // Precompute horizontal brushed line base per row
  const rowBias = new Float32Array(size);
  for (let y = 0; y < size; y++) {
    const fine = Math.sin((y / size) * Math.PI * 140) * 0.25;
    const band = Math.sin((y / size) * Math.PI * 24) * 0.15;
    rowBias[y] = 0.5 + fine * 0.4 + band * 0.3 + (seededHash(y, 17) - 0.5) * 0.45;
  }

  for (let y = 0; y < size; y++) {
    const base = rowBias[y];
    for (let x = 0; x < size; x++) {
      const streak = Math.sin((x / size) * Math.PI * 8 + y * 0.08) * 0.08;
      const micro = (seededHash(x >> 2, y) - 0.5) * 0.14;
      const val = Math.max(0.15, Math.min(0.95, base + streak + micro));
      const g = Math.round(val * 255);
      const idx = (y * size + x) * 4;
      data[idx] = g;
      data[idx + 1] = g;
      data[idx + 2] = g;
      data[idx + 3] = 255;
    }
  }

  ctx.putImageData(img, 0, 0);
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(0.22, 0.22);
  tex.anisotropy = maxAnisotropy;
  return tex;
}

/**
 * Generates a soft radial shadow map for studio ground contact grounding.
 */
export function createContactShadowTexture(): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const grad = ctx.createRadialGradient(
    size * 0.5,
    size * 0.5,
    size * 0.06,
    size * 0.5,
    size * 0.5,
    size * 0.5,
  );
  grad.addColorStop(0, 'rgba(38, 52, 74, 0.32)');
  grad.addColorStop(0.52, 'rgba(38, 52, 74, 0.13)');
  grad.addColorStop(1, 'rgba(38, 52, 74, 0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * Cycles-style HDR softbox studio environment for realistic AgX highlight roll-off
 * across refractive acrylic, brushed anisotropic metal, and warm matte wood.
 */
export function createCyclesStudioEnvironment(renderer: THREE.WebGLRenderer): THREE.Texture {
  const envScene = new THREE.Scene();
  envScene.background = new THREE.Color(0xc8d2df);

  // Neutral studio enclosure box (back faces lit slightly darker for metallic contrast)
  const roomGeo = new THREE.BoxGeometry(36, 22, 36);
  const roomMat = new THREE.MeshBasicMaterial({
    color: 0xd4dde9,
    side: THREE.BackSide,
  });
  envScene.add(new THREE.Mesh(roomGeo, roomMat));

  // Studio floor bounce card (darker neutral slate so bevel underside reflects crisp dark rim)
  const floorCard = new THREE.Mesh(
    new THREE.PlaneGeometry(34, 34),
    new THREE.MeshBasicMaterial({ color: 0x8b98ab }),
  );
  floorCard.rotation.x = -Math.PI / 2;
  floorCard.position.y = -10.8;
  envScene.add(floorCard);

  // Overhead warm key softbox (HDR intensity > 1.0 for AgX highlight roll-off)
  const keySoftbox = new THREE.Mesh(
    new THREE.PlaneGeometry(14, 10),
    new THREE.MeshBasicMaterial({ color: new THREE.Color(3.6, 3.35, 3.0) }),
  );
  keySoftbox.position.set(5, 10.6, 6);
  keySoftbox.lookAt(0, 0, 0);
  envScene.add(keySoftbox);

  // Cool sky fill softbox strip (left)
  const fillSoftbox = new THREE.Mesh(
    new THREE.PlaneGeometry(10, 12),
    new THREE.MeshBasicMaterial({ color: new THREE.Color(1.85, 2.35, 3.1) }),
  );
  fillSoftbox.position.set(-14, 5, 4);
  fillSoftbox.lookAt(0, 0, 0);
  envScene.add(fillSoftbox);

  // Crisp rear rim strip (back-right) for laser-cut bevel catchlights
  const rimStrip = new THREE.Mesh(
    new THREE.PlaneGeometry(16, 4.5),
    new THREE.MeshBasicMaterial({ color: new THREE.Color(3.2, 3.4, 3.7) }),
  );
  rimStrip.position.set(-4, 7.5, -15);
  rimStrip.lookAt(0, 0, 0);
  envScene.add(rimStrip);

  // Secondary warm accent card (front-right low)
  const bounceCard = new THREE.Mesh(
    new THREE.PlaneGeometry(8, 6),
    new THREE.MeshBasicMaterial({ color: new THREE.Color(1.5, 1.45, 1.35) }),
  );
  bounceCard.position.set(14, 2, -5);
  bounceCard.lookAt(0, 0, 0);
  envScene.add(bounceCard);

  const pmrem = new THREE.PMREMGenerator(renderer);
  pmrem.compileEquirectangularShader();
  const rt = pmrem.fromScene(envScene, 0.03);
  pmrem.dispose();

  envScene.traverse((obj) => {
    if (obj instanceof THREE.Mesh) {
      obj.geometry.dispose();
      if (Array.isArray(obj.material)) obj.material.forEach((m) => m.dispose());
      else obj.material.dispose();
    }
  });

  return rt.texture;
}

export function createCyclesMaterialSet(
  renderer: THREE.WebGLRenderer,
  isSoftwareGl: boolean,
): CyclesMaterialSet {
  const maxAniso = isSoftwareGl ? 1 : Math.min(8, renderer.capabilities.getMaxAnisotropy());
  const { colorTex: woodColorTex, bumpTex: woodBumpTex } = createWoodCanvases(maxAniso);
  const metalBrushTex = createBrushedMetalTexture(maxAniso);

  // 1. Optical Cast Acrylic (PMMA IOR 1.49, glossy surface + frosted edge-lit laser cut)
  const acrylicCap = new THREE.MeshPhysicalMaterial({
    color: 0xf2f8ff,
    metalness: 0.0,
    roughness: 0.03,
    ior: 1.49,
    transmission: isSoftwareGl ? 0.72 : 0.92,
    thickness: 1.8,
    attenuationColor: new THREE.Color(0x74c8ff),
    attenuationDistance: 2.6,
    clearcoat: 1.0,
    clearcoatRoughness: 0.02,
    specularIntensity: 1.0,
    specularColor: new THREE.Color(0xffffff),
    envMapIntensity: 1.75,
  });

  const acrylicSide = new THREE.MeshPhysicalMaterial({
    color: 0xbde4ff,
    metalness: 0.0,
    roughness: 0.22,
    ior: 1.49,
    transmission: isSoftwareGl ? 0.48 : 0.72,
    thickness: 1.4,
    attenuationColor: new THREE.Color(0x52b2ff),
    attenuationDistance: 1.8,
    clearcoat: 0.75,
    clearcoatRoughness: 0.14,
    envMapIntensity: 1.55,
  });

  // 2. Brushed Satin Aluminum / Steel Metal
  const metalCap = new THREE.MeshPhysicalMaterial({
    color: 0xdbe2ea,
    metalness: 0.95,
    roughness: 0.28,
    roughnessMap: metalBrushTex,
    bumpMap: metalBrushTex,
    bumpScale: 0.016,
    anisotropy: 0.88,
    anisotropyRotation: 0.15,
    clearcoat: 0.12,
    clearcoatRoughness: 0.22,
    envMapIntensity: 1.45,
  });

  const metalSide = new THREE.MeshPhysicalMaterial({
    color: 0xc5ced9,
    metalness: 0.97,
    roughness: 0.18,
    bumpMap: metalBrushTex,
    bumpScale: 0.008,
    envMapIntensity: 1.5,
  });

  // 3. Natural Laser-Cut Wood Board (Baltic Birch / Maple face + toasted laser edge)
  const woodCap = new THREE.MeshPhysicalMaterial({
    color: 0xffffff,
    map: woodColorTex,
    bumpMap: woodBumpTex,
    bumpScale: 0.035,
    roughnessMap: woodBumpTex,
    roughness: 0.82,
    metalness: 0.0,
    clearcoat: 0.06,
    clearcoatRoughness: 0.55,
    envMapIntensity: 0.82,
  });

  const woodSide = new THREE.MeshStandardMaterial({
    color: 0x774926,
    bumpMap: woodBumpTex,
    bumpScale: 0.04,
    roughness: 0.9,
    metalness: 0.0,
    envMapIntensity: 0.65,
  });

  // 4. Natural Ice Crystal (IOR 1.31)
  const iceCap = new THREE.MeshPhysicalMaterial({
    color: 0xeaf4ff,
    metalness: 0.02,
    roughness: 0.16,
    ior: 1.31,
    transmission: isSoftwareGl ? 0.42 : 0.65,
    thickness: 1.5,
    attenuationColor: new THREE.Color(0x88ceff),
    attenuationDistance: 3.4,
    clearcoat: 0.95,
    clearcoatRoughness: 0.08,
    envMapIntensity: 1.4,
  });

  const iceSide = new THREE.MeshPhysicalMaterial({
    color: 0xd8ecff,
    metalness: 0.02,
    roughness: 0.28,
    ior: 1.31,
    transmission: isSoftwareGl ? 0.32 : 0.5,
    thickness: 1.2,
    attenuationColor: new THREE.Color(0x70c0ff),
    attenuationDistance: 2.6,
    clearcoat: 0.7,
    clearcoatRoughness: 0.18,
    envMapIntensity: 1.3,
  });

  const presets: Record<Material3D, Material3DPair> = {
    acrylic: {
      materials: [acrylicCap, acrylicSide],
      edgeColor: 0x6ea8ff,
      edgeOpacity: 0.22,
    },
    metal: {
      materials: [metalCap, metalSide],
      edgeColor: 0x8ea0b8,
      edgeOpacity: 0.28,
    },
    wood: {
      materials: [woodCap, woodSide],
      edgeColor: 0x5c361a,
      edgeOpacity: 0.35,
    },
    ice: {
      materials: [iceCap, iceSide],
      edgeColor: 0x4a7dff,
      edgeOpacity: 0.38,
    },
  };

  const textures = [woodColorTex, woodBumpTex, metalBrushTex];

  return {
    presets,
    textures,
    dispose: () => {
      textures.forEach((t) => t.dispose());
      Object.values(presets).forEach((pair) => {
        pair.materials.forEach((m) => m.dispose());
      });
    },
  };
}
