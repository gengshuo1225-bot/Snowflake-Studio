import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { PRESETS } from '../../state/presets';
import { PresetFlakeGraphic } from '../../types';
import {
  BOW_RIBBON_THICK,
  BOW_RIBBON_WIDTH,
  buildLidCrossStrapFrames,
  buildOrUpdateRibbonStripGeometry,
  computeBowKnotPose,
  STRAP_THICK,
  STRAP_WIDTH,
} from './ribbonKnotPhysics';

export function detectSoftwareGl(): boolean {
  try {
    const canvas = document.createElement('canvas');
    const gl = canvas.getContext('webgl2') || canvas.getContext('webgl');
    if (!gl) return true;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param));
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
  } catch {
    return true;
  }
}

export function createStorybookEnvironment(renderer: THREE.WebGLRenderer): THREE.Texture {
  const pmrem = new THREE.PMREMGenerator(renderer);
  const envScene = new RoomEnvironment();
  const tex = pmrem.fromScene(envScene, 0.05).texture;
  envScene.dispose();
  pmrem.dispose();
  return tex;
}

/* -------------------------------------------------------------------------- */
/*  Shared Hand-Drawn & Baked Procedural Textures                             */
/* -------------------------------------------------------------------------- */

function drawCrayonStroke(
  ctx: CanvasRenderingContext2D,
  points: Array<[number, number]>,
  color = '#D96B4F',
  lineWidth = 4,
  closed = false,
) {
  ctx.save();
  ctx.strokeStyle = color;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  const segList = closed ? [...points, points[0]] : points;

  for (let pass = 0; pass < 2; pass++) {
    ctx.beginPath();
    ctx.lineWidth = pass === 0 ? lineWidth : lineWidth * 0.65;
    ctx.globalAlpha = pass === 0 ? 0.92 : 0.55;

    for (let s = 0; s < segList.length - 1; s++) {
      const [x0, y0] = segList[s];
      const [x1, y1] = segList[s + 1];
      const dx = x1 - x0;
      const dy = y1 - y0;
      const len = Math.hypot(dx, dy);
      if (len < 0.01) continue;
      const nx = -dy / len;
      const ny = dx / len;
      const steps = Math.max(4, Math.min(20, Math.ceil(len / 28)));
      const bowSign = (s + pass) % 2 === 0 ? 1 : -1;
      const bowAmp = Math.min(3.4, len * 0.012) * bowSign;

      for (let i = 0; i <= steps; i++) {
        const t = i / steps;
        const arch = Math.sin(t * Math.PI) * bowAmp;
        const micro = Math.sin(t * Math.PI * 3.0 + s * 1.9 + pass * 2.4) * 0.95;
        const px = x0 + dx * t + nx * (arch + micro);
        const py = y0 + dy * t + ny * (arch + micro);
        if (s === 0 && i === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
    }
    ctx.stroke();
  }
  ctx.restore();
}

function paintCardstockBase(ctx: CanvasRenderingContext2D, w: number, h: number, bg = '#FAF7F1') {
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, w, h);
  ctx.fillStyle = 'rgba(217, 107, 79, 0.045)';
  for (let i = 0; i < 160; i++) {
    const px = ((i * 97 + 13) % 997) * (w / 997);
    const py = ((i * 151 + 29) % 991) * (h / 991);
    ctx.beginPath();
    ctx.arc(px, py, (i % 3) * 0.55 + 0.45, 0, Math.PI * 2);
    ctx.fill();
  }
}

export function createCardPanelTexture(
  options: {
    width?: number;
    height?: number;
    bg?: string;
    ribbonHorizontal?: boolean;
    ribbonVertical?: boolean;
    doubleBorder?: boolean;
  },
  maxAnisotropy: number,
): THREE.CanvasTexture {
  const w = options.width ?? 512;
  const h = options.height ?? 512;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;

  paintCardstockBase(ctx, w, h, options.bg ?? '#FFFDF8');

  if (options.ribbonVertical) {
    const rx = w * 0.43;
    const rw = w * 0.14;
    ctx.fillStyle = '#F6DDD5';
    ctx.fillRect(rx, 0, rw, h);
    drawCrayonStroke(ctx, [[rx, 0], [rx, h]], '#D96B4F', 4.5);
    drawCrayonStroke(ctx, [[rx + rw, 0], [rx + rw, h]], '#D96B4F', 4.5);
  }

  if (options.ribbonHorizontal) {
    const ry = h * 0.43;
    const rh = h * 0.14;
    ctx.fillStyle = '#F6DDD5';
    ctx.fillRect(0, ry, w, rh);
    drawCrayonStroke(ctx, [[0, ry], [w, ry]], '#D96B4F', 4.5);
    drawCrayonStroke(ctx, [[0, ry + rh], [w, ry + rh]], '#D96B4F', 4.5);
  }

  const m = 10;
  drawCrayonStroke(
    ctx,
    [
      [m, m],
      [w - m, m],
      [w - m, h - m],
      [m, h - m],
    ],
    '#D96B4F',
    5,
    true,
  );
  if (options.doubleBorder) {
    const m2 = 22;
    drawCrayonStroke(
      ctx,
      [
        [m2, m2],
        [w - m2, m2],
        [w - m2, h - m2],
        [m2, h - m2],
      ],
      '#E6AA98',
      2.5,
      true,
    );
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = maxAnisotropy;
  tex.needsUpdate = true;
  return tex;
}

export function createHangTagTexture(
  line1: string,
  line2: string,
  maxAnisotropy: number,
): THREE.CanvasTexture {
  const w = 256;
  const h = 160;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;

  paintCardstockBase(ctx, w, h, '#FFFDF8');
  drawCrayonStroke(
    ctx,
    [
      [8, 8],
      [w - 28, 8],
      [w - 8, h * 0.5],
      [w - 28, h - 8],
      [8, h - 8],
    ],
    '#D96B4F',
    5,
    true,
  );

  ctx.fillStyle = '#CBE8F6';
  ctx.strokeStyle = '#D96B4F';
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.arc(38, h * 0.5, 13, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  ctx.fillStyle = '#C85A3E';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = '600 26px "PingFang SC", "Microsoft YaHei", sans-serif';
  ctx.fillText(line1, w * 0.56, h * (line2 ? 0.38 : 0.5));
  if (line2) {
    ctx.font = '700 30px "PingFang SC", "Microsoft YaHei", sans-serif';
    ctx.fillText(line2, w * 0.56, h * 0.64);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = maxAnisotropy;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Baked gingerbread cookie texture with subtle toasted edge shading & sugar pores.
 */
function createGingerbreadCookieTexture(maxAnisotropy: number, withScallopShingles = false): THREE.CanvasTexture {
  const size = 512;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;

  const grad = ctx.createLinearGradient(0, 0, 0, size);
  grad.addColorStop(0, '#9B5D36');
  grad.addColorStop(0.5, '#A5653B');
  grad.addColorStop(1, '#8C4E2A');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);

  // Baked cookie crumbs & toasted pores
  for (let i = 0; i < 1800; i++) {
    const x = ((i * 193 + 17) % 1009) * (size / 1009);
    const y = ((i * 277 + 43) % 1013) * (size / 1013);
    const dark = i % 3 === 0;
    ctx.fillStyle = dark ? 'rgba(72, 34, 16, 0.22)' : 'rgba(222, 168, 120, 0.16)';
    ctx.beginPath();
    ctx.arc(x, y, (i % 4) * 0.7 + 0.6, 0, Math.PI * 2);
    ctx.fill();
  }

  if (withScallopShingles) {
    // Piped white royal-icing scalloped roof shingles matching reference photo
    ctx.strokeStyle = 'rgba(255, 253, 250, 0.92)';
    ctx.lineWidth = 5;
    ctx.lineCap = 'round';
    const rowStep = 44;
    const colStep = 48;
    for (let r = 0; r <= size / rowStep + 1; r++) {
      const y = r * rowStep;
      const xOffset = (r % 2) * (colStep * 0.5);
      for (let c = -1; c <= size / colStep + 1; c++) {
        const x = c * colStep + xOffset;
        ctx.beginPath();
        ctx.arc(x + colStep * 0.5, y, colStep * 0.5, 0, Math.PI, false);
        ctx.stroke();
      }
    }
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = maxAnisotropy;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Brick tower texture with crisp white royal-icing mortar lines matching central tower.
 */
function createBrickIcingTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const size = 512;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#FAF8F5';
  ctx.fillRect(0, 0, size, size);

  const rows = 8;
  const cols = 4;
  const bh = size / rows;
  const bw = size / cols;
  const mortar = 7;

  for (let r = 0; r < rows; r++) {
    const offset = (r % 2) * (bw * 0.5);
    for (let c = -1; c <= cols; c++) {
      const bx = c * bw + offset + mortar * 0.5;
      const by = r * bh + mortar * 0.5;
      const tone = ((r * 7 + c * 11) % 3) * 8;
      ctx.fillStyle = `rgb(${152 + tone}, ${88 + Math.round(tone * 0.6)}, ${52 + Math.round(tone * 0.4)})`;
      ctx.fillRect(bx, by, bw - mortar, bh - mortar);

      // Subtle baked cookie texture on brick
      ctx.fillStyle = 'rgba(255, 224, 190, 0.14)';
      ctx.fillRect(bx + 4, by + 4, bw - mortar - 8, 5);
    }
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = maxAnisotropy;
  tex.needsUpdate = true;
  return tex;
}

function createMerryChristmasBannerTexture(
  bg: string,
  textColor: string,
  subBgBorder: string | null,
  maxAnisotropy: number,
): THREE.CanvasTexture {
  const w = 256;
  const h = 128;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;

  if (bg !== 'transparent') {
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, w, h);
  }
  if (subBgBorder) {
    ctx.strokeStyle = subBgBorder;
    ctx.lineWidth = 6;
    ctx.strokeRect(6, 6, w - 12, h - 12);
  }

  ctx.fillStyle = textColor;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = 'italic 700 42px Georgia, "Times New Roman", serif';
  ctx.fillText('Merry', w * 0.5, h * 0.36);
  ctx.fillText('Christmas', w * 0.5, h * 0.7);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = maxAnisotropy;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Renders a normal cozy glowing gingerbread cottage window with piped white royal-icing
 * mullions and frosted glass specular highlights (no snowflake emblem or numeric badge).
 */
function createGingerbreadWindowTexture(
  maxAnisotropy: number,
  isArched = false,
): THREE.CanvasTexture {
  const w = 256;
  const h = isArched ? 360 : 256;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;

  // Warm cozy golden interior light
  const bgGrad = ctx.createRadialGradient(w * 0.5, h * 0.48, 12, w * 0.5, h * 0.5, w * 0.82);
  bgGrad.addColorStop(0, '#FFF8DC');
  bgGrad.addColorStop(0.55, '#F5D08A');
  bgGrad.addColorStop(1, '#9E5F34');
  ctx.fillStyle = bgGrad;
  ctx.fillRect(0, 0, w, h);

  // Soft warm glass reflections across panes
  ctx.save();
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.42)';
  ctx.lineCap = 'round';
  ctx.lineWidth = 7;
  ctx.beginPath();
  ctx.moveTo(46, h * 0.34);
  ctx.lineTo(94, h * 0.22);
  ctx.moveTo(50, h * 0.42);
  ctx.lineTo(118, h * 0.24);
  ctx.moveTo(148, h * 0.72);
  ctx.lineTo(208, h * 0.56);
  ctx.stroke();
  ctx.restore();

  // Piped White Royal-Icing Window Frame & Mullions
  ctx.strokeStyle = '#FFFFFF';
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.lineWidth = 14;

  if (isArched) {
    ctx.beginPath();
    ctx.moveTo(18, h - 14);
    ctx.lineTo(18, h * 0.48);
    ctx.quadraticCurveTo(w * 0.5, -6, w - 18, h * 0.48);
    ctx.lineTo(w - 18, h - 14);
    ctx.closePath();
    ctx.stroke();

    ctx.lineWidth = 10;
    ctx.beginPath();
    ctx.moveTo(w * 0.5, 28);
    ctx.lineTo(w * 0.5, h - 14);
    ctx.moveTo(w * 0.3, h * 0.28);
    ctx.lineTo(w * 0.3, h - 14);
    ctx.moveTo(w * 0.7, h * 0.28);
    ctx.lineTo(w * 0.7, h - 14);
    ctx.moveTo(20, h * 0.48);
    ctx.lineTo(w - 20, h * 0.48);
    ctx.moveTo(20, h * 0.74);
    ctx.lineTo(w - 20, h * 0.74);
    ctx.stroke();
  } else {
    ctx.strokeRect(14, 14, w - 28, h - 28);
    ctx.lineWidth = 10;
    ctx.beginPath();
    ctx.moveTo(w * 0.5, 14);
    ctx.lineTo(w * 0.5, h - 14);
    ctx.moveTo(14, h * 0.5);
    ctx.lineTo(w - 14, h * 0.5);
    ctx.stroke();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = maxAnisotropy;
  tex.needsUpdate = true;
  return tex;
}

export function createSnowflakeSpriteTexture(
  flake: PresetFlakeGraphic,
  isTerracotta: boolean,
  maxAnisotropy: number,
): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;

  if (flake.pathD) {
    ctx.save();
    ctx.translate(size * 0.5, size * 0.5);
    const scale = (size * 0.42) / flake.viewExtent;
    ctx.scale(scale, scale);
    const p2d = new Path2D(flake.pathD);
    ctx.fillStyle = 'rgba(255, 253, 248, 0.94)';
    ctx.fill(p2d, 'evenodd');
    ctx.strokeStyle = isTerracotta ? '#D96B4F' : '#2C3E5C';
    ctx.lineWidth = flake.viewExtent * 0.032;
    ctx.lineJoin = 'round';
    ctx.stroke(p2d);
    ctx.restore();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = maxAnisotropy;
  tex.needsUpdate = true;
  return tex;
}

/* -------------------------------------------------------------------------- */
/*  Blender Grease Pencil 7-FPS Boiling Sketch Outline Shaders                */
/* -------------------------------------------------------------------------- */

function subdivideEdgesGeometry(
  edgesGeo: THREE.EdgesGeometry,
  maxSegLen = 0.22,
): THREE.BufferGeometry {
  const posAttr = edgesGeo.getAttribute('position');
  const out: number[] = [];
  for (let i = 0; i < posAttr.count; i += 2) {
    const ax = posAttr.getX(i);
    const ay = posAttr.getY(i);
    const az = posAttr.getZ(i);
    const bx = posAttr.getX(i + 1);
    const by = posAttr.getY(i + 1);
    const bz = posAttr.getZ(i + 1);
    const len = Math.hypot(bx - ax, by - ay, bz - az);
    const steps = Math.max(1, Math.min(18, Math.ceil(len / maxSegLen)));
    for (let s = 0; s < steps; s++) {
      const t0 = s / steps;
      const t1 = (s + 1) / steps;
      out.push(
        ax + (bx - ax) * t0,
        ay + (by - ay) * t0,
        az + (bz - az) * t0,
        ax + (bx - ax) * t1,
        ay + (by - ay) * t1,
        az + (bz - az) * t1,
      );
    }
  }
  const sub = new THREE.BufferGeometry();
  sub.setAttribute('position', new THREE.Float32BufferAttribute(out, 3));
  return sub;
}

function createGreasePencilLineMaterial(
  colorHex: number,
  amplitude = 0.011,
  opacity = 0.94,
): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uBoilStep: { value: 0 },
      uAmplitude: { value: amplitude },
      uColor: { value: new THREE.Color(colorHex) },
      uOpacity: { value: opacity },
    },
    vertexShader: `
      uniform float uBoilStep;
      uniform float uAmplitude;
      vec3 handCurvatureAndBoil(vec3 p, float s, float amp) {
        vec3 curve = vec3(
          sin(p.y * 1.85 + p.z * 1.45),
          cos(p.x * 1.75 + p.z * 1.65),
          sin(p.x * 1.55 + p.y * 1.95)
        ) * 0.026;
        vec3 boil = vec3(
          sin(p.x * 4.8 + p.y * 3.7 + s * 2.31),
          cos(p.y * 4.5 + p.z * 5.1 + s * 3.17),
          sin(p.z * 5.2 + p.x * 3.9 + s * 1.73)
        ) * amp;
        return curve + boil;
      }
      void main() {
        vec3 pos = position + handCurvatureAndBoil(position, uBoilStep, uAmplitude);
        vec4 mvPos = modelViewMatrix * vec4(pos, 1.0);
        mvPos.z += 0.024;
        gl_Position = projectionMatrix * mvPos;
      }
    `,
    fragmentShader: `
      uniform vec3 uColor;
      uniform float uOpacity;
      void main() {
        gl_FragColor = vec4(uColor, uOpacity);
      }
    `,
    transparent: opacity < 0.99,
    depthWrite: false,
  });
}

function createGreasePencilHullMaterial(
  colorHex: number,
  thickness = 0.022,
  amplitude = 0.008,
  opacity = 0.9,
): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uBoilStep: { value: 0 },
      uThickness: { value: thickness },
      uAmplitude: { value: amplitude },
      uColor: { value: new THREE.Color(colorHex) },
      uOpacity: { value: opacity },
    },
    vertexShader: `
      uniform float uBoilStep;
      uniform float uThickness;
      uniform float uAmplitude;
      vec3 handCurvatureAndBoil(vec3 p, float s, float amp) {
        vec3 curve = vec3(
          sin(p.y * 1.85 + p.z * 1.45),
          cos(p.x * 1.75 + p.z * 1.65),
          sin(p.x * 1.55 + p.y * 1.95)
        ) * 0.014;
        vec3 boil = vec3(
          sin(p.x * 4.8 + p.y * 3.7 + s * 2.31),
          cos(p.y * 4.5 + p.z * 5.1 + s * 3.17),
          sin(p.z * 5.2 + p.x * 3.9 + s * 1.73)
        ) * amp;
        return curve + boil;
      }
      void main() {
        vec3 n = length(normal) > 0.0001 ? normalize(normal) : vec3(0.0, 1.0, 0.0);
        vec3 pos = position + n * uThickness + handCurvatureAndBoil(position, uBoilStep, uAmplitude);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(pos, 1.0);
      }
    `,
    fragmentShader: `
      uniform vec3 uColor;
      uniform float uOpacity;
      void main() {
        gl_FragColor = vec4(uColor, uOpacity);
      }
    `,
    side: THREE.BackSide,
    transparent: opacity < 0.99,
    depthWrite: true,
    polygonOffset: true,
    polygonOffsetFactor: 1,
    polygonOffsetUnits: 1,
  });
}

/* -------------------------------------------------------------------------- */
/*  Sculptural 3D Gingerbread House (Faithful to User Photo + Sketch Lines)   */
/* -------------------------------------------------------------------------- */

export interface GingerbreadHouse3DHandle {
  root: THREE.Group;
  windowMeshes: THREE.Mesh[];
  setHoveredWindow: (hoveredIdx: number | null) => void;
  updateSketchTime: (elapsedSec: number) => void;
  dispose: () => void;
}

function buildExtrudedSnowDripSlab(
  width: number,
  length: number,
  thickness: number,
  dripDepth: number,
): THREE.BufferGeometry {
  // Creates a wavy snowy icing blanket with scalloped icicle drips along the front/bottom edge
  const shape = new THREE.Shape();
  const hw = width * 0.5;
  shape.moveTo(-hw, length);
  shape.lineTo(hw, length);
  shape.lineTo(hw, 0);

  const lobes = 7;
  for (let i = lobes; i > 0; i--) {
    const x1 = -hw + (i / lobes) * width;
    const x0 = -hw + ((i - 1) / lobes) * width;
    const xm = (x0 + x1) * 0.5;
    const drop = i % 2 === 0 ? dripDepth : dripDepth * 0.55;
    shape.quadraticCurveTo(xm, -drop, x0, 0);
  }
  shape.closePath();

  return new THREE.ExtrudeGeometry(shape, {
    depth: thickness,
    bevelEnabled: true,
    bevelThickness: 0.04,
    bevelSize: 0.04,
    bevelSegments: 2,
  });
}

function buildFrostedPineTree(
  height: number,
  radius: number,
  pineMat: THREE.Material,
  snowMat: THREE.Material,
  geometries: THREE.BufferGeometry[],
): THREE.Group {
  const tree = new THREE.Group();
  const tiers = 4;
  for (let t = 0; t < tiers; t++) {
    const frac = t / tiers;
    const tierH = height * (0.45 - frac * 0.06);
    const tierR = radius * (1 - frac * 0.22);
    const y = t * height * 0.21 + tierH * 0.5;

    const coneGeo = new THREE.ConeGeometry(tierR, tierH, 9);
    geometries.push(coneGeo);
    const cone = new THREE.Mesh(coneGeo, pineMat);
    cone.position.y = y;
    cone.castShadow = true;
    tree.add(cone);

    // Snow cap perched on top of each pine tier
    const capGeo = new THREE.ConeGeometry(tierR * 0.72, tierH * 0.48, 9);
    geometries.push(capGeo);
    const cap = new THREE.Mesh(capGeo, snowMat);
    cap.position.y = y + tierH * 0.28;
    tree.add(cap);
  }
  return tree;
}

function buildClimbingSanta(
  redMat: THREE.Material,
  whiteMat: THREE.Material,
  skinMat: THREE.Material,
  goldMat: THREE.Material,
  geometries: THREE.BufferGeometry[],
): THREE.Group {
  const santa = new THREE.Group();

  // Body / Coat
  const bodyGeo = new THREE.CapsuleGeometry(0.18, 0.22, 6, 12);
  geometries.push(bodyGeo);
  const body = new THREE.Mesh(bodyGeo, redMat);
  body.castShadow = true;
  santa.add(body);

  // Head
  const headGeo = new THREE.SphereGeometry(0.15, 14, 12);
  geometries.push(headGeo);
  const head = new THREE.Mesh(headGeo, skinMat);
  head.position.set(0, 0.26, 0.04);
  santa.add(head);

  // Fluffy Beard & Moustache
  const beardGeo = new THREE.SphereGeometry(0.13, 12, 10);
  geometries.push(beardGeo);
  const beard = new THREE.Mesh(beardGeo, whiteMat);
  beard.scale.set(1.1, 0.85, 0.8);
  beard.position.set(0, 0.18, 0.11);
  santa.add(beard);

  // Santa Hat + White Brim + Pom-pom
  const hatGeo = new THREE.ConeGeometry(0.14, 0.26, 12);
  geometries.push(hatGeo);
  const hat = new THREE.Mesh(hatGeo, redMat);
  hat.position.set(-0.04, 0.42, 0);
  hat.rotation.z = 0.28;
  santa.add(hat);

  const brimGeo = new THREE.TorusGeometry(0.14, 0.035, 8, 16);
  geometries.push(brimGeo);
  const brim = new THREE.Mesh(brimGeo, whiteMat);
  brim.rotation.x = Math.PI * 0.5;
  brim.position.set(0, 0.34, 0.03);
  santa.add(brim);

  const pomGeo = new THREE.SphereGeometry(0.045, 10, 8);
  geometries.push(pomGeo);
  const pom = new THREE.Mesh(pomGeo, whiteMat);
  pom.position.set(-0.12, 0.54, -0.02);
  santa.add(pom);

  // Little Sack of Cookies
  const sackGeo = new THREE.SphereGeometry(0.14, 12, 10);
  geometries.push(sackGeo);
  const sack = new THREE.Mesh(sackGeo, goldMat);
  sack.scale.set(1, 1.2, 0.9);
  sack.position.set(0.19, 0.06, -0.06);
  santa.add(sack);

  // Arms & Legs
  const limbGeo = new THREE.CapsuleGeometry(0.055, 0.14, 4, 8);
  geometries.push(limbGeo);
  for (const [lx, ly, lz, rz] of [
    [-0.18, 0.1, 0.08, 0.9],
    [0.18, 0.12, 0.08, -0.8],
    [-0.09, -0.22, 0.04, 0.2],
    [0.09, -0.22, 0.04, -0.2],
  ] as Array<[number, number, number, number]>) {
    const limb = new THREE.Mesh(limbGeo, redMat);
    limb.position.set(lx, ly, lz);
    limb.rotation.z = rz;
    santa.add(limb);
  }

  return santa;
}

export function createGingerbreadHouse3D(
  maxAnisotropy: number,
): GingerbreadHouse3DHandle {
  const root = new THREE.Group();
  const geometries: THREE.BufferGeometry[] = [];
  const materials: THREE.Material[] = [];
  const textures: THREE.Texture[] = [];

  // Procedural Materials (Baked Gingerbread + Satin Royal Icing + Bricks + Gold Bells + Glass Door)
  const cookieTex = createGingerbreadCookieTexture(maxAnisotropy, false);
  const shingleTex = createGingerbreadCookieTexture(maxAnisotropy, true);
  const brickTex = createBrickIcingTexture(maxAnisotropy);
  const flagTex = createMerryChristmasBannerTexture('#C6382E', '#FFFDF8', '#F6D88C', maxAnisotropy);
  const glassDoorTex = createMerryChristmasBannerTexture('rgba(225, 240, 248, 0.4)', '#D9AF52', '#FFFFFF', maxAnisotropy);
  textures.push(cookieTex, shingleTex, brickTex, flagTex, glassDoorTex);

  const cookieMat = new THREE.MeshStandardMaterial({ map: cookieTex, roughness: 0.88, metalness: 0.02 });
  const shingleMat = new THREE.MeshStandardMaterial({ map: shingleTex, roughness: 0.82, metalness: 0.02 });
  const brickMat = new THREE.MeshStandardMaterial({ map: brickTex, roughness: 0.82, metalness: 0.02 });
  const icingMat = new THREE.MeshStandardMaterial({ color: 0xfbfbfc, roughness: 0.42, metalness: 0.02 });
  const pineMat = new THREE.MeshStandardMaterial({ color: 0x35583e, roughness: 0.85, metalness: 0.0 });
  const redMat = new THREE.MeshStandardMaterial({ color: 0xc93b32, roughness: 0.45, metalness: 0.05 });
  const skinMat = new THREE.MeshStandardMaterial({ color: 0xf6c9ad, roughness: 0.65, metalness: 0.0 });
  const goldMat = new THREE.MeshStandardMaterial({ color: 0xd9a846, roughness: 0.25, metalness: 0.72 });
  const flagMat = new THREE.MeshStandardMaterial({ map: flagTex, roughness: 0.55, metalness: 0.05 });
  const doorGlassMat = new THREE.MeshPhysicalMaterial({
    map: glassDoorTex,
    transparent: true,
    opacity: 0.86,
    roughness: 0.14,
    metalness: 0.08,
    clearcoat: 1.0,
    side: THREE.DoubleSide,
  });

  // Grease-Pencil Boiling Outline Shaders matching the Gift Box terracotta ink (#D96B4F)
  const inkLineMat = createGreasePencilLineMaterial(0xd96b4f, 0.011, 0.94);
  const inkHullMat = createGreasePencilHullMaterial(0xd96b4f, 0.024, 0.008, 0.9);
  const boilShaders = [inkLineMat, inkHullMat];

  materials.push(
    cookieMat,
    shingleMat,
    brickMat,
    icingMat,
    pineMat,
    redMat,
    skinMat,
    goldMat,
    flagMat,
    doorGlassMat,
    inkLineMat,
    inkHullMat,
  );

  const attachCreaseOutline = (geo: THREE.BufferGeometry, target: THREE.Object3D, threshold = 24) => {
    const raw = new THREE.EdgesGeometry(geo, threshold);
    const sub = subdivideEdgesGeometry(raw, 0.22);
    raw.dispose();
    geometries.push(sub);
    target.add(new THREE.LineSegments(sub, inkLineMat));
  };

  const attachSilhouetteHull = (mesh: THREE.Mesh) => {
    if (mesh.material === inkHullMat || mesh.userData.isSilhouetteHull) return;
    const hull = new THREE.Mesh(mesh.geometry, inkHullMat);
    hull.userData.isSilhouetteHull = true;
    mesh.add(hull);
  };

  // 1. Organic Cookie Base Slab + Snowy Royal-Icing Ground Blanket (grounded cleanly at y = 0)
  const baseShape = new THREE.Shape();
  baseShape.moveTo(-2.7, -1.6);
  baseShape.bezierCurveTo(-2.95, -0.4, -2.95, 1.35, -1.85, 1.85);
  baseShape.bezierCurveTo(-0.85, 2.25, -0.55, 1.75, 0.2, 1.95);
  baseShape.bezierCurveTo(1.1, 2.25, 2.35, 1.95, 2.45, 0.85);
  baseShape.bezierCurveTo(2.55, -0.25, 2.15, -1.65, 0.7, -1.85);
  baseShape.bezierCurveTo(-0.6, -2.0, -2.2, -2.1, -2.7, -1.6);

  const cookieBaseGeo = new THREE.ExtrudeGeometry(baseShape, {
    depth: 0.11,
    bevelEnabled: true,
    bevelThickness: 0.03,
    bevelSize: 0.03,
    bevelSegments: 2,
  });
  geometries.push(cookieBaseGeo);
  const cookieBaseMesh = new THREE.Mesh(cookieBaseGeo, cookieMat);
  cookieBaseMesh.rotation.x = -Math.PI / 2;
  cookieBaseMesh.position.y = 0.03;
  cookieBaseMesh.receiveShadow = true;
  cookieBaseMesh.castShadow = true;
  attachSilhouetteHull(cookieBaseMesh);
  root.add(cookieBaseMesh);

  const snowBaseGeo = new THREE.ExtrudeGeometry(baseShape, {
    depth: 0.06,
    bevelEnabled: true,
    bevelThickness: 0.035,
    bevelSize: 0.025,
    bevelSegments: 2,
  });
  geometries.push(snowBaseGeo);
  const snowBaseMesh = new THREE.Mesh(snowBaseGeo, icingMat);
  snowBaseMesh.rotation.x = -Math.PI / 2;
  snowBaseMesh.position.y = 0.15;
  snowBaseMesh.scale.set(0.97, 0.97, 1);
  snowBaseMesh.receiveShadow = true;
  attachSilhouetteHull(snowBaseMesh);
  root.add(snowBaseMesh);

  const floorY = 0.22;

  // 2. L-Shaped Gingerbread Cottage Body
  // Main Left Wing (taller wing facing forward +Z & left -X)
  const mainW = 2.15;
  const mainH = 1.68;
  const mainD = 2.35;
  const mainBodyGeo = new THREE.BoxGeometry(mainW, mainH, mainD);
  geometries.push(mainBodyGeo);
  const mainBody = new THREE.Mesh(mainBodyGeo, cookieMat);
  mainBody.position.set(-0.55, floorY + mainH * 0.5, -0.15);
  mainBody.castShadow = true;
  mainBody.receiveShadow = true;
  attachCreaseOutline(mainBodyGeo, mainBody);
  root.add(mainBody);

  // Right Front Porch Wing (protruding forward on the right side like reference photo)
  const rightW = 1.52;
  const rightH = 1.38;
  const rightD = 1.78;
  const rightBodyGeo = new THREE.BoxGeometry(rightW, rightH, rightD);
  geometries.push(rightBodyGeo);
  const rightBody = new THREE.Mesh(rightBodyGeo, cookieMat);
  rightBody.position.set(1.05, floorY + rightH * 0.5, 0.42);
  rightBody.castShadow = true;
  rightBody.receiveShadow = true;
  attachCreaseOutline(rightBodyGeo, rightBody);
  root.add(rightBody);

  // White Royal-Icing Corner Columns (piped vertical icing edges)
  const colGeo = new THREE.CylinderGeometry(0.065, 0.075, mainH + 0.06, 8);
  geometries.push(colGeo);
  for (const [cx, cz] of [
    [-1.62, 1.02],
    [0.52, 1.02],
    [-1.62, -1.32],
    [0.52, -1.32],
  ] as Array<[number, number]>) {
    const col = new THREE.Mesh(colGeo, icingMat);
    col.position.set(cx, floorY + mainH * 0.5, cz);
    root.add(col);
  }
  const colRightGeo = new THREE.CylinderGeometry(0.06, 0.07, rightH + 0.05, 8);
  geometries.push(colRightGeo);
  for (const [cx, cz] of [
    [1.81, 1.31],
    [0.29, 1.31],
    [1.81, -0.47],
  ] as Array<[number, number]>) {
    const col = new THREE.Mesh(colRightGeo, icingMat);
    col.position.set(cx, floorY + rightH * 0.5, cz);
    root.add(col);
  }

  // 3. Pitched Roofs (Left Wing Tall Gable + Right Wing Front Gable) with Scalloped Shingles + Snow Drips
  const buildGableRoofWing = (
    w: number,
    d: number,
    wallTopY: number,
    peakH: number,
    centerX: number,
    centerZ: number,
  ) => {
    const gShape = new THREE.Shape();
    gShape.moveTo(-w * 0.5, 0);
    gShape.lineTo(w * 0.5, 0);
    gShape.lineTo(0, peakH);
    gShape.closePath();

    const gGeo = new THREE.ExtrudeGeometry(gShape, { depth: d, bevelEnabled: false });
    geometries.push(gGeo);
    const gMesh = new THREE.Mesh(gGeo, cookieMat);
    gMesh.position.set(centerX, wallTopY, centerZ - d * 0.5);
    gMesh.castShadow = true;
    gMesh.receiveShadow = true;
    root.add(gMesh);

    // Overhanging Cookie Shingle Slopes
    const slopeLen = Math.hypot(w * 0.5 + 0.16, peakH + 0.08);
    const slopeAngle = Math.atan2(peakH, w * 0.5);
    const roofBoardGeo = new THREE.BoxGeometry(slopeLen, 0.08, d + 0.28);
    geometries.push(roofBoardGeo);

    const snowDripGeo = buildExtrudedSnowDripSlab(d + 0.34, slopeLen * 0.56, 0.075, 0.24);
    geometries.push(snowDripGeo);

    for (const side of [-1, 1]) {
      const slopeGroup = new THREE.Group();
      slopeGroup.position.set(centerX + side * (w * 0.25 + 0.04), wallTopY + peakH * 0.5 + 0.04, centerZ);
      slopeGroup.rotation.z = -side * slopeAngle;

      const board = new THREE.Mesh(roofBoardGeo, shingleMat);
      board.castShadow = true;
      board.receiveShadow = true;
      attachCreaseOutline(roofBoardGeo, board);
      slopeGroup.add(board);

      // Thick royal-icing snow blanket draped from ridge halfway down over scalloped shingles
      const snowBlanket = new THREE.Mesh(snowDripGeo, icingMat);
      snowBlanket.rotation.order = 'YXZ';
      snowBlanket.rotation.x = -Math.PI * 0.5;
      snowBlanket.rotation.y = side * (Math.PI * 0.5);
      snowBlanket.position.set(side * slopeLen * 0.14, 0.055, 0);
      snowBlanket.castShadow = true;
      attachSilhouetteHull(snowBlanket);
      slopeGroup.add(snowBlanket);

      root.add(slopeGroup);
    }

    // Thick piped white icing ridge & front/back eave trim
    const ridgeGeo = new THREE.CylinderGeometry(0.08, 0.08, d + 0.32, 10);
    geometries.push(ridgeGeo);
    const ridge = new THREE.Mesh(ridgeGeo, icingMat);
    ridge.rotation.x = Math.PI * 0.5;
    ridge.position.set(centerX, wallTopY + peakH + 0.06, centerZ);
    root.add(ridge);

    const eavePipeGeo = new THREE.CylinderGeometry(0.065, 0.065, slopeLen + 0.08, 8);
    geometries.push(eavePipeGeo);
    for (const zSide of [-1, 1]) {
      for (const xSide of [-1, 1]) {
        const ep = new THREE.Mesh(eavePipeGeo, icingMat);
        ep.position.set(
          centerX + xSide * (w * 0.25 + 0.04),
          wallTopY + peakH * 0.5 + 0.04,
          centerZ + zSide * (d * 0.5 + 0.12),
        );
        ep.rotation.z = -xSide * slopeAngle + Math.PI * 0.5;
        root.add(ep);
      }
    }

    // Golden Jingle Bell hanging under the front gable peak
    const bellGeo = new THREE.ConeGeometry(0.08, 0.13, 12);
    const bowGeo = new THREE.SphereGeometry(0.05, 8, 8);
    geometries.push(bellGeo, bowGeo);
    const bell = new THREE.Mesh(bellGeo, goldMat);
    bell.position.set(centerX, wallTopY + peakH - 0.32, centerZ + d * 0.5 + 0.14);
    root.add(bell);
    const bellBow = new THREE.Mesh(bowGeo, redMat);
    bellBow.position.set(centerX, wallTopY + peakH - 0.22, centerZ + d * 0.5 + 0.14);
    root.add(bellBow);
  };

  buildGableRoofWing(mainW, mainD, floorY + mainH, 1.18, -0.55, -0.15);
  buildGableRoofWing(rightW, rightD, floorY + rightH, 0.92, 1.05, 0.42);

  // 4. Central Steeple / Brick Bell Tower (iconic tallest silhouette from reference photo!)
  const towerX = 0.08;
  const towerZ = -0.35;
  const towerBaseY = floorY + mainH + 0.42;

  // Lower gingerbread base with thick wavy dripping white icing
  const towerLowerGeo = new THREE.BoxGeometry(1.06, 0.85, 1.06);
  geometries.push(towerLowerGeo);
  const towerLower = new THREE.Mesh(towerLowerGeo, cookieMat);
  towerLower.position.set(towerX, towerBaseY + 0.42, towerZ);
  towerLower.castShadow = true;
  attachCreaseOutline(towerLowerGeo, towerLower);
  root.add(towerLower);

  const towerCapGeo = new THREE.BoxGeometry(1.16, 0.22, 1.16);
  geometries.push(towerCapGeo);
  const towerCap = new THREE.Mesh(towerCapGeo, icingMat);
  towerCap.position.set(towerX, towerBaseY + 0.88, towerZ);
  attachCreaseOutline(towerCapGeo, towerCap);
  root.add(towerCap);

  // Icing drips around lower tower
  const dropGeo = new THREE.CapsuleGeometry(0.06, 0.18, 4, 8);
  geometries.push(dropGeo);
  for (let side = 0; side < 4; side++) {
    const ang = (side * Math.PI) / 2;
    for (const offset of [-0.34, 0, 0.34]) {
      const drop = new THREE.Mesh(dropGeo, icingMat);
      const r = 0.56;
      drop.position.set(
        towerX + Math.sin(ang) * r + Math.cos(ang) * offset,
        towerBaseY + 0.72 - Math.abs(offset) * 0.12,
        towerZ + Math.cos(ang) * r - Math.sin(ang) * offset,
      );
      attachSilhouetteHull(drop);
      root.add(drop);
    }
  }

  // Middle Brick Tower Section
  const brickY = towerBaseY + 0.98;
  const brickGeo = new THREE.BoxGeometry(0.86, 0.72, 0.86);
  geometries.push(brickGeo);
  const brickMesh = new THREE.Mesh(brickGeo, brickMat);
  brickMesh.position.set(towerX, brickY + 0.36, towerZ);
  brickMesh.castShadow = true;
  attachCreaseOutline(brickGeo, brickMesh);
  root.add(brickMesh);

  // Tower Steeple Pyramid Roof + Snow Cap + Red "Merry Christmas" Flag
  const steepleY = brickY + 0.72;
  const steepleGeo = new THREE.ConeGeometry(0.76, 0.92, 4);
  geometries.push(steepleGeo);
  const steeple = new THREE.Mesh(steepleGeo, shingleMat);
  steeple.rotation.y = Math.PI / 4;
  steeple.position.set(towerX, steepleY + 0.46, towerZ);
  steeple.castShadow = true;
  attachCreaseOutline(steepleGeo, steeple);
  root.add(steeple);

  const steepleSnowGeo = new THREE.ConeGeometry(0.54, 0.66, 4);
  geometries.push(steepleSnowGeo);
  const steepleSnow = new THREE.Mesh(steepleSnowGeo, icingMat);
  steepleSnow.rotation.y = Math.PI / 4;
  steepleSnow.position.set(towerX, steepleY + 0.62, towerZ);
  attachCreaseOutline(steepleSnowGeo, steepleSnow);
  root.add(steepleSnow);

  // Top Flagpole & Red "Merry Christmas" Banner
  const poleGeo = new THREE.CylinderGeometry(0.022, 0.022, 0.42, 8);
  const flagGeo = new THREE.BoxGeometry(0.52, 0.24, 0.03);
  geometries.push(poleGeo, flagGeo);
  const pole = new THREE.Mesh(poleGeo, icingMat);
  pole.position.set(towerX, steepleY + 1.05, towerZ);
  root.add(pole);

  const flag = new THREE.Mesh(flagGeo, flagMat);
  flag.position.set(towerX + 0.14, steepleY + 1.18, towerZ);
  flag.castShadow = true;
  attachCreaseOutline(flagGeo, flag);
  root.add(flag);

  // 5. Climbing Santa Claus on Front-Left Roof + Toy Train + Frosted Pine Groves
  const santa = buildClimbingSanta(redMat, icingMat, skinMat, goldMat, geometries);
  santa.scale.setScalar(1.15);
  santa.position.set(-0.9, floorY + mainH + 0.98, 0.56);
  santa.rotation.set(-0.42, 0.22, 0.45);
  const santaMeshes: THREE.Mesh[] = [];
  santa.traverse((child) => {
    if (child instanceof THREE.Mesh) {
      santaMeshes.push(child);
    }
  });
  for (const m of santaMeshes) {
    attachSilhouetteHull(m);
  }
  root.add(santa);

  // Frosted Pine Trees Cluster (left snow mound + right corner)
  const treeConfigs: Array<[number, number, number, number]> = [
    [-2.25, 0.45, 0.96, 0.28],
    [-1.98, 0.88, 0.74, 0.23],
    [-2.42, -0.05, 0.84, 0.25],
    [-2.05, -0.45, 0.68, 0.21],
    [2.08, 0.32, 0.76, 0.22],
  ];
  for (const [tx, tz, th, tr] of treeConfigs) {
    const t = buildFrostedPineTree(th, tr, pineMat, icingMat, geometries);
    t.position.set(tx, floorY - 0.01, tz);
    const treeMeshes: THREE.Mesh[] = [];
    t.traverse((child) => {
      if (child instanceof THREE.Mesh) {
        treeMeshes.push(child);
      }
    });
    for (const m of treeMeshes) {
      attachSilhouetteHull(m);
    }
    root.add(t);
  }

  // Cute Miniature Christmas Train in Courtyard Snow
  const trainCarGeo = new THREE.BoxGeometry(0.26, 0.2, 0.2);
  const wheelGeo = new THREE.CylinderGeometry(0.055, 0.055, 0.22, 10);
  geometries.push(trainCarGeo, wheelGeo);
  for (let c = 0; c < 2; c++) {
    const car = new THREE.Mesh(trainCarGeo, c === 0 ? redMat : goldMat);
    car.position.set(-0.08 + c * 0.32, floorY + 0.14, 1.38 + c * 0.05);
    car.rotation.y = 0.22;
    car.castShadow = true;
    attachCreaseOutline(trainCarGeo, car);
    root.add(car);
    const w = new THREE.Mesh(wheelGeo, icingMat);
    w.rotation.x = Math.PI * 0.5;
    w.position.set(-0.08 + c * 0.32, floorY + 0.06, 1.38 + c * 0.05);
    root.add(w);
  }

  // Arched Clear Glass Front Door ("Merry Christmas" gold calligraphy) on Right Gable Front
  const doorW = 0.64;
  const doorH = 0.92;
  const doorArchGeo = new THREE.PlaneGeometry(doorW, doorH);
  const doorFrameGeo = new THREE.TorusGeometry(doorW * 0.5, 0.045, 8, 16, Math.PI);
  geometries.push(doorArchGeo, doorFrameGeo);
  const doorGlass = new THREE.Mesh(doorArchGeo, doorGlassMat);
  doorGlass.position.set(1.05, floorY + doorH * 0.5 + 0.02, 0.42 + rightD * 0.5 + 0.03);
  root.add(doorGlass);

  const doorRim = new THREE.Mesh(doorFrameGeo, icingMat);
  doorRim.position.set(1.05, floorY + doorH * 0.58, 0.42 + rightD * 0.5 + 0.04);
  root.add(doorRim);

  // Two tiny cookie stepping pebbles by the front door
  const pebbleGeo = new THREE.SphereGeometry(0.065, 10, 8);
  geometries.push(pebbleGeo);
  for (const px of [0.85, 1.24]) {
    const pebble = new THREE.Mesh(pebbleGeo, cookieMat);
    pebble.scale.set(1.2, 0.55, 1);
    pebble.position.set(px, floorY + 0.03, 1.56);
    root.add(pebble);
  }

  // 6. Six Interactive Clickable Normal Windows Integrated Across the Cottage
  const windowMeshes: THREE.Mesh[] = [];
  const windowMaterials: THREE.MeshStandardMaterial[] = [];

  const archedWinTex = createGingerbreadWindowTexture(maxAnisotropy, true);
  const rectWinTex = createGingerbreadWindowTexture(maxAnisotropy, false);
  textures.push(archedWinTex, rectWinTex);

  interface WinPlacement {
    isArched?: boolean;
    w: number;
    h: number;
    pos: [number, number, number];
    rotY: number;
  }

  const placements: WinPlacement[] = [
    {
      isArched: true,
      w: 0.94,
      h: 1.32,
      pos: [-0.56, floorY + 0.88, -0.15 + mainD * 0.5 + 0.025],
      rotY: 0,
    },
    {
      w: 0.52,
      h: 0.56,
      pos: [0.27, floorY + 0.54, 0.86],
      rotY: -Math.PI * 0.5,
    },
    {
      w: 0.46,
      h: 0.52,
      pos: [0.27, floorY + 1.02, 0.42],
      rotY: -Math.PI * 0.5,
    },
    {
      w: 0.62,
      h: 0.62,
      pos: [1.05 + rightW * 0.5 + 0.025, floorY + 0.72, 0.42],
      rotY: Math.PI * 0.5,
    },
    {
      w: 0.68,
      h: 0.68,
      pos: [-0.55 - mainW * 0.5 - 0.025, floorY + 0.92, -0.15],
      rotY: -Math.PI * 0.5,
    },
    {
      isArched: true,
      w: 0.82,
      h: 1.12,
      pos: [-0.55, floorY + 0.86, -0.15 - mainD * 0.5 - 0.025],
      rotY: Math.PI,
    },
  ];

  placements.forEach((p, idx) => {
    const presetId = PRESETS[idx]?.id ?? PRESETS[0].id;
    const wTex = p.isArched ? archedWinTex : rectWinTex;

    const wMat = new THREE.MeshStandardMaterial({
      map: wTex,
      emissive: new THREE.Color(0xffe1a8),
      emissiveMap: wTex,
      emissiveIntensity: 0.22,
      roughness: 0.26,
      metalness: 0.05,
    });
    windowMaterials.push(wMat);
    materials.push(wMat);

    const geo = new THREE.PlaneGeometry(p.w, p.h);
    geometries.push(geo);
    const mesh = new THREE.Mesh(geo, wMat);
    mesh.position.set(...p.pos);
    mesh.rotation.y = p.rotY;
    mesh.userData = { windowIndex: idx, presetId, isArched: Boolean(p.isArched) };
    attachCreaseOutline(geo, mesh);
    root.add(mesh);
    windowMeshes.push(mesh);
  });

  const setHoveredWindow = (hoveredIdx: number | null) => {
    for (let i = 0; i < windowMaterials.length; i++) {
      const hovered = hoveredIdx === i;
      windowMaterials[i].emissiveIntensity = hovered ? 0.58 : 0.22;
      windowMaterials[i].emissive.setHex(hovered ? 0xfff3cc : 0xffe1a8);
    }
  };

  const updateSketchTime = (elapsedSec: number) => {
    const step = Math.floor(elapsedSec * 7.0);
    for (const s of boilShaders) {
      s.uniforms.uBoilStep.value = step;
    }
  };

  const dispose = () => {
    for (const g of geometries) g.dispose();
    for (const m of materials) m.dispose();
    for (const t of textures) t.dispose();
  };

  return { root, windowMeshes, setHoveredWindow, updateSketchTime, dispose };
}

/* -------------------------------------------------------------------------- */
/*  3D Gift Box with Upward Lid Opening + 4-Wall Outward Unfolding            */
/* -------------------------------------------------------------------------- */

interface SatinRibbonBow3DHandle {
  group: THREE.Group;
  setUntieProgress: (untieProgress: number) => void;
  hitTargets: THREE.Object3D[];
  geometries: THREE.BufferGeometry[];
}

function createRibbonStripEdgeGeometry(
  stripGeo: THREE.BufferGeometry,
  frameCount: number,
): THREE.BufferGeometry {
  const lineGeo = new THREE.BufferGeometry();
  lineGeo.setAttribute('position', stripGeo.attributes.position);
  const indices: number[] = [];
  for (let i = 0; i < frameCount - 1; i++) {
    const a = i * 4;
    const b = (i + 1) * 4;
    // Trace top-left, top-right, bottom-right, and bottom-left ribbon borders
    indices.push(a + 0, b + 0);
    indices.push(a + 1, b + 1);
    indices.push(a + 2, b + 2);
    indices.push(a + 3, b + 3);
  }
  const e = (frameCount - 1) * 4;
  indices.push(0, 1, 1, 2, 2, 3, 3, 0);
  indices.push(e + 0, e + 1, e + 1, e + 2, e + 2, e + 3, e + 3, e + 0);
  lineGeo.setIndex(indices);
  if (stripGeo.boundingSphere) {
    lineGeo.boundingSphere = stripGeo.boundingSphere.clone();
  }
  return lineGeo;
}

function buildSatinRibbonBow3D(
  material: THREE.Material,
  edgeMat: THREE.ShaderMaterial,
  lidWidth: number,
  skirtHeight: number,
): SatinRibbonBow3DHandle {
  const group = new THREE.Group();
  const geometries: THREE.BufferGeometry[] = [];
  const hitTargets: THREE.Object3D[] = [];

  const attachStaticStrapEdge = (geo: THREE.BufferGeometry, parent: THREE.Object3D) => {
    const raw = new THREE.EdgesGeometry(geo, 26);
    const sub = subdivideEdgesGeometry(raw, 0.25);
    raw.dispose();
    geometries.push(sub);
    parent.add(new THREE.LineSegments(sub, edgeMat));
  };

  // 1. Fixed satin cross-straps hugging the lid top & skirts (never detach when bow unties)
  const strapXFrames = buildLidCrossStrapFrames('x', lidWidth, skirtHeight);
  const strapXGeo = buildOrUpdateRibbonStripGeometry(strapXFrames, STRAP_WIDTH, STRAP_THICK, {});
  geometries.push(strapXGeo);
  const strapX = new THREE.Mesh(strapXGeo, material);
  strapX.castShadow = true;
  strapX.receiveShadow = true;
  strapX.userData = { part: 'ribbon-strap-x' };
  attachStaticStrapEdge(strapXGeo, strapX);
  hitTargets.push(strapX);
  group.add(strapX);

  const strapZFrames = buildLidCrossStrapFrames('z', lidWidth, skirtHeight);
  const strapZGeo = buildOrUpdateRibbonStripGeometry(strapZFrames, STRAP_WIDTH, STRAP_THICK, {});
  geometries.push(strapZGeo);
  const strapZ = new THREE.Mesh(strapZGeo, material);
  strapZ.castShadow = true;
  strapZ.receiveShadow = true;
  strapZ.userData = { part: 'ribbon-strap-z' };
  attachStaticStrapEdge(strapZGeo, strapZ);
  hitTargets.push(strapZ);
  group.add(strapZ);

  // 2. Dynamic flat-ribbon slip-bow knot strands (under-strand, over-strand, center collar)
  const initialPose = computeBowKnotPose(0);

  const leftGeo = buildOrUpdateRibbonStripGeometry(
    initialPose.leftStrand,
    BOW_RIBBON_WIDTH,
    BOW_RIBBON_THICK,
    { swallowtailTip: true },
  );
  const rightGeo = buildOrUpdateRibbonStripGeometry(
    initialPose.rightStrand,
    BOW_RIBBON_WIDTH,
    BOW_RIBBON_THICK,
    { swallowtailTip: true },
  );
  const collarGeo = buildOrUpdateRibbonStripGeometry(
    initialPose.knotCollar,
    BOW_RIBBON_WIDTH * 0.94,
    BOW_RIBBON_THICK,
    {},
  );

  const leftEdgeGeo = createRibbonStripEdgeGeometry(leftGeo, initialPose.leftStrand.length);
  const rightEdgeGeo = createRibbonStripEdgeGeometry(rightGeo, initialPose.rightStrand.length);
  const collarEdgeGeo = createRibbonStripEdgeGeometry(collarGeo, initialPose.knotCollar.length);

  geometries.push(leftGeo, rightGeo, collarGeo, leftEdgeGeo, rightEdgeGeo, collarEdgeGeo);

  const makeDynamicRibbonMesh = (
    geo: THREE.BufferGeometry,
    edgeGeo: THREE.BufferGeometry,
    partName: string,
  ) => {
    const mesh = new THREE.Mesh(geo, material);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    mesh.userData = { part: partName };
    const edgeLines = new THREE.LineSegments(edgeGeo, edgeMat);
    mesh.add(edgeLines);
    hitTargets.push(mesh);
    group.add(mesh);
    return mesh;
  };

  makeDynamicRibbonMesh(leftGeo, leftEdgeGeo, 'ribbon-strand-left');
  makeDynamicRibbonMesh(rightGeo, rightEdgeGeo, 'ribbon-strand-right');
  makeDynamicRibbonMesh(collarGeo, collarEdgeGeo, 'ribbon-knot-collar');

  const syncLineBounds = (src: THREE.BufferGeometry, dst: THREE.BufferGeometry) => {
    if (src.boundingSphere) {
      if (!dst.boundingSphere) dst.boundingSphere = new THREE.Sphere();
      dst.boundingSphere.copy(src.boundingSphere);
    }
  };

  let lastAppliedU = -1;
  const setUntieProgress = (untieProgress: number) => {
    const u = Math.max(0, Math.min(1, untieProgress));
    if (Math.abs(u - lastAppliedU) < 1e-4) return;
    lastAppliedU = u;

    const pose = computeBowKnotPose(u);
    buildOrUpdateRibbonStripGeometry(pose.leftStrand, BOW_RIBBON_WIDTH, BOW_RIBBON_THICK, {
      swallowtailTip: true,
      existing: leftGeo,
    });
    buildOrUpdateRibbonStripGeometry(pose.rightStrand, BOW_RIBBON_WIDTH, BOW_RIBBON_THICK, {
      swallowtailTip: true,
      existing: rightGeo,
    });
    buildOrUpdateRibbonStripGeometry(pose.knotCollar, BOW_RIBBON_WIDTH * 0.94, BOW_RIBBON_THICK, {
      existing: collarGeo,
    });

    syncLineBounds(leftGeo, leftEdgeGeo);
    syncLineBounds(rightGeo, rightEdgeGeo);
    syncLineBounds(collarGeo, collarEdgeGeo);
  };

  return {
    group,
    setUntieProgress,
    hitTargets,
    geometries,
  };
}

export interface GiftBox3DHandle {
  root: THREE.Group;
  boxStructureGroup: THREE.Group;
  lidGroup: THREE.Group;
  ribbonGroup: THREE.Group;
  flaps: {
    front: THREE.Group;
    back: THREE.Group;
    left: THREE.Group;
    right: THREE.Group;
  };
  houseMount: THREE.Group;
  nestedHouse: GingerbreadHouse3DHandle;
  hitMeshes: THREE.Object3D[];
  setRibbonState: (untieProgress: number) => void;
  setBoxOpacity: (alpha: number) => void;
  updateSketchTime: (elapsedSec: number) => void;
  dispose: () => void;
}

export function createGiftBox3D(
  maxAnisotropy: number,
): GiftBox3DHandle {
  const root = new THREE.Group();
  const boxStructureGroup = new THREE.Group();
  root.add(boxStructureGroup);

  const geometries: THREE.BufferGeometry[] = [];
  const materials: THREE.Material[] = [];
  const textures: THREE.Texture[] = [];

  const wallTex = createCardPanelTexture(
    { bg: '#FFFDF8', ribbonVertical: true, doubleBorder: false },
    maxAnisotropy,
  );
  const innerTex = createCardPanelTexture({ bg: '#FAF7F1', doubleBorder: true }, maxAnisotropy);
  const lidTopTex = createCardPanelTexture(
    { bg: '#FFFDF8', ribbonHorizontal: false, ribbonVertical: false, doubleBorder: true },
    maxAnisotropy,
  );
  const tagTex = createHangTagTexture('SNOW', 'GIFT', maxAnisotropy);
  textures.push(wallTex, innerTex, lidTopTex, tagTex);

  const wallOuterMat = new THREE.MeshStandardMaterial({ map: wallTex, roughness: 0.78, metalness: 0.0, transparent: true });
  const wallInnerMat = new THREE.MeshStandardMaterial({ map: innerTex, roughness: 0.88, metalness: 0.0, transparent: true });
  const lidTopMat = new THREE.MeshStandardMaterial({ map: lidTopTex, roughness: 0.75, metalness: 0.0, transparent: true });
  const ribbonMat = new THREE.MeshStandardMaterial({
    color: 0xd96b4f,
    roughness: 0.40,
    metalness: 0.08,
    transparent: true,
    side: THREE.DoubleSide,
  });
  const tagMat = new THREE.MeshStandardMaterial({ map: tagTex, roughness: 0.65, metalness: 0.0, transparent: true });
  const edgeMat = createGreasePencilLineMaterial(0xd96b4f, 0.011, 0.94);
  const ribbonEdgeMat = createGreasePencilLineMaterial(0xb0482f, 0.008, 0.92);
  materials.push(wallOuterMat, wallInnerMat, lidTopMat, ribbonMat, tagMat, edgeMat, ribbonEdgeMat);

  const addEdges = (geo: THREE.BufferGeometry, parent: THREE.Object3D) => {
    const raw = new THREE.EdgesGeometry(geo, 22);
    const sub = subdivideEdgesGeometry(raw, 0.22);
    raw.dispose();
    geometries.push(sub);
    parent.add(new THREE.LineSegments(sub, edgeMat));
  };

  const boxSize = 3.6;
  const wallHeight = 2.95;
  const wallThick = 0.12;
  const half = boxSize * 0.5;

  const baseGeo = new THREE.BoxGeometry(boxSize, 0.14, boxSize);
  geometries.push(baseGeo);
  const baseMesh = new THREE.Mesh(baseGeo, wallInnerMat);
  baseMesh.position.y = 0.07;
  baseMesh.receiveShadow = true;
  baseMesh.castShadow = true;
  addEdges(baseGeo, baseMesh);
  boxStructureGroup.add(baseMesh);

  // Nested Sculptural 3D Gingerbread House nestled cleanly inside the box (reused seamlessly after opening!)
  const nestedHouse = createGingerbreadHouse3D(maxAnisotropy);
  const houseMount = new THREE.Group();
  houseMount.position.set(0, 0.14, 0);
  houseMount.scale.setScalar(0.45);
  houseMount.add(nestedHouse.root);
  root.add(houseMount);

  const hitMeshes: THREE.Object3D[] = [baseMesh];

  const makeWall = (
    name: 'front' | 'back' | 'left' | 'right',
    pivotPos: [number, number, number],
    meshPos: [number, number, number],
    dims: [number, number, number],
    outerMatIndex: number,
  ) => {
    const pivot = new THREE.Group();
    pivot.position.set(...pivotPos);
    const geo = new THREE.BoxGeometry(...dims);
    geometries.push(geo);
    const mats = Array.from({ length: 6 }, (_, idx) => (idx === outerMatIndex ? wallOuterMat : wallInnerMat));
    const mesh = new THREE.Mesh(geo, mats);
    mesh.position.set(...meshPos);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    mesh.userData = { part: `wall-${name}` };
    addEdges(geo, mesh);
    pivot.add(mesh);
    boxStructureGroup.add(pivot);
    hitMeshes.push(mesh);
    return pivot;
  };

  const front = makeWall('front', [0, 0.07, half - wallThick * 0.5], [0, wallHeight * 0.5, 0], [boxSize, wallHeight, wallThick], 4);
  const back = makeWall('back', [0, 0.07, -half + wallThick * 0.5], [0, wallHeight * 0.5, 0], [boxSize, wallHeight, wallThick], 5);
  const left = makeWall('left', [-half + wallThick * 0.5, 0.07, 0], [0, wallHeight * 0.5, 0], [wallThick, wallHeight, boxSize - wallThick * 2], 1);
  const right = makeWall('right', [half - wallThick * 0.5, 0.07, 0], [0, wallHeight * 0.5, 0], [wallThick, wallHeight, boxSize - wallThick * 2], 0);

  // Removable 3D Top Lid
  const lidGroup = new THREE.Group();
  const lidY = 0.07 + wallHeight;
  lidGroup.position.set(0, lidY, 0);

  const lidW = boxSize + 0.24;
  const lidTopGeo = new THREE.BoxGeometry(lidW, 0.14, lidW);
  geometries.push(lidTopGeo);
  const lidTopMesh = new THREE.Mesh(lidTopGeo, [wallInnerMat, wallInnerMat, lidTopMat, wallInnerMat, wallInnerMat, wallInnerMat]);
  lidTopMesh.position.y = 0.06;
  lidTopMesh.castShadow = true;
  lidTopMesh.receiveShadow = true;
  addEdges(lidTopGeo, lidTopMesh);
  lidGroup.add(lidTopMesh);
  hitMeshes.push(lidTopMesh);

  const skirtH = 0.52;
  const skirtFBGeo = new THREE.BoxGeometry(lidW, skirtH, 0.1);
  const skirtLRGeo = new THREE.BoxGeometry(0.1, skirtH, lidW - 0.2);
  geometries.push(skirtFBGeo, skirtLRGeo);

  const skirtPositions: Array<{ geo: THREE.BufferGeometry; pos: [number, number, number]; outerIdx: number }> = [
    { geo: skirtFBGeo, pos: [0, -skirtH * 0.5 + 0.04, lidW * 0.5 - 0.05], outerIdx: 4 },
    { geo: skirtFBGeo, pos: [0, -skirtH * 0.5 + 0.04, -lidW * 0.5 + 0.05], outerIdx: 5 },
    { geo: skirtLRGeo, pos: [-lidW * 0.5 + 0.05, -skirtH * 0.5 + 0.04, 0], outerIdx: 1 },
    { geo: skirtLRGeo, pos: [lidW * 0.5 - 0.05, -skirtH * 0.5 + 0.04, 0], outerIdx: 0 },
  ];
  for (const s of skirtPositions) {
    const mats = Array.from({ length: 6 }, (_, idx) => (idx === s.outerIdx ? wallOuterMat : wallInnerMat));
    const sm = new THREE.Mesh(s.geo, mats);
    sm.position.set(...s.pos);
    sm.castShadow = true;
    addEdges(s.geo, sm);
    lidGroup.add(sm);
    hitMeshes.push(sm);
  }

  const ribbon = buildSatinRibbonBow3D(ribbonMat, ribbonEdgeMat, lidW, skirtH);
  geometries.push(...ribbon.geometries);
  // Mount at lidGroup local origin (0, 0, 0) scale 1 so cross-straps hug y = 0.13 lid surface & skirts directly
  ribbon.group.position.set(0, 0, 0);
  ribbon.group.scale.setScalar(1);
  lidGroup.add(ribbon.group);
  hitMeshes.push(...ribbon.hitTargets);

  const lidTagGeo = new THREE.BoxGeometry(0.76, 0.48, 0.05);
  geometries.push(lidTagGeo);
  const lidTag = new THREE.Mesh(lidTagGeo, tagMat);
  // Positioned cleanly in front-right quadrant well clear of cross-straps and untying right strand tail
  lidTag.position.set(0.95, 0.165, 1.08);
  lidTag.rotation.x = -Math.PI * 0.46;
  lidTag.rotation.z = -0.25;
  lidTag.castShadow = true;
  addEdges(lidTagGeo, lidTag);
  lidGroup.add(lidTag);
  hitMeshes.push(lidTag);

  boxStructureGroup.add(lidGroup);

  const setRibbonState = (untieProgress: number) => {
    ribbon.setUntieProgress(untieProgress);
  };

  const setBoxOpacity = (alpha: number) => {
    const clamped = Math.max(0, Math.min(1, alpha));
    wallOuterMat.opacity = clamped;
    wallInnerMat.opacity = clamped;
    lidTopMat.opacity = clamped;
    tagMat.opacity = clamped;
    ribbonMat.opacity = clamped;
    edgeMat.uniforms.uOpacity.value = clamped * 0.92;
    ribbonEdgeMat.uniforms.uOpacity.value = clamped * 0.92;
    ribbon.group.visible = clamped > 0.01;
    boxStructureGroup.visible = clamped > 0.01;
  };

  const updateSketchTime = (elapsedSec: number) => {
    const step = Math.floor(elapsedSec * 7.0);
    edgeMat.uniforms.uBoilStep.value = step;
    ribbonEdgeMat.uniforms.uBoilStep.value = step;
    nestedHouse.updateSketchTime(elapsedSec);
  };

  const dispose = () => {
    nestedHouse.dispose();
    for (const g of geometries) g.dispose();
    for (const m of materials) m.dispose();
    for (const t of textures) t.dispose();
  };

  return {
    root,
    boxStructureGroup,
    lidGroup,
    ribbonGroup: ribbon.group,
    flaps: { front, back, left, right },
    houseMount,
    nestedHouse,
    hitMeshes,
    setRibbonState,
    setBoxOpacity,
    updateSketchTime,
    dispose,
  };
}

/* -------------------------------------------------------------------------- */
/*  3D Falling Preset Snowflakes & Studio Backdrop                            */
/* -------------------------------------------------------------------------- */

export interface FallingSnow3DHandle {
  group: THREE.Group;
  update: (dt: number) => void;
  rebuildTextures: (flakes: PresetFlakeGraphic[], maxAniso: number) => void;
  dispose: () => void;
}

export function createFallingSnow3D(
  flakes: PresetFlakeGraphic[],
  maxAniso: number,
  count = 20,
): FallingSnow3DHandle {
  const group = new THREE.Group();
  let textures: THREE.Texture[] = [];
  const materials: THREE.SpriteMaterial[] = [];

  interface Particle {
    sprite: THREE.Sprite;
    speed: number;
    swayAmp: number;
    swayFreq: number;
    phase: number;
    baseX: number;
    baseZ: number;
    spinSpeed: number;
  }
  const particles: Particle[] = [];

  const buildTextures = (list: PresetFlakeGraphic[], aniso: number) => {
    const old = textures;
    textures = list.map((f, idx) => createSnowflakeSpriteTexture(f, idx % 3 === 1, aniso));
    particles.forEach((p, idx) => {
      if (textures.length > 0) {
        p.sprite.material.map = textures[idx % textures.length];
        p.sprite.material.needsUpdate = true;
      }
    });
    for (const t of old) t.dispose();
  };

  buildTextures(flakes, maxAniso);

  for (let i = 0; i < count; i++) {
    const mat = new THREE.SpriteMaterial({
      map: textures.length > 0 ? textures[i % textures.length] : null,
      transparent: true,
      opacity: 0.82,
      depthWrite: false,
    });
    materials.push(mat);

    const sprite = new THREE.Sprite(mat);
    const angle = (i / count) * Math.PI * 2 + (i % 3) * 0.4;
    const radius = 3.05 + (i % 5) * 0.62;
    const baseX = Math.cos(angle) * radius;
    const baseZ = Math.sin(angle) * radius;
    const y = 0.6 + ((i * 1.37) % 7.4);
    const size = 0.22 + (i % 4) * 0.05;
    sprite.position.set(baseX, y, baseZ);
    sprite.scale.set(size, size, 1);
    group.add(sprite);

    particles.push({
      sprite,
      speed: 0.65 + (i % 4) * 0.18,
      swayAmp: 0.25 + (i % 3) * 0.12,
      swayFreq: 0.8 + (i % 5) * 0.22,
      phase: i * 1.3,
      baseX,
      baseZ,
      spinSpeed: (i % 2 === 0 ? 1 : -1) * (0.35 + (i % 3) * 0.2),
    });
  }

  let elapsed = 0;
  const update = (dt: number) => {
    elapsed += dt;
    for (const p of particles) {
      p.sprite.position.y -= p.speed * dt;
      if (p.sprite.position.y < 0.2) {
        p.sprite.position.y = 8.8;
      }
      p.sprite.position.x = p.baseX + Math.sin(elapsed * p.swayFreq + p.phase) * p.swayAmp;
      p.sprite.material.rotation += p.spinSpeed * dt;
    }
  };

  const dispose = () => {
    for (const m of materials) m.dispose();
    for (const t of textures) t.dispose();
  };

  return { group, update, rebuildTextures: buildTextures, dispose };
}

export function createSkyStageFloor(
  scene: THREE.Scene,
  isSoftwareGl: boolean,
): { dispose: () => void } {
  scene.background = new THREE.Color(0xd5e7f2);
  scene.fog = new THREE.Fog(0xd5e7f2, 16, 40);

  const hemiLight = new THREE.HemisphereLight(0xf6fbff, 0xebdfd2, 1.05);
  scene.add(hemiLight);

  const keyLight = new THREE.DirectionalLight(0xfff7ed, 1.85);
  keyLight.position.set(7.5, 13, 9.5);
  keyLight.castShadow = !isSoftwareGl;
  keyLight.shadow.mapSize.set(1024, 1024);
  keyLight.shadow.camera.near = 2;
  keyLight.shadow.camera.far = 34;
  keyLight.shadow.camera.left = -8;
  keyLight.shadow.camera.right = 8;
  keyLight.shadow.camera.top = 8;
  keyLight.shadow.camera.bottom = -8;
  keyLight.shadow.bias = -0.0005;
  keyLight.shadow.normalBias = 0.02;
  scene.add(keyLight);

  const rimLight = new THREE.DirectionalLight(0xc2e4f8, 0.92);
  rimLight.position.set(-8, 6, -9);
  scene.add(rimLight);

  const floorGeo = new THREE.CircleGeometry(36, 64);
  const floorMat = new THREE.MeshStandardMaterial({
    color: 0xe3eef5,
    roughness: 0.95,
    metalness: 0.0,
    envMapIntensity: 0.35,
  });
  const floorMesh = new THREE.Mesh(floorGeo, floorMat);
  floorMesh.rotation.x = -Math.PI / 2;
  floorMesh.position.y = 0;
  floorMesh.receiveShadow = true;
  scene.add(floorMesh);

  const cCanvas = document.createElement('canvas');
  cCanvas.width = 256;
  cCanvas.height = 256;
  const cCtx = cCanvas.getContext('2d')!;
  const grad = cCtx.createRadialGradient(128, 128, 18, 128, 128, 126);
  grad.addColorStop(0, 'rgba(92, 62, 52, 0.32)');
  grad.addColorStop(0.55, 'rgba(92, 62, 52, 0.12)');
  grad.addColorStop(1, 'rgba(92, 62, 52, 0)');
  cCtx.fillStyle = grad;
  cCtx.fillRect(0, 0, 256, 256);
  const shadowTex = new THREE.CanvasTexture(cCanvas);

  const shadowGeo = new THREE.CircleGeometry(4.4, 48);
  const shadowMat = new THREE.MeshBasicMaterial({
    map: shadowTex,
    transparent: true,
    depthWrite: false,
  });
  const shadowMesh = new THREE.Mesh(shadowGeo, shadowMat);
  shadowMesh.rotation.x = -Math.PI / 2;
  shadowMesh.position.y = 0.015;
  scene.add(shadowMesh);

  return {
    dispose: () => {
      floorGeo.dispose();
      floorMat.dispose();
      shadowGeo.dispose();
      shadowMat.dispose();
      shadowTex.dispose();
    },
  };
}
