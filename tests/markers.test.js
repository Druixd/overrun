import { test } from 'node:test';
import assert from 'node:assert/strict';
import { pickMarkers, HIDE_NEAR, GUN_RANGE, GUNS_SHOWN, KEY_RANGE } from '../src/logic/markers.js';

test('key stations always show; lockers and each tonic show their nearest one', () => {
  const items = [
    { kind: 'forge', key: true, x: 70, z: 0 },
    { kind: 'locker', x: 10, z: 0 },
    { kind: 'locker', x: 20, z: 0 },
    { kind: 'tonic', group: 'tonic:quickdraw', x: 12, z: 0 },
    { kind: 'tonic', group: 'tonic:ironhide', x: 30, z: 0 },
    { kind: 'tonic', group: 'tonic:quickdraw', x: 25, z: 0 },
  ];
  const got = pickMarkers(items, 0, 0).map((m) => `${m.group || m.kind}@${m.x}`);
  assert.deepEqual(got.sort(), ['forge@70', 'locker@10', 'tonic:ironhide@30', 'tonic:quickdraw@12'].sort());
});

test('wall guns: only the nearest few, and only close by', () => {
  const items = [5, 8, 11, GUN_RANGE + 2].map((x) => ({ kind: 'gun', x, z: 0 }));
  const got = pickMarkers(items, 0, 0);
  assert.equal(got.length, GUNS_SHOWN);
  assert.deepEqual(got.map((m) => m.x), [5, 8]);
});

test('nothing shows when you are standing at it, and far key stations drop out', () => {
  const items = [{ kind: 'crate', key: true, x: HIDE_NEAR - 1, z: 0 }, { kind: 'forge', key: true, x: KEY_RANGE + 5, z: 0 }];
  assert.equal(pickMarkers(items, 0, 0).length, 0);
});
