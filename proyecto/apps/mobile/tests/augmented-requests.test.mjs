import assert from 'node:assert/strict';
import { test } from 'node:test';
import { BATCH_MS, createCardRequests, RETRY_MS } from '../src/augmented/card-requests.ts';

/** Manual clock: timers run only when the test advances time. */
function fakeClock() {
  let now = 0;
  let timers = [];
  return {
    now: () => now,
    setTimeout: (fn, ms) => { const t = { at: now + ms, fn }; timers.push(t); return t; },
    clearTimeout: (t) => { timers = timers.filter((x) => x !== t); },
    async advance(ms) {
      now += ms;
      const due = timers.filter((t) => t.at <= now);
      timers = timers.filter((t) => t.at > now);
      for (const t of due) t.fn();
      // Lets the awaited loader and the delivery run.
      for (let i = 0; i < 5; i++) await Promise.resolve();
    },
  };
}

/** Loader that records each call; `answer` decides the value of each id. */
function fakeLoader(answer = (id) => `ok:${id}`) {
  const calls = [];
  const load = async (ids) => { calls.push(ids); return new Map(ids.map((id) => [id, answer(id)])); };
  return { calls, load };
}

const transient = (value) => value.startsWith('off');

test('un código ya respondido no se vuelve a pedir aunque la cámara lo lea en cada imagen', async () => {
  const clock = fakeClock();
  const { calls, load } = fakeLoader();
  const delivered = [];
  const r = createCardRequests(load, (m) => delivered.push(m), transient, clock);
  for (let i = 0; i < 30; i++) { r.want(['A']); await clock.advance(33); }
  assert.equal(calls.length, 1);
  assert.deepEqual(calls[0], ['A']);
  assert.equal(delivered.length, 1);
});

test('los códigos que aparecen en imágenes seguidas van en una sola petición', async () => {
  const clock = fakeClock();
  const { calls, load } = fakeLoader();
  const r = createCardRequests(load, () => {}, transient, clock);
  r.want(['A']);
  await clock.advance(30);
  r.want(['A', 'B']);
  await clock.advance(30);
  r.want(['A', 'B', 'C']);
  await clock.advance(BATCH_MS);
  assert.deepEqual(calls, [['A', 'B', 'C']]);
});

test('mientras una petición está en curso, el mismo código no se pide otra vez', async () => {
  const clock = fakeClock();
  const calls = [];
  let release;
  const load = (ids) => { calls.push(ids); return new Promise((resolve) => { release = () => resolve(new Map(ids.map((id) => [id, 'ok']))); }); };
  const r = createCardRequests(load, () => {}, transient, clock);
  r.want(['A']);
  await clock.advance(BATCH_MS);
  for (let i = 0; i < 10; i++) { r.want(['A']); await clock.advance(33); }
  release();
  await clock.advance(0);
  r.want(['A']);
  await clock.advance(BATCH_MS);
  assert.equal(calls.length, 1);
});

test('sin conexión se muestra el aviso y se reintenta con espera creciente mientras el código siga a la vista', async () => {
  const clock = fakeClock();
  let online = false;
  const { calls, load } = fakeLoader((id) => (online ? `ok:${id}` : `offline:${id}`));
  const delivered = [];
  const r = createCardRequests(load, (m) => delivered.push([...m.values()][0]), transient, clock);
  r.want(['A']);
  await clock.advance(BATCH_MS);
  assert.equal(calls.length, 1);
  assert.deepEqual(delivered, ['offline:A']);
  // Antes de la espera no se vuelve a pedir.
  r.want(['A']);
  await clock.advance(RETRY_MS[0] - 1);
  r.want(['A']);
  await clock.advance(BATCH_MS);
  assert.equal(calls.length, 1);
  // Pasada la espera, sí.
  await clock.advance(RETRY_MS[0]);
  r.want(['A']);
  await clock.advance(BATCH_MS);
  assert.equal(calls.length, 2);
  // Vuelve la conexión: la respuesta es definitiva y ya no se pide más.
  online = true;
  await clock.advance(RETRY_MS[1]);
  r.want(['A']);
  await clock.advance(BATCH_MS);
  assert.equal(calls.length, 3);
  assert.equal(delivered.at(-1), 'ok:A');
  await clock.advance(60_000);
  r.want(['A']);
  await clock.advance(BATCH_MS);
  assert.equal(calls.length, 3);
});

test('un fallo del cargador no deja el código bloqueado: se reintenta más tarde', async () => {
  const clock = fakeClock();
  let fail = true;
  const calls = [];
  const load = async (ids) => { calls.push(ids); if (fail) throw new Error('db'); return new Map(ids.map((id) => [id, 'ok'])); };
  const delivered = [];
  const r = createCardRequests(load, (m) => delivered.push(m), transient, clock);
  r.want(['A']);
  await clock.advance(BATCH_MS);
  assert.equal(delivered.length, 0);
  fail = false;
  await clock.advance(RETRY_MS[0]);
  r.want(['A']);
  await clock.advance(BATCH_MS);
  assert.equal(calls.length, 2);
  assert.equal(delivered.length, 1);
});

test('al cerrar la vista no se pide nada más ni se entregan respuestas tardías', async () => {
  const clock = fakeClock();
  const { calls, load } = fakeLoader();
  const delivered = [];
  const r = createCardRequests(load, (m) => delivered.push(m), transient, clock);
  r.want(['A']);
  r.stop();
  await clock.advance(BATCH_MS);
  r.want(['B']);
  await clock.advance(BATCH_MS);
  assert.equal(calls.length, 0);
  assert.equal(delivered.length, 0);
});
