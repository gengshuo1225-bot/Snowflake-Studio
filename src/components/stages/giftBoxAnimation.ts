export interface GiftBoxAnimationFrame {
  /** 0 = tied closed slip-bow, 1 = knot untied into relaxed flat ribbon tails on lid */
  ribbonUntieProgress: number;
  /** 0 = resting on box, 1 = lifted cleanly above */
  lidLiftProgress: number;
  /** 0 = vertical closed walls, 1 = unfolded outward 89 deg */
  wallUnfoldProgress: number;
  /** 0 = tucked small inside box, 1 = full hero gingerbread house scale */
  houseGrowProgress: number;
  /** Fade-out opacity of the unfolded cardboard box, straps, and untied lid ribbon */
  boxOpacity: number;
  /** Camera damp active window during unboxing */
  cameraGlideActive: boolean;
  /** Whether house windows can be hovered/clicked seamlessly mid-open */
  houseInteractive: boolean;
  /** Whether falling snow should be visible */
  snowVisible: boolean;
  /** Whether the transition callback to 'house' stage should fire */
  stageTransitionReady: boolean;
  /** Whole opening sequence finished */
  complete: boolean;
}

function easeOutCubic(x: number): number {
  const c = Math.max(0, Math.min(1, x));
  return 1 - Math.pow(1 - c, 3);
}

function easeInOutCubic(x: number): number {
  const c = Math.max(0, Math.min(1, x));
  return c < 0.5 ? 4 * c * c * c : 1 - Math.pow(-2 * c + 2, 3) / 2;
}

/**
 * Deterministic 2-stage gift box unboxing timeline:
 *   0.00s .. 1.00s : ONLY the top bow knot physically unties via slip-loop pull (cross straps stay locked on lid)
 *   0.92s .. 1.54s : Box lid (carrying cross straps & untied resting ribbon) lifts upward from above
 *   1.24s .. 2.08s : 4 box walls unfold outward + nested gingerbread house grows
 *   1.90s .. 2.40s : Box panels & lid fade out cleanly leaving the house & falling snow
 */
export function computeGiftBoxOpenFrame(elapsedSec: number): GiftBoxAnimationFrame {
  const t = Math.max(0, elapsedSec);

  const ribbonRaw = Math.min(1, t / 1.0);
  const ribbonUntieProgress = easeInOutCubic(ribbonRaw);

  const lidRaw = t <= 0.92 ? 0 : Math.min(1, (t - 0.92) / 0.62);
  const lidLiftProgress = easeOutCubic(lidRaw);

  const wallRaw = t <= 1.24 ? 0 : Math.min(1, (t - 1.24) / 0.84);
  const wallUnfoldProgress = easeOutCubic(wallRaw);

  const boxOpacity = t < 1.90 ? 1 : Math.max(0, 1 - (t - 1.90) / 0.48);

  return {
    ribbonUntieProgress,
    lidLiftProgress,
    wallUnfoldProgress,
    houseGrowProgress: wallUnfoldProgress,
    boxOpacity,
    cameraGlideActive: t >= 1.12 && t <= 2.42,
    houseInteractive: t >= 1.62,
    snowVisible: t >= 0.92,
    stageTransitionReady: t >= 1.90,
    complete: t >= 2.40,
  };
}
