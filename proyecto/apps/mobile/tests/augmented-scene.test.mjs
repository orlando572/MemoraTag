import assert from 'node:assert/strict';
import { test } from 'node:test';
import { buildScene, encodeScene, signature, SLOT, smoothScene } from '../src/augmented/scene.ts';
import { quadMatrix, apply } from '../src/augmented/homography.ts';

const view = { width: 400, height: 800 };
const sizes = { focused: { width: 240, height: 124 }, compact: { width: 190, height: 70 } };
const sizeOf = (_card, big) => (big ? sizes.focused : sizes.compact);
const square = (cx, cy, s = 60) => { const h = s / 2; return [{ x: cx - h, y: cy - h }, { x: cx + h, y: cy - h }, { x: cx + h, y: cy + h }, { x: cx - h, y: cy + h }]; };
const anchor = (key, cx, cy, s = 60) => ({ key, corners: square(cx, cy, s), center: { x: cx, y: cy }, side: s });
const card = (id) => ({ kind: 'personal', id, name: id, openIssues: 0, lastMaintenance: null });
const bbox = (pts) => { const xs = pts.map((p) => p.x), ys = pts.map((p) => p.y); return { x: Math.min(...xs), y: Math.min(...ys), w: Math.max(...xs) - Math.min(...xs), h: Math.max(...ys) - Math.min(...ys) }; };
const overlap = (p, q) => p.x < q.x + q.w && q.x < p.x + p.w && p.y < q.y + q.h && q.y < p.y + p.h;

test('cuatro QR juntos: las tarjetas no se pisan ni tapan códigos, y la enfocada no se mueve', () => {
  // Etiquetas de 40 px separadas 45 px: las tarjetas pequeñas (95 px) chocarían.
  const anchors = [anchor('a', 155, 400, 40), anchor('b', 200, 400, 40), anchor('c', 245, 400, 40), anchor('d', 200, 450, 40)];
  const cards = new Map(anchors.map((a) => [a.key, card(a.key)]));
  let prev = new Map();
  let scene;
  for (let i = 0; i < 4; i++) { scene = buildScene(anchors, cards, (k) => k === 'b', prev, view, sizeOf); prev = scene.offsets; }
  const boxes = scene.items.map((it) => bbox(it.corners));
  const codes = scene.items.map((it) => bbox(it.qr));
  boxes.forEach((b, i) => codes.forEach((q, j) => assert.ok(!overlap(b, q), `la tarjeta ${i} tapa el QR ${j}`)));
  for (let i = 0; i < boxes.length; i++) for (let j = i + 1; j < boxes.length; j++) assert.ok(!overlap(boxes[i], boxes[j]), `${i}-${j}`);
  assert.deepEqual(scene.offsets.get('b'), { dx: 0, dy: 0 });
  assert.ok(scene.items.some((it) => it.line), 'una tarjeta apartada lleva línea a su QR');
});

test('un código sin datos de objeto solo tiene marco, sin tarjeta', () => {
  const { items } = buildScene([anchor('x', 200, 400)], new Map(), () => false, new Map(), view, sizeOf);
  assert.equal(items[0].card, null);
  assert.equal(encodeScene(items).x[SLOT.hasCard], 0);
});

test('la escena se codifica y la matriz vuelve a dibujar la tarjeta en sus esquinas', () => {
  const { items } = buildScene([anchor('a', 200, 400)], new Map([['a', card('a')]]), () => true, new Map(), view, sizeOf);
  const v = encodeScene(items).a;
  const m = quadMatrix(v, SLOT.card, sizes.focused);
  const p = apply(m, { x: sizes.focused.width, y: sizes.focused.height });
  assert.ok(Math.abs(p.x - v[SLOT.card + 4]) < 1e-6 && Math.abs(p.y - v[SLOT.card + 5]) < 1e-6);
});

test('el suavizado avanza hacia el destino; lo nuevo aparece en su sitio', () => {
  const target = { a: new Array(SLOT.length).fill(10) };
  target.a[SLOT.hasCard] = 1;
  const prev = { a: new Array(SLOT.length).fill(0) };
  prev.a[SLOT.hasCard] = 1;
  assert.equal(smoothScene(prev, target, 0.5).a[0], 5);
  assert.equal(smoothScene({}, target, 0.5).a[0], 10);
  prev.a[SLOT.hasCard] = 0; // la tarjeta acaba de aparecer: no viene volando desde (0,0)
  assert.equal(smoothScene(prev, target, 0.5).a[8], 10);
});

test('la escena quieta deja de cambiar: smoothScene devuelve el mismo objeto', () => {
  const target = { a: [10, 0, 0] };
  const settled = { a: [10.01, 0, 0] };
  assert.equal(smoothScene(settled, target, 0.5), settled);
  assert.notEqual(smoothScene({ a: [0, 0, 0] }, target, 0.5), target);
  assert.notEqual(smoothScene({ ...settled, b: [1] }, target, 0.5).b, [1]);
});

test('con lente, la escena lleva sombra de cada tarjeta', async () => {
  const { lensFor } = await import('../src/augmented/homography.ts');
  const { items } = buildScene([anchor('a', 200, 400)], new Map([['a', card('a')]]), () => true, new Map(), view, sizeOf, lensFor(view));
  const v = encodeScene(items).a;
  assert.equal(v[SLOT.hasShadow], 1);
  assert.equal(v.length, SLOT.length);
});

test('al agrandarse una tarjeta salta a su sitio nuevo: la cara grande nunca se estira sobre la pequeña', () => {
  const prev = { a: new Array(SLOT.length).fill(0) };
  prev.a[SLOT.hasCard] = 1;
  const target = { a: new Array(SLOT.length).fill(50) };
  target.a[SLOT.hasCard] = 1;
  target.a[SLOT.big] = 1;
  const next = smoothScene(prev, target, 0.2).a;
  assert.equal(next[SLOT.card], 50);
  assert.equal(next[SLOT.shadow], 50);
  assert.equal(next[SLOT.big], 1);
  assert.equal(next[SLOT.qr], 10); // el marco del QR sigue deslizándose
});

test('tras cambiar de tamaño la animación avanza de 0 a 1 y luego la escena se queda quieta', () => {
  const target = { a: new Array(SLOT.length).fill(0) };
  target.a[SLOT.hasCard] = 1; target.a[SLOT.big] = 1; target.a[SLOT.grow] = 1;
  const before = { a: target.a.slice() };
  before.a[SLOT.big] = 0;
  let s = smoothScene(before, target, 0.5, 0.4);
  assert.equal(s.a[SLOT.grow], 0);
  s = smoothScene(s, target, 0.5, 0.4);
  assert.ok(Math.abs(s.a[SLOT.grow] - 0.4) < 1e-9);
  s = smoothScene(smoothScene(s, target, 0.5, 0.4), target, 0.5, 0.4);
  assert.equal(s.a[SLOT.grow], 1);
  assert.equal(smoothScene(s, target, 0.5, 0.4), s);
});

test('la vista solo se vuelve a pintar si cambia algo, no por el orden en que la cámara entrega los códigos', () => {
  const cards = new Map([['A', {}], ['B', {}]]);
  const a = { key: 'A', big: true }, b = { key: 'B', big: false }, c = { key: 'C', big: false };
  assert.equal(signature([a, b, c], cards), signature([c, a, b], cards));
  // Sí cambia si aparece un código, cambia la tarjeta grande o llegan sus datos.
  assert.notEqual(signature([a, b], cards), signature([a, b, c], cards));
  assert.notEqual(signature([a, b], cards), signature([{ ...a, big: false }, { ...b, big: true }], cards));
  assert.notEqual(signature([a, b, c], cards), signature([a, b, c], new Map([...cards, ['C', {}]])));
});
