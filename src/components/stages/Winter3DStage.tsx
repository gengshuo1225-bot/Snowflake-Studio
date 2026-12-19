import React, { useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { PRESETS } from '../../state/presets';
import { useStudio } from '../../state/store';
import { computeGiftBoxOpenFrame } from './giftBoxAnimation';
import {
  createFallingSnow3D,
  createGiftBox3D,
  createSkyStageFloor,
  createStorybookEnvironment,
  detectSoftwareGl,
  FallingSnow3DHandle,
  GiftBox3DHandle,
} from './scene3dAssets';

type BoxOpenPhase = 'closed' | 'untying' | 'opening' | 'open';

const GIFTBOX_CAM_POS = new THREE.Vector3(4.8, 5.1, 6.4);
const GIFTBOX_TARGET = new THREE.Vector3(0, 1.5, 0);
const HOUSE_CAM_POS = new THREE.Vector3(-2.3, 3.15, 8.6);
const HOUSE_TARGET = new THREE.Vector3(-0.1, 2.35, 0.1);

export const Winter3DStage: React.FC = () => {
  const { state, setExperienceStage, openHouseWindow, applyPreset } = useStudio();
  const mountRef = useRef<HTMLDivElement | null>(null);

  const initialOpen = state.experienceStage === 'house';
  const [openPhase, setOpenPhase] = useState<BoxOpenPhase>(initialOpen ? 'open' : 'closed');
  const [hoveredIdx, setHoveredIdx] = useState<number | null>(null);
  const [webglError, setWebglError] = useState<string | null>(null);

  const openPhaseRef = useRef<BoxOpenPhase>(initialOpen ? 'open' : 'closed');
  const stageRef = useRef(state.experienceStage);
  stageRef.current = state.experienceStage;

  const animStartMsRef = useRef(0);
  const animElapsedRef = useRef(0);
  const transitionFiredRef = useRef(initialOpen);
  const userDraggingRef = useRef(false);

  const giftBoxRef = useRef<GiftBox3DHandle | null>(null);
  const snowRef = useRef<FallingSnow3DHandle | null>(null);
  const controlsRef = useRef<OrbitControls | null>(null);
  const cameraRef = useRef<THREE.PerspectiveCamera | null>(null);
  const maxAnisoRef = useRef(1);
  const hoveredIdxRef = useRef<number | null>(null);

  const presetFlakesRef = useRef(state.presetFlakes);
  presetFlakesRef.current = state.presetFlakes;

  const setStageRef = useRef(setExperienceStage);
  setStageRef.current = setExperienceStage;

  const openWindowRef = useRef(openHouseWindow);
  openWindowRef.current = openHouseWindow;

  const applyBoxStateClosed = () => {
    const giftBox = giftBoxRef.current;
    const snow = snowRef.current;
    const camera = cameraRef.current;
    const controls = controlsRef.current;
    if (giftBox) {
      giftBox.setBoxOpacity(1);
      giftBox.setRibbonState(0);
      giftBox.lidGroup.position.set(0, 3.02, 0);
      giftBox.lidGroup.rotation.set(0, 0, 0);
      giftBox.flaps.front.rotation.set(0, 0, 0);
      giftBox.flaps.back.rotation.set(0, 0, 0);
      giftBox.flaps.left.rotation.set(0, 0, 0);
      giftBox.flaps.right.rotation.set(0, 0, 0);
      giftBox.houseMount.scale.setScalar(0.45);
      giftBox.houseMount.position.set(0, 0.14, 0);
      giftBox.nestedHouse.setHoveredWindow(null);
    }
    if (snow) {
      snow.group.visible = false;
    }
    if (camera && controls) {
      camera.position.copy(GIFTBOX_CAM_POS);
      controls.target.copy(GIFTBOX_TARGET);
      controls.update();
    }
  };

  const applyBoxStateOpen = () => {
    const giftBox = giftBoxRef.current;
    const snow = snowRef.current;
    if (giftBox) {
      giftBox.setRibbonState(1);
      giftBox.setBoxOpacity(0);
      giftBox.houseMount.scale.setScalar(1.0);
      giftBox.houseMount.position.set(0, 0, 0);
    }
    if (snow) {
      snow.group.visible = true;
    }
  };

  const startOpening = () => {
    if (openPhaseRef.current !== 'closed') return;
    openPhaseRef.current = 'untying';
    animStartMsRef.current = performance.now();
    animElapsedRef.current = 0;
    transitionFiredRef.current = false;
    userDraggingRef.current = false;
    setOpenPhase('untying');
  };

  // Sync when returning back to closed gift box ("← 合上礼盒") or entering house directly
  useEffect(() => {
    if (state.experienceStage === 'giftbox' && openPhaseRef.current === 'open') {
      openPhaseRef.current = 'closed';
      transitionFiredRef.current = false;
      animElapsedRef.current = 0;
      setHoveredIdx(null);
      hoveredIdxRef.current = null;
      setOpenPhase('closed');
      applyBoxStateClosed();
    } else if (state.experienceStage === 'house' && openPhaseRef.current === 'closed') {
      openPhaseRef.current = 'open';
      transitionFiredRef.current = true;
      setOpenPhase('open');
      applyBoxStateOpen();
      if (cameraRef.current && controlsRef.current) {
        cameraRef.current.position.copy(HOUSE_CAM_POS);
        controlsRef.current.target.copy(HOUSE_TARGET);
        controlsRef.current.update();
      }
    }
  }, [state.experienceStage]);

  // Keep 3D snow textures updated when presetFlakes arrive from Web Worker
  useEffect(() => {
    if (snowRef.current && state.presetFlakes.length > 0) {
      snowRef.current.rebuildTextures(state.presetFlakes, maxAnisoRef.current);
    }
  }, [state.presetFlakes]);

  // Highlight hovered window in 3D when user hovers bottom preset dock buttons
  useEffect(() => {
    if (giftBoxRef.current) {
      giftBoxRef.current.nestedHouse.setHoveredWindow(hoveredIdx);
    }
  }, [hoveredIdx]);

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
      setWebglError('当前浏览器暂不支持 3D WebGL 渲染');
      return;
    }

    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.AgXToneMapping;
    renderer.toneMappingExposure = 1.06;
    renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, 2));
    renderer.shadowMap.enabled = !isSoftwareGl;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    maxAnisoRef.current = isSoftwareGl ? 1 : Math.min(4, renderer.capabilities.getMaxAnisotropy());

    const width = Math.max(100, mount.clientWidth);
    const height = Math.max(100, mount.clientHeight);
    renderer.setSize(width, height);
    mount.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    const envTex = createStorybookEnvironment(renderer);
    scene.environment = envTex;

    const floorHandle = createSkyStageFloor(scene, isSoftwareGl);

    const giftBox = createGiftBox3D(maxAnisoRef.current);
    giftBoxRef.current = giftBox;
    scene.add(giftBox.root);

    const fallingSnow = createFallingSnow3D(presetFlakesRef.current, maxAnisoRef.current, 20);
    // No snow on giftbox landing page; snow appears when opening box / viewing house
    fallingSnow.group.visible = stageRef.current === 'house';
    snowRef.current = fallingSnow;
    scene.add(fallingSnow.group);

    const camera = new THREE.PerspectiveCamera(40, width / height, 0.1, 100);
    cameraRef.current = camera;

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = !isSoftwareGl;
    controls.dampingFactor = 0.06;
    controls.enablePan = false;
    controls.minDistance = 4.2;
    controls.maxDistance = 15;
    controls.minPolarAngle = 0.22;
    controls.maxPolarAngle = Math.PI * 0.485;
    controlsRef.current = controls;

    if (stageRef.current === 'house') {
      camera.position.copy(HOUSE_CAM_POS);
      controls.target.copy(HOUSE_TARGET);
      giftBox.setRibbonState(1);
      giftBox.setBoxOpacity(0);
      giftBox.houseMount.scale.setScalar(1.0);
      giftBox.houseMount.position.set(0, 0, 0);
    } else {
      camera.position.copy(GIFTBOX_CAM_POS);
      controls.target.copy(GIFTBOX_TARGET);
      giftBox.setBoxOpacity(1);
    }
    controls.update();

    const onControlsStart = () => {
      userDraggingRef.current = true;
    };
    controls.addEventListener('start', onControlsStart);

    if (!isSoftwareGl) {
      renderer.compile(scene, camera);
    }

    // Raycast click & hover (distinguishing drag rotation vs intentional click)
    const raycaster = new THREE.Raycaster();
    const pointer = new THREE.Vector2();
    let downX = 0;
    let downY = 0;
    let lastMoveCheck = 0;

    const onPointerDown = (e: PointerEvent) => {
      downX = e.clientX;
      downY = e.clientY;
    };

    const onPointerMove = (e: PointerEvent) => {
      const now = performance.now();
      if (now - lastMoveCheck < 50) return;
      lastMoveCheck = now;

      const rect = renderer.domElement.getBoundingClientRect();
      pointer.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
      pointer.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
      raycaster.setFromCamera(pointer, camera);

      const canInteractHouse =
        stageRef.current === 'house' ||
        ((openPhaseRef.current === 'opening' || openPhaseRef.current === 'untying') &&
          computeGiftBoxOpenFrame(animElapsedRef.current).houseInteractive);

      if (canInteractHouse) {
        const hits = raycaster.intersectObjects(giftBox.nestedHouse.windowMeshes, false);
        const nextHover = hits.length > 0 ? (hits[0].object.userData.windowIndex as number) : null;
        if (nextHover !== hoveredIdxRef.current) {
          hoveredIdxRef.current = nextHover;
          setHoveredIdx(nextHover);
          giftBox.nestedHouse.setHoveredWindow(nextHover);
          renderer.domElement.style.cursor = nextHover !== null ? 'pointer' : 'grab';
        }
      } else {
        const hits = raycaster.intersectObjects(giftBox.hitMeshes, false);
        renderer.domElement.style.cursor = hits.length > 0 ? 'pointer' : 'grab';
      }
    };

    const onPointerUp = (e: PointerEvent) => {
      const dist = Math.hypot(e.clientX - downX, e.clientY - downY);
      if (dist >= 6) return; // user was drag-rotating

      const rect = renderer.domElement.getBoundingClientRect();
      pointer.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
      pointer.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
      raycaster.setFromCamera(pointer, camera);

      if (openPhaseRef.current === 'closed' && stageRef.current === 'giftbox') {
        const hits = raycaster.intersectObjects(giftBox.hitMeshes, false);
        if (hits.length > 0) {
          startOpening();
        }
        return;
      }

      const canClickWindow =
        stageRef.current === 'house' ||
        ((openPhaseRef.current === 'opening' || openPhaseRef.current === 'untying') &&
          computeGiftBoxOpenFrame(animElapsedRef.current).houseInteractive);
      if (canClickWindow) {
        const hits = raycaster.intersectObjects(giftBox.nestedHouse.windowMeshes, false);
        if (hits.length > 0) {
          const winIdx = hits[0].object.userData.windowIndex as number;
          const presetId = hits[0].object.userData.presetId as string;
          openWindowRef.current(winIdx, presetId);
        }
      }
    };

    renderer.domElement.addEventListener('pointerdown', onPointerDown);
    renderer.domElement.addEventListener('pointermove', onPointerMove);
    renderer.domElement.addEventListener('pointerup', onPointerUp);

    let frameId = 0;
    let disposed = false;
    let lastTime = performance.now();
    let totalElapsed = 0;

    function afterDraw(cb: () => void) {
      const gl = renderer.getContext() as WebGL2RenderingContext;
      const sync = gl.fenceSync ? gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0) : null;
      gl.flush();
      if (!sync) {
        frameId = window.setTimeout(cb, 80);
        return;
      }
      const poll = () => {
        if (disposed) {
          gl.deleteSync(sync);
          return;
        }
        const status = gl.getSyncParameter(sync, gl.SYNC_STATUS);
        if (status === gl.UNSIGNALED) {
          frameId = window.setTimeout(poll, 5);
        } else {
          gl.deleteSync(sync);
          frameId = window.setTimeout(cb, 80);
        }
      };
      frameId = window.setTimeout(poll, 5);
    }

    const tick = () => {
      if (disposed) return;
      const now = performance.now();
      const dt = Math.min(0.1, (now - lastTime) / 1000);
      lastTime = now;
      totalElapsed += dt;

      // Update Blender Grease Pencil low-fps sketch boil across 3D Gift Box & House
      giftBox.updateSketchTime(totalElapsed);

      if (fallingSnow.group.visible) {
        fallingSnow.update(dt);
      }

      if (openPhaseRef.current === 'untying' || openPhaseRef.current === 'opening') {
        const t = Math.max(0, (now - animStartMsRef.current) / 1000);
        animElapsedRef.current = t;
        const frame = computeGiftBoxOpenFrame(t);

        // 1) Only the knotted center bow unties cleanly; cross-straps stay on the lid
        giftBox.setRibbonState(frame.ribbonUntieProgress);

        // Transition phase indicator once lid begins lifting
        if (frame.lidLiftProgress > 0.01 && openPhaseRef.current === 'untying') {
          openPhaseRef.current = 'opening';
          setOpenPhase('opening');
        }

        if (frame.snowVisible && !fallingSnow.group.visible) {
          fallingSnow.group.visible = true;
        }

        // 2) Lid lifts upward from above
        giftBox.lidGroup.position.y = 3.02 + frame.lidLiftProgress * 5.4;
        giftBox.lidGroup.rotation.x = -frame.lidLiftProgress * 0.42;
        giftBox.lidGroup.rotation.z = frame.lidLiftProgress * 0.18;

        // 3) Four box walls unfold outward + nested Gingerbread House grows seamlessly
        const unfoldRad = frame.wallUnfoldProgress * 1.55;
        giftBox.flaps.front.rotation.x = unfoldRad;
        giftBox.flaps.back.rotation.x = -unfoldRad;
        giftBox.flaps.left.rotation.z = unfoldRad;
        giftBox.flaps.right.rotation.z = -unfoldRad;

        giftBox.houseMount.scale.setScalar(0.45 + frame.houseGrowProgress * 0.55);
        giftBox.houseMount.position.y = 0.14 * (1 - frame.houseGrowProgress);

        // 4) Smoothly glide camera to hero front-3/4 angle unless user takes control
        if (!userDraggingRef.current && frame.cameraGlideActive) {
          camera.position.x = THREE.MathUtils.damp(camera.position.x, HOUSE_CAM_POS.x, 3.6, dt);
          camera.position.y = THREE.MathUtils.damp(camera.position.y, HOUSE_CAM_POS.y, 3.6, dt);
          camera.position.z = THREE.MathUtils.damp(camera.position.z, HOUSE_CAM_POS.z, 3.6, dt);
          controls.target.x = THREE.MathUtils.damp(controls.target.x, HOUSE_TARGET.x, 4.0, dt);
          controls.target.y = THREE.MathUtils.damp(controls.target.y, HOUSE_TARGET.y, 4.0, dt);
          controls.target.z = THREE.MathUtils.damp(controls.target.z, HOUSE_TARGET.z, 4.0, dt);
        }

        // 5) Switch HUD & interaction to Gingerbread House immediately as walls settle
        if (frame.stageTransitionReady && !transitionFiredRef.current) {
          transitionFiredRef.current = true;
          setStageRef.current('house');
        }

        // 6) Fade out box panels smoothly while house is already interactive
        giftBox.setBoxOpacity(frame.boxOpacity);

        if (frame.complete) {
          openPhaseRef.current = 'open';
          setOpenPhase('open');
          giftBox.setRibbonState(1);
          giftBox.setBoxOpacity(0);
          giftBox.houseMount.scale.setScalar(1.0);
          giftBox.houseMount.position.set(0, 0, 0);
        }
      }

      controls.update();
      renderer.render(scene, camera);

      if (isSoftwareGl) {
        afterDraw(tick);
      } else {
        frameId = requestAnimationFrame(tick);
      }
    };

    frameId = requestAnimationFrame(tick);

    const resizeObserver = new ResizeObserver(() => {
      if (!mount || disposed) return;
      const w = Math.max(100, mount.clientWidth);
      const h = Math.max(100, mount.clientHeight);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
    });
    resizeObserver.observe(mount);

    return () => {
      disposed = true;
      cancelAnimationFrame(frameId);
      clearTimeout(frameId);
      resizeObserver.disconnect();
      controls.removeEventListener('start', onControlsStart);
      renderer.domElement.removeEventListener('pointerdown', onPointerDown);
      renderer.domElement.removeEventListener('pointermove', onPointerMove);
      renderer.domElement.removeEventListener('pointerup', onPointerUp);
      controls.dispose();
      controlsRef.current = null;
      cameraRef.current = null;
      giftBox.dispose();
      giftBoxRef.current = null;
      fallingSnow.dispose();
      snowRef.current = null;
      floorHandle.dispose();
      envTex.dispose();
      renderer.dispose();
      if (renderer.domElement.parentNode === mount) {
        mount.removeChild(renderer.domElement);
      }
    };
  }, []);

  const handleResetView = () => {
    if (cameraRef.current && controlsRef.current) {
      userDraggingRef.current = true;
      cameraRef.current.position.copy(HOUSE_CAM_POS);
      controlsRef.current.target.copy(HOUSE_TARGET);
      controlsRef.current.update();
    }
  };

  const hoveredPreset = useMemo(() => {
    if (hoveredIdx === null) return null;
    return PRESETS[hoveredIdx] ?? null;
  }, [hoveredIdx]);

  const isHouseStage = state.experienceStage === 'house';

  return (
    <div
      data-testid={isHouseStage ? 'stage-house' : 'stage-giftbox'}
      data-open-phase={openPhase}
      data-preset-flake-count={state.presetFlakes.length}
      className="relative h-dvh w-screen overflow-hidden bg-[#D5E7F2] select-none"
    >
      {/* Persistent Single-Context Three.js Canvas */}
      <div
        ref={mountRef}
        data-testid={isHouseStage ? 'house-3d-canvas' : 'giftbox-3d-canvas'}
        className="w-full h-full touch-none cursor-grab active:cursor-grabbing"
      />

      {webglError && (
        <div className="absolute inset-0 flex items-center justify-center bg-[#D5E7F2] p-6 z-30">
          <div className="sf-sketch-card px-5 py-4 text-center max-w-sm">
            <p className="text-[13px] font-medium text-[var(--color-text-primary)]">{webglError}</p>
            <button
              type="button"
              onClick={() => setExperienceStage('studio')}
              className="mt-3 sf-sketch-outline px-4 py-1.5 text-[12px] font-semibold text-[var(--color-accent-primary)] bg-[var(--color-bg-card)] cursor-pointer"
            >
              进入雪花工坊
            </button>
          </div>
        </div>
      )}

      {/* Top Navigation Overlay */}
      {!isHouseStage ? (
        <header className="absolute top-3.5 sm:top-4 inset-x-3 sm:inset-x-4 z-20 flex items-start justify-between gap-2 pointer-events-none">
          <div className="sf-sketch-card px-3 sm:px-3.5 py-2 pointer-events-auto min-w-0">
            <div className="text-[10px] sm:text-[11px] uppercase tracking-[0.12em] font-semibold text-[var(--color-accent-primary)] truncate">
              Snowflake Studio · 3D Gift Box
            </div>
            <h1 className="text-[15px] sm:text-[18px] font-semibold text-[var(--color-text-primary)]">
              冬日 3D 圣诞礼盒
            </h1>
            <p className="text-[11px] text-[var(--color-text-secondary)]">
              拖拽旋转礼盒 · 缩放 · 点击丝带解开再开启礼盒
            </p>
          </div>

          <button
            type="button"
            onClick={() => setExperienceStage('studio')}
            className="sf-sketch-card px-2.5 sm:px-3 py-1.5 text-[11px] sm:text-[12px] font-medium text-[var(--color-text-secondary)] hover:text-[var(--color-accent-primary)] transition-colors duration-150 pointer-events-auto cursor-pointer shrink-0 whitespace-nowrap"
          >
            直接进入工坊 →
          </button>
        </header>
      ) : (
        <header className="absolute top-3.5 inset-x-3.5 sm:inset-x-5 z-20 flex items-center justify-between gap-2 pointer-events-none">
          <button
            type="button"
            onClick={() => setExperienceStage('giftbox')}
            className="sf-sketch-card px-3 py-1.5 text-[12px] font-medium text-[var(--color-text-secondary)] hover:text-[var(--color-accent-primary)] transition-colors duration-150 pointer-events-auto cursor-pointer shrink-0"
          >
            ← 合上礼盒
          </button>

          <div className="hidden md:block sf-sketch-card px-3.5 py-1 text-[12px] text-[var(--color-text-secondary)] pointer-events-auto">
            {hoveredPreset
              ? `窗户 ${(hoveredIdx ?? 0) + 1} · ${hoveredPreset.name}（${hoveredPreset.description}）`
              : '拖拽旋转 3D 姜饼屋 · 点击温暖窗户或下方预设进入雪花工坊'}
          </div>

          <div className="flex items-center gap-1.5 pointer-events-auto shrink-0">
            <button
              type="button"
              onClick={handleResetView}
              className="sf-sketch-card px-2.5 py-1.5 text-[11px] font-medium text-[var(--color-text-secondary)] hover:text-[var(--color-accent-primary)] transition-colors duration-150 cursor-pointer"
            >
              复位视角
            </button>
            <button
              type="button"
              onClick={() => setExperienceStage('studio')}
              className="sf-sketch-card px-3 py-1.5 text-[12px] font-semibold text-[var(--color-accent-primary)] hover:bg-[var(--color-bg-hover)] transition-colors duration-150 cursor-pointer"
            >
              进入工坊 →
            </button>
          </div>
        </header>
      )}

      {/* Bottom Dock */}
      {!isHouseStage ? (
        <footer className="absolute bottom-5 left-1/2 -translate-x-1/2 z-20 flex flex-col items-center gap-2 w-max max-w-[92vw]">
          <button
            type="button"
            onClick={startOpening}
            disabled={openPhase !== 'closed'}
            data-testid="giftbox-open-trigger"
            className="sf-sketch-card px-6 py-2.5 text-[13px] font-semibold text-[var(--color-accent-primary)] hover:bg-[var(--color-bg-hover)] active:translate-y-0.5 disabled:opacity-75 transition-all duration-150 cursor-pointer"
          >
            {openPhase === 'closed'
              ? '点击解开丝带开启圣诞礼盒'
              : openPhase === 'untying'
                ? '正在解开顶部丝带...'
                : '正在揭盖展开姜饼屋...'}
          </button>
        </footer>
      ) : (
        <footer className="absolute bottom-3.5 left-1/2 -translate-x-1/2 z-20 max-w-[94vw] pointer-events-auto">
          <div className="sf-sketch-card px-2.5 py-2 flex flex-wrap items-center justify-center gap-1.5">
            {PRESETS.map((preset, idx) => (
              <button
                key={preset.id}
                type="button"
                data-testid={`house-window-${idx}`}
                onClick={() => openHouseWindow(idx, preset.id)}
                onMouseEnter={() => setHoveredIdx(idx)}
                onMouseLeave={() => setHoveredIdx(null)}
                className={`sf-sketch-outline px-2.5 py-1 text-[11px] font-medium transition-colors duration-150 whitespace-nowrap cursor-pointer ${
                  hoveredIdx === idx
                    ? 'bg-[var(--color-accent-primary-soft)] text-[var(--color-accent-primary)]'
                    : 'bg-[var(--color-bg-app)] text-[var(--color-text-primary)] hover:text-[var(--color-accent-primary)]'
                }`}
              >
                {idx + 1}. {preset.name}
              </button>
            ))}

            {state.customPresets.slice(0, 3).map((custom) => (
              <button
                key={custom.id}
                type="button"
                onClick={() => {
                  applyPreset(custom.id);
                  openHouseWindow(0, custom.id);
                }}
                className="sf-sketch-outline px-2.5 py-1 text-[11px] font-medium bg-[var(--color-accent-primary-soft)] text-[var(--color-accent-primary)] hover:bg-[var(--color-bg-hover)] transition-colors duration-150 whitespace-nowrap cursor-pointer"
              >
                我的：{custom.name}
              </button>
            ))}
          </div>
        </footer>
      )}
    </div>
  );
};
