import test from 'node:test';
import assert from 'node:assert/strict';
import {
  BOW_RIBBON_THICK,
  BOW_RIBBON_WIDTH,
  buildLidCrossStrapFrames,
  buildOrUpdateRibbonStripGeometry,
  computeBowKnotPose,
  getCrossStrapTopY,
  LID_TOP_SURFACE_Y,
  STRAP_THICK,
  STRAP_WIDTH,
} from './ribbonKnotPhysics';

test('lid cross straps layer cleanly with strapZ bridging over strapX without clipping', () => {
  const strapXFrames = buildLidCrossStrapFrames('x', 3.84, 0.52);
  const strapZFrames = buildLidCrossStrapFrames('z', 3.84, 0.52);

  const centerX = strapXFrames.find((f) => Math.abs(f.pos.x) < 0.15 && Math.abs(f.pos.z) < 0.05);
  const centerZ = strapZFrames.find((f) => Math.abs(f.pos.z) < 0.15 && Math.abs(f.pos.x) < 0.05);
  assert.ok(centerX && centerZ, 'cross straps pass through lid center');
  assert.ok(
    centerZ.pos.y - centerX.pos.y >= STRAP_THICK * 1.2,
    `strapZ (${centerZ.pos.y}) must bridge strictly over strapX (${centerX.pos.y})`,
  );

  // Away from center, both straps lie flush above LID_TOP_SURFACE_Y
  const outerZ = strapZFrames.find((f) => f.pos.z > 1.2 && f.pos.z < 1.6);
  assert.ok(outerZ && outerZ.pos.y >= LID_TOP_SURFACE_Y + STRAP_THICK * 0.45);
});

test('bow knot obeys physical slip-untying and maintains zero lid or strand interpenetration across all u', () => {
  let prevTailX = -Infinity;
  let prevLoopSpan = Infinity;

  for (const u of [0, 0.2, 0.4, 0.6, 0.8, 1.0]) {
    const pose = computeBowKnotPose(u, 44);
    assert.ok(
      pose.minLidClearance >= 0.001,
      `at u=${u}, ribbon must never penetrate lid or cross straps (clearance=${pose.minLidClearance})`,
    );

    if (u <= 0.5) {
      assert.ok(
        pose.crossingSeparation >= BOW_RIBBON_THICK * 1.15,
        `at u=${u}, over/under knot crossing must keep >=1.15x ribbon thickness gap (sep=${pose.crossingSeparation})`,
      );
    }

    assert.ok(pose.loopSpanRatio <= prevLoopSpan + 1e-6, 'bow loops must shrink monotonically during untie');
    assert.ok(pose.tailExtensionX >= prevTailX - 1e-6, 'free tails must pull outward as loops slip free');
    prevLoopSpan = pose.loopSpanRatio;
    prevTailX = pose.tailExtensionX;

    // Verify collar clears central cross-strap height at every sample
    for (const cf of pose.knotCollar) {
      const floorY = getCrossStrapTopY(cf.pos.x, cf.pos.z) + BOW_RIBBON_THICK * 0.5;
      assert.ok(cf.pos.y >= floorY + 0.001, `collar sample dipped below strap at u=${u}`);
    }
  }

  const tied = computeBowKnotPose(0);
  const untied = computeBowKnotPose(1);
  assert.equal(tied.loopSpanRatio, 1);
  assert.equal(untied.loopSpanRatio, 0);
});

test('ribbon strip BufferGeometry builder updates cleanly without NaN coordinates', () => {
  const poseTied = computeBowKnotPose(0, 36);
  const geo = buildOrUpdateRibbonStripGeometry(poseTied.leftStrand, BOW_RIBBON_WIDTH, BOW_RIBBON_THICK, {
    swallowtailTip: true,
  });

  const poseUntied = computeBowKnotPose(1, 36);
  buildOrUpdateRibbonStripGeometry(poseUntied.leftStrand, STRAP_WIDTH * 0.65, BOW_RIBBON_THICK, {
    swallowtailTip: true,
    existing: geo,
  });

  const pos = geo.attributes.position;
  assert.ok(pos.count > 100);
  for (let i = 0; i < pos.count; i++) {
    assert.ok(Number.isFinite(pos.getX(i)));
    assert.ok(Number.isFinite(pos.getY(i)));
    assert.ok(Number.isFinite(pos.getZ(i)));
  }
  geo.dispose();
});
