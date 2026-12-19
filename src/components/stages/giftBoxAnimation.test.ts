import test from 'node:test';
import assert from 'node:assert/strict';
import { computeGiftBoxOpenFrame } from './giftBoxAnimation';

test('ribbon unties completely before the lid starts lifting', () => {
  const start = computeGiftBoxOpenFrame(0);
  assert.equal(start.ribbonUntieProgress, 0);
  assert.equal(start.lidLiftProgress, 0);
  assert.equal(start.wallUnfoldProgress, 0);
  assert.equal(start.snowVisible, false);

  const midUntie = computeGiftBoxOpenFrame(0.5);
  assert.ok(midUntie.ribbonUntieProgress > 0.4 && midUntie.ribbonUntieProgress < 0.6);
  assert.equal(midUntie.lidLiftProgress, 0);
  assert.equal(midUntie.wallUnfoldProgress, 0);
  assert.equal(midUntie.boxOpacity, 1);

  const lidStarts = computeGiftBoxOpenFrame(1.02);
  assert.equal(lidStarts.ribbonUntieProgress, 1);
  assert.ok(lidStarts.lidLiftProgress > 0);
  assert.equal(lidStarts.wallUnfoldProgress, 0);
  assert.equal(lidStarts.snowVisible, true);
  assert.equal(lidStarts.boxOpacity, 1);
});

test('walls unfold after lid lifts and sequence completes smoothly', () => {
  const midUnfold = computeGiftBoxOpenFrame(1.7);
  assert.ok(midUnfold.lidLiftProgress > 0.95);
  assert.ok(midUnfold.wallUnfoldProgress > 0.2 && midUnfold.wallUnfoldProgress < 0.95);
  assert.equal(midUnfold.houseInteractive, true);
  assert.equal(midUnfold.complete, false);

  const end = computeGiftBoxOpenFrame(2.45);
  assert.equal(end.ribbonUntieProgress, 1);
  assert.equal(end.lidLiftProgress, 1);
  assert.equal(end.wallUnfoldProgress, 1);
  assert.equal(end.houseGrowProgress, 1);
  assert.equal(end.boxOpacity, 0);
  assert.equal(end.stageTransitionReady, true);
  assert.equal(end.complete, true);
});
