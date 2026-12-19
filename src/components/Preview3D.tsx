import React, { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import {
  BvhTriangleInput,
  buildTriangleBvh,
  extractTrianglesFromGeometry,
} from '../core/cyclesBvh';
import { CyclesPathTracer } from '../core/cyclesPathTracer';
import { signedArea } from '../core/geometry';
import {
  CyclesMaterialSet,
  createContactShadowTexture,
  createCyclesMaterialSet,
  createCyclesStudioEnvironment,
} from '../core/materials3d';
import { useStudio } from '../state/store';
import { Material3D, Point } from '../types';

type RenderEngine3D = 'cycles-raytrace' | 'realtime-raster';

const MATERIAL_OPTIONS: Array<{ id: Material3D; label: string; spec: string }> = [
  { id: 'acrylic', label: '亚克力', spec: 'PMMA 光学透明折射 · IOR 1.49 · 焦散' },
  { id: 'ice', label: '冰晶', spec: '自然冰晶折射与霜散 · IOR 1.31' },
  { id: 'metal', label: '金属', spec: '拉丝铝合金 · 各向异性高光' },
  { id: 'wood', label: '木板', spec: '天然桦木 · 激光碳化侧边' },
];

function detectSoftwareGl(): boolean {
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

interface BuiltCrystalResult {
  group: THREE.Group;
  floorY: number;
  bvhTriangles: BvhTriangleInput[];
}

function buildExtrudedCrystalGroup(
  contours: Point[][],
  bounds: { minX: number; maxX: number; maxY: number; minY: number; w: number; h: number },
  targetSizeMm: number,
  thicknessMm: number,
  layers: number,
  layerRotationDeg: number,
  materialSet: CyclesMaterialSet,
  materialKey: Material3D,
  edgeMat: THREE.LineBasicMaterial,
  showEdges: boolean,
  contactShadowMat: THREE.MeshBasicMaterial,
  studioFloorMat: THREE.MeshStandardMaterial,
  ringMat: THREE.MeshBasicMaterial,
): BuiltCrystalResult {
  const group = new THREE.Group();
  const bvhTriangles: BvhTriangleInput[] = [];
  if (contours.length === 0) {
    return { group, floorY: -0.5, bvhTriangles };
  }

  const cx = (bounds.minX + bounds.maxX) * 0.5;
  const cy = (bounds.minY + bounds.maxY) * 0.5;
  const maxDim = Math.max(bounds.w, bounds.h, 1);

  // Normalize scene radius so crystal fits comfortably around ~12 scene units
  const sceneScale = 12 / maxDim;
  const mmToScene = 12 / Math.max(10, targetSizeMm);
  const depthScene = Math.max(0.18, thicknessMm * mmToScene);

  // Separate outer contours (CCW) and holes (CW)
  const outers: Point[][] = [];
  const holes: Point[][] = [];
  for (const c of contours) {
    if (c.length < 3) continue;
    if (signedArea(c) >= 0) outers.push(c);
    else holes.push(c);
  }
  if (outers.length === 0 && holes.length > 0) {
    outers.push(...holes.map((h) => [...h].reverse()));
    holes.length = 0;
  }

  const shapes: THREE.Shape[] = outers.map((outer) => {
    const shape = new THREE.Shape();
    outer.forEach((p, idx) => {
      const sx = (p.x - cx) * sceneScale;
      const sy = -(p.y - cy) * sceneScale;
      if (idx === 0) shape.moveTo(sx, sy);
      else shape.lineTo(sx, sy);
    });
    shape.closePath();

    for (const hole of holes) {
      const path = new THREE.Path();
      hole.forEach((p, idx) => {
        const hx = (p.x - cx) * sceneScale;
        const hy = -(p.y - cy) * sceneScale;
        if (idx === 0) path.moveTo(hx, hy);
        else path.lineTo(hx, hy);
      });
      path.closePath();
      shape.holes.push(path);
    }
    return shape;
  });

  const matPair = materialSet.presets[materialKey];
  edgeMat.color.setHex(matPair.edgeColor);
  edgeMat.opacity = matPair.edgeOpacity;

  const layerCount = Math.max(1, Math.min(5, Math.round(layers)));
  const totalDepth = layerCount * depthScene;
  const extrudeSettings: THREE.ExtrudeGeometryOptions = {
    depth: depthScene,
    bevelEnabled: true,
    bevelThickness: Math.min(0.08, depthScene * 0.18),
    bevelSize: Math.min(0.08, depthScene * 0.18),
    bevelSegments: 2,
    curveSegments: 4,
  };

  const baseGeo = new THREE.ExtrudeGeometry(shapes, extrudeSettings);
  const edgeGeo = new THREE.EdgesGeometry(baseGeo, 24);

  for (let i = 0; i < layerCount; i++) {
    const layerGroup = new THREE.Group();
    const mesh = new THREE.Mesh(baseGeo, matPair.materials);
    mesh.userData.isSnowflakeBody = true;
    mesh.castShadow = true;
    mesh.receiveShadow = true;

    const edges = new THREE.LineSegments(edgeGeo, edgeMat);
    edges.userData.isSnowflakeEdges = true;
    edges.visible = showEdges;

    layerGroup.add(mesh);
    layerGroup.add(edges);

    // Lay crystal flat on XZ studio tabletop (+Y up)
    layerGroup.rotation.x = -Math.PI / 2;
    layerGroup.position.y = -totalDepth * 0.5 + i * depthScene;
    layerGroup.rotation.z = (i * layerRotationDeg * Math.PI) / 180;
    layerGroup.updateMatrix();
    extractTrianglesFromGeometry(baseGeo, layerGroup.matrix, bvhTriangles);
    group.add(layerGroup);
  }

  const floorY = -totalDepth * 0.5 - 0.14;

  // Seamless Cycles studio cyclorama sweep (for raster mode fallback)
  const floorGeo = new THREE.CircleGeometry(38, 64);
  const floorMesh = new THREE.Mesh(floorGeo, studioFloorMat);
  floorMesh.rotation.x = -Math.PI / 2;
  floorMesh.position.y = floorY;
  floorMesh.receiveShadow = true;
  group.add(floorMesh);

  // Soft contact shadow disc
  const shadowGeo = new THREE.CircleGeometry(7.6, 48);
  const shadowMesh = new THREE.Mesh(shadowGeo, contactShadowMat);
  shadowMesh.rotation.x = -Math.PI / 2;
  shadowMesh.position.y = floorY + 0.015;
  group.add(shadowMesh);

  // Subtle calibration diameter ring on studio floor
  const ringGeo = new THREE.RingGeometry(6.42, 6.48, 64);
  const ring = new THREE.Mesh(ringGeo, ringMat);
  ring.rotation.x = -Math.PI / 2;
  ring.position.y = floorY + 0.028;
  group.add(ring);

  return { group, floorY, bvhTriangles };
}

export const Preview3D: React.FC = () => {
  const { state, setMaterial3D, setShowEdges3D } = useStudio();
  const { shape, params, material3D, showEdges3D } = state;

  const mountRef = useRef<HTMLDivElement | null>(null);
  const sampleReadoutRef = useRef<HTMLSpanElement | null>(null);
  const [webglError, setWebglError] = useState<string | null>(null);
  const [renderEngine, setRenderEngine] = useState<RenderEngine3D>('cycles-raytrace');
  const [raytraceSupported, setRaytraceSupported] = useState(true);
  const [spinInRaytrace, setSpinInRaytrace] = useState(false);

  const sceneRef = useRef<THREE.Scene | null>(null);
  const crystalGroupRef = useRef<THREE.Group | null>(null);
  const pathTracerRef = useRef<CyclesPathTracer | null>(null);
  const materialSetRef = useRef<CyclesMaterialSet | null>(null);
  const sharedMatsRef = useRef<{
    edgeMat: THREE.LineBasicMaterial;
    contactShadowMat: THREE.MeshBasicMaterial;
    studioFloorMat: THREE.MeshStandardMaterial;
    ringMat: THREE.MeshBasicMaterial;
    contactShadowTex: THREE.Texture;
  } | null>(null);

  const floorYRef = useRef(-0.5);
  const viewportSizeRef = useRef({ width: 640, height: 480 });
  const isInteractingRef = useRef(false);
  const requestRenderRef = useRef<(() => void) | null>(null);

  const renderEngineRef = useRef<RenderEngine3D>(renderEngine);
  renderEngineRef.current = renderEngine;
  const spinInRaytraceRef = useRef(spinInRaytrace);
  spinInRaytraceRef.current = spinInRaytrace;
  const rotSpeedRef = useRef(params.rotationSpeed3D);
  rotSpeedRef.current = params.rotationSpeed3D;
  const material3DRef = useRef<Material3D>(material3D);
  material3DRef.current = material3D;
  const showEdges3DRef = useRef<boolean>(showEdges3D);
  showEdges3DRef.current = showEdges3D;

  // Initialize Three.js + GPU BVH Cycles Path Tracer once
  useEffect(() => {
    const mount = mountRef.current;
    if (!mount) return;

    const isSoftwareGl = detectSoftwareGl();
    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({
        antialias: !isSoftwareGl,
        powerPreference: 'high-performance',
      });
    } catch {
      setWebglError('当前环境不支持 WebGL 3D 渲染');
      return;
    }

    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.AgXToneMapping;
    renderer.toneMappingExposure = 1.05;
    renderer.transmissionResolutionScale = isSoftwareGl ? 0.5 : 1.0;
    renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, 2));
    renderer.shadowMap.enabled = !isSoftwareGl;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;

    const width = Math.max(100, mount.clientWidth);
    const height = Math.max(100, mount.clientHeight);
    viewportSizeRef.current = { width, height };
    renderer.setSize(width, height);
    mount.appendChild(renderer.domElement);

    const pathTracer = new CyclesPathTracer(renderer);
    pathTracerRef.current = pathTracer;
    setRaytraceSupported(pathTracer.supported);
    if (!pathTracer.supported) {
      setRenderEngine('realtime-raster');
      renderEngineRef.current = 'realtime-raster';
    } else {
      const targetScale = isSoftwareGl ? 0.45 : Math.min(window.devicePixelRatio, 1.5);
      pathTracer.setSize(width, height, targetScale);
    }

    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0x1f232a);
    scene.fog = new THREE.Fog(0x1f232a, 17, 38);
    sceneRef.current = scene;

    // Cycles-style multi-softbox HDR environment map (for rasterizer mode)
    const envTex = createCyclesStudioEnvironment(renderer);
    scene.environment = envTex;

    const materialSet = createCyclesMaterialSet(renderer, isSoftwareGl);
    materialSetRef.current = materialSet;

    const contactShadowTex = createContactShadowTexture();
    sharedMatsRef.current = {
      edgeMat: new THREE.LineBasicMaterial({
        color: 0x4a7dff,
        transparent: true,
        opacity: 0.24,
      }),
      contactShadowMat: new THREE.MeshBasicMaterial({
        map: contactShadowTex,
        transparent: true,
        depthWrite: false,
      }),
      studioFloorMat: new THREE.MeshStandardMaterial({
        color: 0x262b33,
        roughness: 0.88,
        metalness: 0.0,
        envMapIntensity: 0.28,
      }),
      ringMat: new THREE.MeshBasicMaterial({
        color: 0x3e4654,
        side: THREE.DoubleSide,
      }),
      contactShadowTex,
    };

    const camera = new THREE.PerspectiveCamera(38, width / height, 0.1, 120);
    camera.position.set(0, 10.5, 14.2);

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = !isSoftwareGl;
    controls.dampingFactor = 0.06;
    controls.minDistance = 5;
    controls.maxDistance = 32;
    controls.maxPolarAngle = Math.PI * 0.49;
    controls.target.set(0, 0, 0);

    // Cycles 3-Point Studio Lighting (rasterizer mode)
    const hemiLight = new THREE.HemisphereLight(0xeef6ff, 0xd8dfe8, 0.72);
    scene.add(hemiLight);

    const keyLight = new THREE.DirectionalLight(0xfff5e8, 2.1);
    keyLight.position.set(7.5, 15, 9.5);
    keyLight.castShadow = !isSoftwareGl;
    keyLight.shadow.mapSize.set(1024, 1024);
    keyLight.shadow.camera.near = 2;
    keyLight.shadow.camera.far = 36;
    keyLight.shadow.camera.left = -9;
    keyLight.shadow.camera.right = 9;
    keyLight.shadow.camera.top = 9;
    keyLight.shadow.camera.bottom = -9;
    keyLight.shadow.radius = 3.8;
    keyLight.shadow.bias = -0.0004;
    keyLight.shadow.normalBias = 0.018;
    scene.add(keyLight);

    const rimLight = new THREE.DirectionalLight(0xaad8ff, 1.05);
    rimLight.position.set(-10, 7.5, -10);
    scene.add(rimLight);

    const maxSamples = isSoftwareGl ? 5 : 64;
    const convergedScale = isSoftwareGl ? 0.45 : Math.min(window.devicePixelRatio, 1.5);
    const interactiveScale = isSoftwareGl ? 0.32 : 0.7;

    let frameId = 0;
    let disposed = false;
    let renderScheduled = false;
    let renderBusy = false;
    let renderDirty = false;
    let lastTime = performance.now();

    const updateSampleBadge = (spp: number) => {
      const el = sampleReadoutRef.current;
      if (!el) return;
      if (renderEngineRef.current !== 'cycles-raytrace') {
        el.textContent = '实时光栅';
      } else if (spp >= maxSamples) {
        el.textContent = `采样 ${spp}/${maxSamples} 已收敛`;
      } else {
        el.textContent = `采样 ${spp}/${maxSamples} 光追中`;
      }
    };

    function afterDraw(cb: () => void) {
      const gl = renderer.getContext() as WebGL2RenderingContext;
      const sync = gl.fenceSync ? gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0) : null;
      gl.flush();
      if (!sync) {
        frameId = window.setTimeout(cb, 120);
        return;
      }
      const poll = () => {
        if (disposed) {
          gl.deleteSync(sync);
          return;
        }
        const status = gl.getSyncParameter(sync, gl.SYNC_STATUS);
        if (status === gl.UNSIGNALED) {
          frameId = window.setTimeout(poll, 8);
        } else {
          gl.deleteSync(sync);
          frameId = window.setTimeout(cb, 120);
        }
      };
      frameId = window.setTimeout(poll, 8);
    }

    const scheduleStep = () => {
      if (disposed || renderScheduled) return;
      renderScheduled = true;
      frameId = requestAnimationFrame(runFrame);
    };

    const runFrame = () => {
      renderScheduled = false;
      if (disposed) return;

      if (renderBusy) {
        renderDirty = true;
        return;
      }
      renderBusy = true;

      const now = performance.now();
      const dt = Math.min(0.1, (now - lastTime) / 1000);
      lastTime = now;

      const isRaytrace =
        renderEngineRef.current === 'cycles-raytrace' && pathTracer.supported;

      const shouldSpin = isRaytrace
        ? spinInRaytraceRef.current && rotSpeedRef.current > 0.005
        : !isSoftwareGl && rotSpeedRef.current > 0.005;

      if (crystalGroupRef.current && shouldSpin) {
        crystalGroupRef.current.rotation.y += dt * rotSpeedRef.current * 0.85;
        crystalGroupRef.current.updateMatrixWorld(true);
        if (isRaytrace) {
          pathTracer.resetAccumulation();
        }
      }

      controls.update();

      let needsMoreFrames = false;
      if (isRaytrace && crystalGroupRef.current) {
        crystalGroupRef.current.updateMatrixWorld(true);
        const spp = pathTracer.renderSample(
          camera,
          crystalGroupRef.current.matrixWorld,
          floorYRef.current,
          material3DRef.current,
          showEdges3DRef.current,
        );
        updateSampleBadge(spp);
        needsMoreFrames = shouldSpin || isInteractingRef.current || spp < maxSamples;
      } else {
        renderer.render(scene, camera);
        updateSampleBadge(0);
        needsMoreFrames = shouldSpin;
      }

      const done = () => {
        renderBusy = false;
        if (renderDirty || needsMoreFrames) {
          renderDirty = false;
          scheduleStep();
        }
      };

      if (isSoftwareGl) {
        afterDraw(done);
      } else {
        done();
      }
    };

    const requestRender = () => {
      if (disposed) return;
      if (renderBusy) {
        renderDirty = true;
        return;
      }
      scheduleStep();
    };
    requestRenderRef.current = requestRender;

    const onControlStart = () => {
      isInteractingRef.current = true;
      if (renderEngineRef.current === 'cycles-raytrace' && pathTracer.supported) {
        const { width: w, height: h } = viewportSizeRef.current;
        pathTracer.setSize(w, h, interactiveScale);
        pathTracer.resetAccumulation();
      }
      requestRender();
    };

    const onControlChange = () => {
      if (renderEngineRef.current === 'cycles-raytrace' && pathTracer.supported) {
        pathTracer.resetAccumulation();
      }
      requestRender();
    };

    const onControlEnd = () => {
      isInteractingRef.current = false;
      if (renderEngineRef.current === 'cycles-raytrace' && pathTracer.supported) {
        const { width: w, height: h } = viewportSizeRef.current;
        pathTracer.setSize(w, h, convergedScale);
        pathTracer.resetAccumulation();
      }
      requestRender();
    };

    controls.addEventListener('start', onControlStart);
    controls.addEventListener('change', onControlChange);
    controls.addEventListener('end', onControlEnd);

    const resizeObserver = new ResizeObserver(() => {
      if (!mount || disposed) return;
      const w = Math.max(100, mount.clientWidth);
      const h = Math.max(100, mount.clientHeight);
      viewportSizeRef.current = { width: w, height: h };
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
      if (renderEngineRef.current === 'cycles-raytrace' && pathTracer.supported) {
        pathTracer.setSize(w, h, isInteractingRef.current ? interactiveScale : convergedScale);
      }
      requestRender();
    });
    resizeObserver.observe(mount);

    const onContextLost = (e: Event) => {
      e.preventDefault();
      setWebglError('3D 上下文已暂停，正在恢复');
    };
    const onContextRestored = () => {
      setWebglError(null);
      if (pathTracer.supported) pathTracer.resetAccumulation();
      requestRender();
    };
    renderer.domElement.addEventListener('webglcontextlost', onContextLost);
    renderer.domElement.addEventListener('webglcontextrestored', onContextRestored);

    requestRender();

    return () => {
      disposed = true;
      cancelAnimationFrame(frameId);
      clearTimeout(frameId);
      resizeObserver.disconnect();
      controls.removeEventListener('start', onControlStart);
      controls.removeEventListener('change', onControlChange);
      controls.removeEventListener('end', onControlEnd);
      controls.dispose();
      renderer.domElement.removeEventListener('webglcontextlost', onContextLost);
      renderer.domElement.removeEventListener('webglcontextrestored', onContextRestored);
      pathTracer.dispose();
      pathTracerRef.current = null;
      materialSet.dispose();
      materialSetRef.current = null;
      if (sharedMatsRef.current) {
        sharedMatsRef.current.edgeMat.dispose();
        sharedMatsRef.current.contactShadowMat.dispose();
        sharedMatsRef.current.studioFloorMat.dispose();
        sharedMatsRef.current.ringMat.dispose();
        sharedMatsRef.current.contactShadowTex.dispose();
        sharedMatsRef.current = null;
      }
      envTex.dispose();
      renderer.dispose();
      if (renderer.domElement.parentNode === mount) {
        mount.removeChild(renderer.domElement);
      }
    };
  }, []);

  // Rebuild extruded 3D mesh & BVH whenever shape or 3D thickness/layers change
  useEffect(() => {
    const scene = sceneRef.current;
    const materialSet = materialSetRef.current;
    const sharedMats = sharedMatsRef.current;
    const pathTracer = pathTracerRef.current;
    if (!scene || !shape || !materialSet || !sharedMats) return;

    if (crystalGroupRef.current) {
      const old = crystalGroupRef.current;
      scene.remove(old);
      const disposedGeos = new Set<THREE.BufferGeometry>();
      old.traverse((obj) => {
        if (obj instanceof THREE.Mesh || obj instanceof THREE.LineSegments) {
          if (obj.geometry && !disposedGeos.has(obj.geometry)) {
            disposedGeos.add(obj.geometry);
            obj.geometry.dispose();
          }
        }
      });
    }

    const built = buildExtrudedCrystalGroup(
      shape.contours,
      shape.bounds,
      params.targetSizeMm,
      params.thicknessMm,
      params.layers,
      params.layerRotationDeg,
      materialSet,
      material3DRef.current,
      sharedMats.edgeMat,
      showEdges3DRef.current,
      sharedMats.contactShadowMat,
      sharedMats.studioFloorMat,
      sharedMats.ringMat,
    );
    crystalGroupRef.current = built.group;
    floorYRef.current = built.floorY;
    scene.add(built.group);

    if (pathTracer && pathTracer.supported) {
      const bvh = buildTriangleBvh(built.bvhTriangles);
      pathTracer.uploadBvh(bvh);
    }

    requestRenderRef.current?.();
  }, [shape, params.targetSizeMm, params.thicknessMm, params.layers, params.layerRotationDeg]);

  // Swap PBR material, edge visibility, or render engine without geometry rebuild
  useEffect(() => {
    const group = crystalGroupRef.current;
    const materialSet = materialSetRef.current;
    const sharedMats = sharedMatsRef.current;
    const pathTracer = pathTracerRef.current;
    if (!group || !materialSet || !sharedMats) return;

    const matPair = materialSet.presets[material3D];
    sharedMats.edgeMat.color.setHex(matPair.edgeColor);
    sharedMats.edgeMat.opacity = matPair.edgeOpacity;

    group.traverse((obj) => {
      if (obj instanceof THREE.Mesh && obj.userData.isSnowflakeBody) {
        obj.material = matPair.materials;
      } else if (obj instanceof THREE.LineSegments && obj.userData.isSnowflakeEdges) {
        obj.visible = showEdges3D;
      }
    });

    if (pathTracer && pathTracer.supported) {
      pathTracer.resetAccumulation();
    }
    requestRenderRef.current?.();
  }, [material3D, showEdges3D, renderEngine, spinInRaytrace]);

  const activeMatInfo = MATERIAL_OPTIONS.find((m) => m.id === material3D) ?? MATERIAL_OPTIONS[0];

  return (
    <div className="relative w-full h-full bg-[#1E2229]" data-testid="preview-3d-canvas">
      <div ref={mountRef} className="w-full h-full touch-none" />

      {/* Top-Left Material Selector, Cycles Ray-Trace Engine Switch & Edge Toggle */}
      <div className="absolute top-3 left-3 z-10 flex items-center gap-1.5 sm:gap-2 max-w-[calc(100%-160px)] flex-wrap">
        <div
          className="sf-sketch-outline inline-flex items-center p-0.5 bg-[var(--color-bg-app)] border border-[var(--color-border)] rounded-[var(--radius-sm)] shadow-[var(--shadow-card)]"
          role="group"
          aria-label="3D 材质选择"
        >
          {MATERIAL_OPTIONS.map((mat) => {
            const active = material3D === mat.id;
            return (
              <button
                key={mat.id}
                type="button"
                onClick={() => setMaterial3D(mat.id)}
                aria-pressed={active}
                title={mat.spec}
                className={`px-2 sm:px-2.5 py-1 text-[11px] font-medium rounded-[4px] transition-colors duration-150 whitespace-nowrap cursor-pointer ${
                  active
                    ? 'bg-[var(--color-bg-card)] text-[var(--color-accent-primary)] shadow-[var(--shadow-card)]'
                    : 'text-[var(--color-text-secondary)] hover:text-[var(--color-text-primary)]'
                }`}
              >
                {mat.label}
              </button>
            );
          })}
        </div>

        {raytraceSupported && (
          <div
            className="sf-sketch-outline inline-flex items-center p-0.5 bg-[var(--color-bg-app)] border border-[var(--color-border)] rounded-[var(--radius-sm)] shadow-[var(--shadow-card)]"
            role="group"
            aria-label="3D 渲染引擎切换"
          >
            <button
              type="button"
              onClick={() => setRenderEngine('cycles-raytrace')}
              aria-pressed={renderEngine === 'cycles-raytrace'}
              title="GPU Monte Carlo 光线追踪（真实半透明折射、Beer-Lambert 吸收与焦散）"
              className={`px-2 py-1 text-[11px] font-medium rounded-[4px] transition-colors duration-150 whitespace-nowrap cursor-pointer ${
                renderEngine === 'cycles-raytrace'
                  ? 'bg-[var(--color-bg-card)] text-[var(--color-accent-primary)] shadow-[var(--shadow-card)]'
                  : 'text-[var(--color-text-secondary)] hover:text-[var(--color-text-primary)]'
              }`}
            >
              Cycles 光追
            </button>
            <button
              type="button"
              onClick={() => setRenderEngine('realtime-raster')}
              aria-pressed={renderEngine === 'realtime-raster'}
              title="实时光栅预览（60fps 自动旋转）"
              className={`px-2 py-1 text-[11px] font-medium rounded-[4px] transition-colors duration-150 whitespace-nowrap cursor-pointer ${
                renderEngine === 'realtime-raster'
                  ? 'bg-[var(--color-bg-card)] text-[var(--color-accent-primary)] shadow-[var(--shadow-card)]'
                  : 'text-[var(--color-text-secondary)] hover:text-[var(--color-text-primary)]'
              }`}
            >
              实时光栅
            </button>
          </div>
        )}

        {renderEngine === 'cycles-raytrace' && raytraceSupported && (
          <button
            type="button"
            onClick={() => setSpinInRaytrace((prev) => !prev)}
            aria-pressed={spinInRaytrace}
            title="开启后将持续旋转并实时光追重采样；关闭可快速收敛降噪"
            className={`sf-sketch-outline h-7 px-2 text-[11px] font-medium rounded-[var(--radius-sm)] border transition-colors duration-150 whitespace-nowrap cursor-pointer ${
              spinInRaytrace
                ? 'sf-sketch-outline-active bg-[var(--color-accent-primary-soft)] text-[var(--color-accent-primary)]'
                : 'bg-[var(--color-bg-card)] text-[var(--color-text-secondary)] hover:text-[var(--color-text-primary)]'
            }`}
          >
            {spinInRaytrace ? '旋转中' : '锁定采样'}
          </button>
        )}

        <button
          type="button"
          onClick={() => setShowEdges3D(!showEdges3D)}
          aria-pressed={showEdges3D}
          title="显示或隐藏倒角轮廓高光线"
          className={`sf-sketch-outline h-7 px-2 text-[11px] font-medium rounded-[var(--radius-sm)] border transition-colors duration-150 whitespace-nowrap cursor-pointer ${
            showEdges3D
              ? 'sf-sketch-outline-active bg-[var(--color-accent-primary-soft)] text-[var(--color-accent-primary)]'
              : 'bg-[var(--color-bg-card)] text-[var(--color-text-secondary)] hover:text-[var(--color-text-primary)]'
          }`}
        >
          轮廓线
        </button>
      </div>

      {webglError && (
        <div className="absolute inset-0 flex items-center justify-center bg-[var(--color-bg-app)] p-6">
          <div className="sf-sketch-card px-5 py-4 text-center max-w-sm">
            <p className="text-[13px] font-medium text-[var(--color-text-primary)]">{webglError}</p>
            <p className="mt-1 text-[11px] text-[var(--color-text-secondary)]">可切回 2D 矢量模式继续编辑与导出。</p>
          </div>
        </div>
      )}

      {/* Bottom-Left Cycles Path-Tracing + AgX Spec Readout */}
      <div className="sf-sketch-outline absolute bottom-3 left-3 z-10 pointer-events-none bg-[var(--color-bg-card)] border border-[var(--color-border)] rounded-[var(--radius-sm)] px-2.5 py-1.5 shadow-[var(--shadow-card)] text-[11px] tabular-nums text-[var(--color-text-secondary)] max-w-[calc(100%-24px)] sm:max-w-[calc(100%-180px)] truncate">
        <span className="text-[var(--color-text-primary)] font-medium">
          {renderEngine === 'cycles-raytrace' ? 'Cycles 光线追踪' : 'Cycles 物理渲染'}
        </span>
        <span> · </span>
        <span ref={sampleReadoutRef} className="text-[var(--color-accent-primary)] font-medium">
          {renderEngine === 'cycles-raytrace' ? '采样准备中' : '实时光栅'}
        </span>
        <span> · </span>
        <span className="text-[var(--color-text-primary)]">AgX 色调</span>
        <span> · </span>
        <span>{activeMatInfo.label} ({activeMatInfo.spec})</span>
        <span className="hidden md:inline"> · 厚度 {params.thicknessMm.toFixed(1)}mm × {Math.round(params.layers)}层</span>
      </div>

      <div className="hidden sm:block absolute bottom-3 right-3 z-10 pointer-events-none text-[10px] text-slate-300/80">
        左键旋转 · 右键平移 · 滚轮缩放
      </div>
    </div>
  );
};
