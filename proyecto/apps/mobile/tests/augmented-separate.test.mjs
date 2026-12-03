import assert from 'node:assert/strict';
import { test } from 'node:test';
import { separate } from '../src/augmented/separate.ts';

const view = { width: 400, height: 800 };
const box = (id, x, y, w = 100, h = 50, fixed = false) => ({ id, x, y, width: w, height: h, fixed });
const placed = (b, o) => ({ x: b.x + o.get(b.id).dx, y: b.y + o.get(b.id).dy, w: b.width, h: b.height });
const overlap = (p, q) => p.x < q.x + q.w && q.x < p.x + p.w && p.y < q.y + q.h && q.y < p.y + p.h;

test('dos tarjetas encimadas se separan y dejan de pisarse', () => {
  const a = box('a', 100, 100), b = box('b', 150, 110);
  const o = separate([a, b], new Map(), view);
  assert.ok(!overlap(placed(a, o), placed(b, o)));
});

test('la tarjeta enfocada no se mueve: se aparta la otra', () => {
  const f = box('f', 100, 100, 200, 100, true), c = box('c', 150, 150);
  const o = separate([f, c], new Map(), view);
  assert.deepEqual(o.get('f'), { dx: 0, dy: 0 });
  assert.ok(!overlap(placed(f, o), placed(c, o)));
});

test('tres tarjetas en fila se acomodan sin pisarse', () => {
  const boxes = [box('a', 100, 300), box('b', 140, 305), box('c', 180, 300)];
  const o = separate(boxes, new Map(), view, { iterations: 20 });
  for (let i = 0; i < 3; i++) for (let j = i + 1; j < 3; j++) assert.ok(!overlap(placed(boxes[i], o), placed(boxes[j], o)), `${i}-${j}`);
});

test('sin conflicto vuelven poco a poco a su sitio y no salen de la pantalla', () => {
  const a = box('a', 10, 100);
  const o = separate([a], new Map([['a', { dx: 40, dy: 0 }]]), view, { decay: 0.5 });
  assert.deepEqual(o.get('a'), { dx: 20, dy: 0 });
  const edge = box('e', -30, 100);
  assert.equal(separate([edge], new Map(), view).get('e').dx, 34);
});

test('entre imágenes parte de la posición anterior (no salta)', () => {
  const a = box('a', 100, 100), b = box('b', 150, 110);
  const first = separate([a, b], new Map(), view);
  const second = separate([a, b], first, view);
  assert.ok(Math.abs(second.get('a').dx - first.get('a').dx) < 30);
});

test('una tarjeta pequeña con su hueco ocupado se va al otro lado de su QR', async () => {
  const { placeCards } = await import('../src/augmented/separate.ts');
  const code = box('q', 150, 300, 50, 50);
  const card = box('a', 125, 356, 100, 40); // debajo del QR
  const focused = box('f', 100, 360, 200, 100, true); // ocupa el hueco de abajo
  const spots = placeCards([focused, card], new Map([['a', code]]), () => true, new Map(), view);
  assert.equal(spots.get('a').slot, 1);
  assert.ok(card.y + spots.get('a').dy + card.height <= code.y, 'queda encima del QR');
  assert.deepEqual(spots.get('f'), { dx: 0, dy: 0 });
});

test('no se va a un lado que se sale de la pantalla', async () => {
  const { placeCards } = await import('../src/augmented/separate.ts');
  const code = box('q', 330, 300, 50, 50);
  const card = box('a', 305, 356, 100, 40);
  const blocker = box('f', 250, 356, 150, 100, true);
  const spots = placeCards([blocker, card], new Map([['a', code]]), () => true, new Map(), view);
  assert.notEqual(spots.get('a').slot, 3);
});

test('mantiene su sitio anterior si el cambio no compensa (no salta de un lado a otro)', async () => {
  const { placeCards } = await import('../src/augmented/separate.ts');
  const code = box('q', 150, 300, 50, 50);
  const card = box('a', 125, 356, 100, 40);
  const spots = placeCards([card], new Map([['a', code]]), () => true, new Map([['a', { dx: 0, dy: -96, slot: 1 }]]), view);
  assert.equal(spots.get('a').slot, 1);
});
