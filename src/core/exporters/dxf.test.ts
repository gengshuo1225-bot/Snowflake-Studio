import test from 'node:test';
import assert from 'node:assert/strict';
import { exportSnowflakeDXF } from './dxf';
import { exportSnowflakeSVG } from './svg';
import { exportSnowflakeSTL } from './stl';
import { exportSnowflakeGcode } from './gcode';
import { generateSnowflake } from '../snowflake';
import { DEFAULT_PARAMS, PRESETS, sampleAestheticParams } from '../../state/presets';
import { SnowflakeParams } from '../../types';

const BASE_PARAMS: SnowflakeParams = { ...DEFAULT_PARAMS, imperfection: 0 };

test('DXF exporter produces valid R12 AC1009 header and EOF marker', () => {
  const square = [
    [
      { x: -10, y: -10 },
      { x: 10, y: -10 },
      { x: 10, y: 10 },
      { x: -10, y: 10 },
    ],
  ];
  const res = exportSnowflakeDXF(square, { w: 20, h: 20 }, BASE_PARAMS, true);
  assert.ok(res.content.includes('AC1009'));
  assert.ok(res.content.includes('$INSUNITS\n70\n4'));
  assert.ok(res.content.trim().endsWith('EOF'));
});

test('DXF exporter writes closed POLYLINE (flag 70 = 1) with VERTEX and SEQEND', () => {
  const tri = [
    [
      { x: 0, y: -10 },
      { x: 10, y: 10 },
      { x: -10, y: 10 },
    ],
  ];
  const res = exportSnowflakeDXF(tri, { w: 20, h: 20 }, BASE_PARAMS, false);
  assert.ok(res.content.includes('0\nPOLYLINE\n'));
  assert.ok(res.content.includes('70\n1\n'));
  const vertexCount = res.content.split('0\nVERTEX\n').length - 1;
  assert.equal(vertexCount, 3);
  assert.ok(res.content.includes('0\nSEQEND\n'));
});

test('DXF exporter supports multi-layer export with distinct layer names', () => {
  const multiParams = { ...BASE_PARAMS, layers: 3, layerRotationDeg: 15 };
  const shape = generateSnowflake(multiParams);
  const res = exportSnowflakeDXF(shape.contours, shape.bounds, multiParams, true);
  assert.ok(res.content.includes('SNOWFLAKE_L1'));
  assert.ok(res.content.includes('SNOWFLAKE_L2'));
  assert.ok(res.content.includes('SNOWFLAKE_L3'));
  assert.equal(res.prep.layers.length, 3);
});

test('generateSnowflake produces closed, non-self-intersecting contours across Nakaya temperature regimes', () => {
  for (const temp of [-2, -5, -15, -22]) {
    const shape = generateSnowflake({ ...BASE_PARAMS, temperature: temp });
    assert.ok(shape.contours.length >= 1, `Expected contours at ${temp}C`);
    assert.equal(shape.validation.isClosed, true, `Expected closed contours at ${temp}C`);
    assert.equal(shape.validation.selfIntersectionCount, 0, `Unexpected self-intersection at ${temp}C`);
    assert.ok(shape.skeleton.length >= 6, `Expected skeleton lines at ${temp}C`);
  }
});

test('all 6 presets and 20 aesthetic random samples produce closed valid snowflakes without self-intersections', () => {
  for (const preset of PRESETS) {
    const p = { ...DEFAULT_PARAMS, ...preset.params };
    const shape = generateSnowflake(p);
    assert.ok(shape.contours.length >= 1, `Preset ${preset.id} should have >=1 contour`);
    assert.equal(shape.validation.isClosed, true, `Preset ${preset.id} should be closed`);
    assert.equal(shape.validation.selfIntersectionCount, 0, `Preset ${preset.id} had self-intersections`);
  }

  let current = { ...DEFAULT_PARAMS };
  for (let i = 0; i < 20; i++) {
    current = sampleAestheticParams(current);
    const shape = generateSnowflake(current);
    assert.ok(shape.contours.length >= 1, `Random sample ${i} missing contours`);
    assert.equal(shape.validation.isClosed, true, `Random sample ${i} not closed`);
    assert.equal(shape.validation.selfIntersectionCount, 0, `Random sample ${i} self-intersected`);
  }
});

test('SVG, STL, and G-code exporters generate accurate physical output', () => {
  const shape = generateSnowflake(DEFAULT_PARAMS);

  const svg = exportSnowflakeSVG(shape.contours, shape.bounds, DEFAULT_PARAMS, true);
  assert.ok(svg.content.includes('width="100mm" height="100mm" viewBox="0 0 100 100"'));
  assert.ok(svg.content.includes('<g id="layer-1"'));
  assert.ok(svg.content.includes('fill="none"'));

  const stl = exportSnowflakeSTL(shape.contours, shape.bounds, DEFAULT_PARAMS);
  assert.ok(stl.triangleCount > 20);
  assert.equal(stl.buffer.byteLength, 84 + stl.triangleCount * 50);

  const gcode = exportSnowflakeGcode(shape.contours, shape.bounds, DEFAULT_PARAMS, 800, 75);
  assert.ok(gcode.content.includes('G21'));
  assert.ok(gcode.content.includes('G90'));
  assert.ok(gcode.content.includes('G0 X'));
  assert.ok(gcode.content.includes('G1 X'));
  assert.ok(gcode.content.includes('F800'));
});

