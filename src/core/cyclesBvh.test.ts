import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import {
  buildTriangleBvh,
  extractTrianglesFromGeometry,
  intersectBvhCpu,
  BvhTriangleInput,
} from './cyclesBvh';

test('extractTrianglesFromGeometry preserves cap and side material slots from ExtrudeGeometry', () => {
  const shape = new THREE.Shape();
  shape.moveTo(-1, -1);
  shape.lineTo(1, -1);
  shape.lineTo(1, 1);
  shape.lineTo(-1, 1);
  shape.closePath();

  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: 0.5,
    bevelEnabled: true,
    bevelThickness: 0.05,
    bevelSize: 0.05,
    bevelSegments: 1,
  });

  const tris: BvhTriangleInput[] = [];
  const mat = new THREE.Matrix4().makeRotationX(-Math.PI / 2);
  extractTrianglesFromGeometry(geo, mat, tris);

  assert.ok(tris.length > 10, 'extruded geometry should yield multiple triangles');
  const capCount = tris.filter((t) => t.matSlot === 0).length;
  const sideCount = tris.filter((t) => t.matSlot === 1).length;
  assert.ok(capCount > 0, 'should extract cap triangles (matSlot 0)');
  assert.ok(sideCount > 0, 'should extract side bevel triangles (matSlot 1)');
  geo.dispose();
});

test('buildTriangleBvh packs nodes/triangles and intersectBvhCpu matches hits & misses', () => {
  const shape = new THREE.Shape();
  shape.moveTo(-2, -2);
  shape.lineTo(2, -2);
  shape.lineTo(0, 2);
  shape.closePath();

  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: 0.8,
    bevelEnabled: false,
  });
  const tris: BvhTriangleInput[] = [];
  extractTrianglesFromGeometry(geo, new THREE.Matrix4().identity(), tris);
  geo.dispose();

  const bvh = buildTriangleBvh(tris);
  assert.equal(bvh.triangleCount, tris.length);
  assert.ok(bvh.nodeCount >= 1);
  assert.ok(bvh.boundsMin[0] <= -2 && bvh.boundsMax[0] >= 2);

  // Ray hitting the front cap along -Z
  const hitFront = intersectBvhCpu(bvh, [0, 0, 5], [0, 0, -1]);
  assert.ok(hitFront !== null, 'center ray should hit extruded triangle');
  assert.ok(Math.abs(hitFront.t - 4.2) < 0.05, `expected t ~ 4.2, got ${hitFront.t}`);
  assert.equal(hitFront.matSlot, 0);

  // Ray hitting the side wall along -X
  const hitSide = intersectBvhCpu(bvh, [5, -1, 0.4], [-1, 0, 0]);
  assert.ok(hitSide !== null, 'side ray should hit extruded side wall');
  assert.equal(hitSide.matSlot, 1);

  // Ray missing completely
  const miss = intersectBvhCpu(bvh, [10, 10, 5], [0, 0, -1]);
  assert.equal(miss, null);
});

test('buildTriangleBvh handles empty triangle arrays safely', () => {
  const bvh = buildTriangleBvh([]);
  assert.equal(bvh.triangleCount, 0);
  assert.equal(bvh.nodeCount, 1);
  const miss = intersectBvhCpu(bvh, [0, 0, 5], [0, 0, -1]);
  assert.equal(miss, null);
});
