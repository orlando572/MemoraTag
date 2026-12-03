import assert from 'node:assert/strict';
import { test } from 'node:test';
import { SLOT } from '../src/augmented/scene.ts';
import { stabilize } from '../src/augmented/stabilize.ts';

/** Scene slot with the card's top-left corner at (x, y) and a 200×100 card. */
function slot(x, y) {
  const v = new Array(SLOT.length).fill(0);
  [[x + 50, y + 120], [x + 110, y + 120], [x + 110, y + 180], [x + 50, y + 180]].forEach(([a, b], i) => { v[i * 2] = a; v[i * 2 + 1] = b; });
  [[x, y], [x + 200, y], [x + 200, y + 100], [x, y + 100]].forEach(([a, b], i) => { v[8 + i * 2] = a; v[9 + i * 2] = b; });
  v[SLOT.hasCard] = 1;
  return v;
}

test('con la mano quieta la tarjeta queda inmóvil aunque la detección tiemble', () => {
  let states = new Map();
  const seen = [];
  for (let f = 0; f < 90; f++) {
    // ±3 px de temblor en el borde lejano de la tarjeta.
    const r = stabilize(states, { a: slot(100 + (f % 2 ? 3 : -3), 300 + (f % 3) - 1) }, f * 33);
    states = r.states;
    if (f >= 45) seen.push(r.scene.a[8]);
  }
  assert.equal(Math.max(...seen) - Math.min(...seen), 0, 'no se mueve ni un píxel');
});

test('al mover el celular la tarjeta sigue al objeto', () => {
  let states = new Map();
  let last;
  for (let f = 0; f < 10; f++) { last = stabilize(states, { a: slot(100, 300) }, f * 33); states = last.states; }
  for (let f = 1; f <= 10; f++) { last = stabilize(states, { a: slot(100 + f * 20, 300) }, 330 + f * 33); states = last.states; }
  for (let f = 1; f <= 10; f++) { last = stabilize(states, { a: slot(300, 300) }, 660 + f * 33); states = last.states; }
  assert.ok(Math.abs(last.scene.a[8] - 300) < 3, `queda en ${last.scene.a[8].toFixed(1)}`);
});

test('una tarjeta nueva aparece en su sitio y los indicadores pasan tal cual', () => {
  const r = stabilize(new Map(), { a: slot(10, 20) }, 0);
  assert.equal(r.scene.a[8], 10);
  assert.equal(r.scene.a[SLOT.hasCard], 1);
  const gone = { a: slot(10, 20) };
  gone.a[SLOT.hasCard] = 0;
  gone.a[8] = 500;
  assert.equal(stabilize(r.states, gone, 33).scene.a[8], 500, 'al cambiar de estado no se arrastra el filtro anterior');
});
