import test from 'node:test';
import assert from 'node:assert/strict';
import {
  cleanContour,
  detectSelfIntersections,
  offsetContour,
  prepareContoursForExport,
  signedArea,
  unionPolygons,
} from './geometry';

test('cleanContour removes duplicate and collinear points and preserves closed shape', () => {
  const squareWithNoise = [
    { x: 0, y: 0 },
    { x: 0, y: 0 }, // duplicate
    { x: 5, y: 0 }, // collinear midpoint
    { x: 10, y: 0 },
    { x: 10, y: 10 },
    { x: 0, y: 10 },
  ];
  const res = cleanContour(squareWithNoise, 0.1);
  assert.equal(res.points.length, 4);
  assert.equal(res.duplicatePointsRemoved, 1);
  assert.equal(res.collinearPointsMerged, 1);
  assert.equal(res.selfIntersectionCount, 0);
  assert.equal(Math.round(signedArea(res.points)), 100);
});

test('detectSelfIntersections detects bowtie crossing and cleanContour repairs it', () => {
  const bowtie = [
    { x: 0, y: 0 },
    { x: 10, y: 10 },
    { x: 10, y: 0 },
    { x: 0, y: 10 },
  ];
  const hits = detectSelfIntersections(bowtie);
  assert.equal(hits.length, 1);

  const repaired = cleanContour(bowtie, 0.1);
  assert.equal(repaired.selfIntersectionCount, 0);
  assert.equal(Math.abs(Math.round(signedArea(repaired.points))), 100);
});

test('unionPolygons merges two overlapping rectangles into a single 8-vertex cross contour', () => {
  const horiz = [
    { x: -10, y: -2 },
    { x: 10, y: -2 },
    { x: 10, y: 2 },
    { x: -10, y: 2 },
  ];
  const vert = [
    { x: -2, y: -10 },
    { x: 2, y: -10 },
    { x: 2, y: 10 },
    { x: -2, y: 10 },
  ];
  const union = unionPolygons([horiz, vert]);
  assert.equal(union.length, 1);
  assert.equal(detectSelfIntersections(union[0]).length, 0);
  // Expected area: 20*4 + 20*4 - 4*4 = 144
  assert.ok(Math.abs(signedArea(union[0]) - 144) < 0.5);
});

test('offsetContour expands outer contour outward for kerf compensation', () => {
  const square = [
    { x: 0, y: 0 },
    { x: 10, y: 0 },
    { x: 10, y: 10 },
    { x: 0, y: 10 },
  ];
  const expanded = offsetContour(square, 0.5);
  assert.ok(Math.abs(signedArea(expanded) - 121) < 0.1);
});

test('prepareContoursForExport scales to targetSizeMm and rotates multi-layer copies', () => {
  const diamond = [
    { x: 0, y: -25 },
    { x: 25, y: 0 },
    { x: 0, y: 25 },
    { x: -25, y: 0 },
  ];
  const prep = prepareContoursForExport([diamond], { w: 50, h: 50 }, 100, 0, 0.5, 2, 30);
  assert.equal(prep.layers.length, 2);
  assert.equal(prep.totalPathCount, 2);
  assert.equal(prep.layers[1].rotationDeg, 30);
  assert.ok(Math.abs(prep.boundsMm.w - 100) < 0.5);
  assert.equal(prep.validation.isClosed, true);
  assert.equal(prep.validation.hasSelfIntersection, false);
});
