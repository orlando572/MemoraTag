import assert from 'node:assert/strict';
import { test } from 'node:test';
import { layoutCards } from '../src/augmented/geometry.ts';
import { chooseFocus, expireTracks, TRACK_TTL_MS, updateTracks } from '../src/augmented/tracking.ts';

const det = (id, x, y, side = 50) => ({ id, center: { x, y }, side });
const view = { width: 400, height: 800 };

test('la posición se suaviza entre imágenes', () => {
  let tracks = updateTracks(new Map(), [det('a', 100, 100)], 0);
  assert.deepEqual(tracks.get('a').center, { x: 100, y: 100 });
  tracks = updateTracks(tracks, [det('a', 200, 100, 70)], 33, 0.5);
  assert.deepEqual(tracks.get('a').center, { x: 150, y: 100 });
  assert.equal(tracks.get('a').side, 60);
});

test('la tarjeta sigue medio segundo después de perder su código y luego desaparece', () => {
  let tracks = updateTracks(new Map(), [det('a', 100, 100), det('b', 300, 300)], 0);
  tracks = updateTracks(tracks, [det('b', 300, 300)], 200);
  assert.ok(tracks.has('a'), 'a sigue visible poco después');
  tracks = updateTracks(tracks, [], TRACK_TTL_MS + 1);
  assert.ok(!tracks.has('a'));
  assert.ok(tracks.has('b'), 'b se vio hace menos de medio segundo');
  const same = expireTracks(tracks, 400);
  assert.equal(same, tracks, 'sin cambios devuelve el mismo mapa');
  assert.equal(expireTracks(tracks, 200 + TRACK_TTL_MS + 1).size, 0);
});

test('se enfoca el QR más grande y más cercano al centro, con margen para no saltar', () => {
  const center = det('c', 200, 400, 60);
  const corner = det('k', 40, 60, 60);
  assert.equal(chooseFocus([corner, center], view, null), 'c');
  const bigger = det('b', 200, 300, 120);
  assert.equal(chooseFocus([center, bigger], view, null), 'b');
  // Uno apenas mejor no le quita el enfoque al actual.
  const slightly = det('s', 210, 400, 66);
  assert.equal(chooseFocus([center, slightly], view, 'c'), 'c');
  assert.equal(chooseFocus([center, bigger], view, 'c'), 'b');
  assert.equal(chooseFocus([], view, 'c'), null);
});

test('la tarjeta enfocada usa su propio tamaño', () => {
  const [p] = layoutCards([{ key: 'a', center: { x: 200, y: 400 }, side: 40, size: { width: 260, height: 150 } }], { width: 200, height: 100 }, view);
  assert.equal(p.width, 260);
  assert.equal(p.y, 400 - 20 - 6 - 150);
});

test('con la mano quieta, el temblor de las esquinas casi desaparece', () => {
  const sq = (x) => [{ x, y: 0 }, { x: x + 60, y: 0 }, { x: x + 60, y: 60 }, { x, y: 60 }];
  let tracks = new Map();
  const xs = [];
  // 2 s a 30 imágenes por segundo, con ±2 px de ruido de detección.
  for (let f = 0; f < 60; f++) {
    tracks = updateTracks(tracks, [{ ...det('a', 0, 0), corners: sq(100 + (f % 2 ? 2 : -2)) }], f * 33);
    if (f >= 30) xs.push(tracks.get('a').corners[0].x);
  }
  const spread = Math.max(...xs) - Math.min(...xs);
  assert.ok(spread < 1, `oscila ${spread.toFixed(2)} px en vez de 4`);
});

test('al mover el celular, la tarjeta sigue al QR sin quedarse atrás', () => {
  const sq = (x) => [{ x, y: 0 }, { x: x + 60, y: 0 }, { x: x + 60, y: 60 }, { x, y: 60 }];
  let tracks = new Map();
  for (let f = 0; f < 10; f++) tracks = updateTracks(tracks, [{ ...det('a', 0, 0), corners: sq(100) }], f * 33);
  // Barrido rápido de 300 px en 300 ms y luego quieto 200 ms.
  for (let f = 1; f <= 9; f++) tracks = updateTracks(tracks, [{ ...det('a', 0, 0), corners: sq(100 + f * 33.3) }], 330 + f * 33);
  for (let f = 1; f <= 6; f++) tracks = updateTracks(tracks, [{ ...det('a', 0, 0), corners: sq(400) }], 630 + f * 33);
  assert.ok(Math.abs(tracks.get('a').corners[0].x - 400) < 8, `queda en ${tracks.get('a').corners[0].x.toFixed(1)}`);
});

test('la tarjeta tocada se queda grande mientras su QR siga a la vista', async () => {
  const { resolveFocus } = await import('../src/augmented/tracking.ts');
  const center = det('c', 200, 400, 60);
  const side = det('s', 60, 100, 40);
  // Aunque el automático elegiría el del centro, manda el que se tocó.
  assert.deepEqual(resolveFocus([center, side], view, 'c', 's'), { focus: 's', pinned: 's' });
  // Si el QR elegido desaparece, vuelve el enfoque automático.
  assert.deepEqual(resolveFocus([center], view, 's', 's'), { focus: 'c', pinned: null });
  assert.deepEqual(resolveFocus([center, side], view, null, null), { focus: 'c', pinned: null });
});
