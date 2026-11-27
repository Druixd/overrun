import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { Sfx } from '../src/game/audio.js';

test('the foley manifest resolves to bundled Ogg clips', async (t) => {
  t.mock.method(globalThis, 'fetch', async (url) => new Response(await readFile(url)));
  const sfx = new Sfx();
  await sfx.loadSamples({
    async decodeAudioData(data) {
      assert.equal(Buffer.from(data).toString('ascii', 0, 4), 'OggS');
      return { duration: 1 };
    },
  });
  assert.equal(sfx.samples.size, 18);
});

test('dash foley fades a long sample and uses its synthesized layers if the sample is unavailable', () => {
  const sfx = new Sfx();
  const scheduled = [];
  sfx.ctx = {
    currentTime: 3,
    createBufferSource: () => ({
      playbackRate: {},
      connect() {},
      start: (t) => scheduled.push(['start', t]),
      stop: (t) => scheduled.push(['stop', t]),
    }),
  };
  sfx.out = () => ({
    gain: {
      value: 0.2,
      setValueAtTime() {},
      linearRampToValueAtTime: (value, t) => scheduled.push(['fade', value, t]),
    },
  });
  sfx.tone = () => scheduled.push('tone');
  sfx.noiseBurst = () => scheduled.push('noise');
  sfx.dash();
  assert.deepEqual(scheduled.splice(0), ['noise', 'tone']);
  sfx.samples.set('thrusterFire_001', { duration: 5 });
  sfx.dash();
  assert.deepEqual(scheduled, [['start', 3], ['fade', 0, 3.27], ['stop', 3.27], 'noise', 'tone']);
});

test('the score schedules near-future notes and does not replay beats after a pause', () => {
  const sfx = new Sfx();
  const notes = [];
  sfx.ctx = { currentTime: 2 };
  sfx.tone = ({ delay }) => notes.push(delay);
  sfx.noiseBurst = ({ delay }) => notes.push(delay);
  sfx.setMusic(true, 2, false, true);
  assert.ok(notes.length > 0 && notes.every((delay) => delay >= 0 && delay < 0.075));
  assert.equal(sfx.music.step, 1);
  sfx.ctx.currentTime = 6;
  sfx.setMusic(true, 2, false, true);
  assert.equal(sfx.music.step, 2);
  assert.ok(notes.every((delay) => delay >= 0 && delay < 0.075));
  sfx.setMusic(true, 2, true, true);
  assert.equal(sfx.music.step, 1);
  assert.ok(Math.abs(sfx.music.interval - 15 / 154) < 1e-10);
});
