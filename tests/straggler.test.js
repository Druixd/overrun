import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createStraggler, stepStraggler, WINDOW, HIDDEN_STRIKES, SEEN_STRIKES } from '../src/logic/straggler.js';

const run = (s, secs, distAt, opts) => {
  let fired = -1;
  for (let t = 0; t < secs; t += 0.1) if (stepStraggler(s, distAt(t), 0.1, opts) && fired < 0) fired = t;
  return fired;
};

test('a zombie stuck out of sight re-enters after a few windows', () => {
  const t = run(createStraggler(), 30, () => 20);
  assert.ok(t > 0 && Math.abs(t - WINDOW * HIDDEN_STRIKES) < 0.5, `fired at ${t}`);
});

test('one you can see is given longer', () => {
  const t = run(createStraggler(), 40, () => 20, { seen: true });
  assert.ok(Math.abs(t - WINDOW * SEEN_STRIKES) < 0.5, `fired at ${t}`);
});

test('a zombie closing in, or already close, is left alone', () => {
  assert.equal(run(createStraggler(), 60, (t) => Math.max(7, 60 - t)), -1);
  assert.equal(run(createStraggler(), 60, () => 3), -1);
});

test('busy zombies (attacking a decoy, entering) never count as stuck', () => {
  assert.equal(run(createStraggler(), 60, () => 20, { busy: true }), -1);
});
