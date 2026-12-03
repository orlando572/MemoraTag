import assert from 'node:assert/strict';
import { test } from 'node:test';
import { apply, cardMatrix, COMPACT_SCALE, FOCUSED_SCALE, flatCardMatrix, GAP_UNITS, hitsCard, invert, multiply, projectedCorners, squareToQuad } from '../src/augmented/homography.ts';

const near = (a, b, eps = 1e-6) => assert.ok(Math.abs(a - b) <= eps, `${a} ≈ ${b}`);
const nearPt = (p, q, eps = 1e-6) => { near(p.x, q.x, eps); near(p.y, q.y, eps); };

test('el cuadrado unidad va exactamente a las 4 esquinas del QR, también en perspectiva', () => {
  const quad = [{ x: 100, y: 100 }, { x: 220, y: 120 }, { x: 210, y: 260 }, { x: 90, y: 230 }];
  const m = squareToQuad(quad);
  [[0, 0], [1, 0], [1, 1], [0, 1]].forEach(([x, y], i) => nearPt(apply(m, { x, y }), quad[i]));
});

test('la inversa deshace la transformación', () => {
  const m = squareToQuad([{ x: 10, y: 10 }, { x: 90, y: 20 }, { x: 80, y: 100 }, { x: 0, y: 90 }]);
  const id = multiply(m, invert(m));
  [1, 0, 0, 0, 1, 0, 0, 0, 1].forEach((v, i) => near(id[i] / id[8], v, 1e-9));
});

test('de frente, la tarjeta queda centrada encima del QR, con su separación', () => {
  const corners = [{ x: 150, y: 300 }, { x: 250, y: 300 }, { x: 250, y: 400 }, { x: 150, y: 400 }];
  const size = { width: 200, height: 100 };
  const m = cardMatrix(corners, 100, size, { minUnits: 2, maxUnits: 6, minPixels: 0, maxPixels: Infinity });
  const [tl, tr, br, bl] = projectedCorners(m, size);
  nearPt(tl, { x: 100, y: 300 - GAP_UNITS * 100 - 100 });
  nearPt(tr, { x: 300, y: 300 - GAP_UNITS * 100 - 100 });
  nearPt(br, { x: 300, y: 300 - GAP_UNITS * 100 });
  nearPt(bl, { x: 100, y: 300 - GAP_UNITS * 100 });
});

test('en perspectiva, el borde de la tarjeta sigue la inclinación del QR', () => {
  // QR visto de lado: el borde derecho está más lejos (más corto).
  const corners = [{ x: 100, y: 300 }, { x: 180, y: 315 }, { x: 180, y: 375 }, { x: 100, y: 390 }];
  const size = { width: 200, height: 100 };
  const m = cardMatrix(corners, 90, size, FOCUSED_SCALE);
  const [tl, tr, br, bl] = projectedCorners(m, size);
  const left = bl.y - tl.y;
  const right = br.y - tr.y;
  assert.ok(right < left, 'el lado lejano de la tarjeta también es más corto');
  // Su borde inferior está en la recta que continúa el borde superior del QR (mismo plano).
  const slope = (315 - 300) / 80;
  assert.ok(Math.abs((br.y - bl.y) / (br.x - bl.x) - slope) < 0.1);
});

test('la tarjeta se puede leer: un QR pequeño no la deja diminuta', () => {
  const small = [{ x: 0, y: 0 }, { x: 20, y: 0 }, { x: 20, y: 20 }, { x: 0, y: 20 }];
  const size = { width: 180, height: 60 };
  const [tl, tr] = projectedCorners(cardMatrix(small, 20, size, COMPACT_SCALE), size);
  near(tr.x - tl.x, 120, 1e-6); // 20 px × 6 unidades como máximo
  // A un metro, un QR de 5 cm mide unos 40 px: la tarjeta pequeña llega a sus 165 px y la enfocada a 210.
  const metre = [{ x: 0, y: 0 }, { x: 40, y: 0 }, { x: 40, y: 40 }, { x: 0, y: 40 }];
  const [m0, m1] = projectedCorners(cardMatrix(metre, 40, size, COMPACT_SCALE), size);
  near(m1.x - m0.x, 165, 1e-6);
  const [f0, f1] = projectedCorners(cardMatrix(metre, 40, size, FOCUSED_SCALE), size);
  near(f1.x - f0.x, 210, 1e-6);
  const big = [{ x: 0, y: 0 }, { x: 100, y: 0 }, { x: 100, y: 100 }, { x: 0, y: 100 }];
  const [a, b] = projectedCorners(cardMatrix(big, 100, size, COMPACT_SCALE), size);
  near(b.x - a.x, 170, 1e-6); // 100 px × 1,7 (sus unidades mínimas), dentro del máximo
  // De cerca no se dispara: con un QR de 150 px se queda en su máximo de 200 px (la enfocada, 235).
  const close = [{ x: 0, y: 0 }, { x: 150, y: 0 }, { x: 150, y: 150 }, { x: 0, y: 150 }];
  const [c0, c1] = projectedCorners(cardMatrix(close, 150, size, COMPACT_SCALE), size);
  near(c1.x - c0.x, 200, 1e-6);
  const [d0, d1] = projectedCorners(cardMatrix(close, 150, size, FOCUSED_SCALE), size);
  near(d1.x - d0.x, 235, 1e-6);
});

test('si la tarjeta cruzara el horizonte del plano no se dibuja en perspectiva', () => {
  // Trapecio muy cerrado hacia abajo: el plano se acerca deprisa hacia arriba y la tarjeta (encima) cruzaría su horizonte.
  const corners = [{ x: 140, y: 300 }, { x: 260, y: 300 }, { x: 205, y: 400 }, { x: 195, y: 400 }];
  assert.equal(cardMatrix(corners, 100, { width: 200, height: 100 }, FOCUSED_SCALE), null);
});

test('respaldo plano y toque sobre la tarjeta', () => {
  const size = { width: 200, height: 100 };
  const m = flatCardMatrix({ x: 200, y: 400 }, 100, size, { minUnits: 2, maxUnits: 6, minPixels: 0, maxPixels: Infinity });
  const [tl, , br] = projectedCorners(m, size);
  nearPt(tl, { x: 100, y: 400 - 50 - 15 - 100 });
  nearPt(br, { x: 300, y: 400 - 50 - 15 });
  assert.ok(hitsCard(m, size, { x: 200, y: 300 }));
  assert.ok(!hitsCard(m, size, { x: 200, y: 400 }));
});

test('las tarjetas pequeñas van debajo de su QR para que la enfocada no las tape', () => {
  const corners = [{ x: 150, y: 300 }, { x: 250, y: 300 }, { x: 250, y: 400 }, { x: 150, y: 400 }];
  const size = { width: 200, height: 100 };
  const [tl, , br] = projectedCorners(cardMatrix(corners, 100, size, { minUnits: 2, maxUnits: 6, minPixels: 0, maxPixels: Infinity, below: true }), size);
  nearPt(tl, { x: 100, y: 400 + GAP_UNITS * 100 });
  nearPt(br, { x: 300, y: 400 + GAP_UNITS * 100 + 100 });
  assert.equal(COMPACT_SCALE.below, true);
  assert.ok(!FOCUSED_SCALE.below);
});

test('en 3D la tarjeta se levanta de la etiqueta: su borde lejano se ve más grande y deja sombra', async () => {
  const { cardIn3d, lensFor } = await import('../src/augmented/homography.ts');
  const view = { width: 400, height: 800 };
  // QR de frente, centrado: sin 3D la tarjeta sería un rectángulo perfecto.
  const corners = [{ x: 170, y: 370 }, { x: 230, y: 370 }, { x: 230, y: 430 }, { x: 170, y: 430 }];
  const size = { width: 240, height: 124 };
  const r = cardIn3d(corners, 60, size, FOCUSED_SCALE, lensFor(view));
  assert.ok(r);
  const [tl, tr, br, bl] = r.card;
  assert.ok(tr.x - tl.x > br.x - bl.x, 'el borde superior se acerca a la cámara');
  assert.ok(bl.y < 370, 'la tarjeta queda encima del QR');
  assert.equal(r.shadow.length, 4);
  // De frente, la sombra cae un poco a la derecha de la tarjeta.
  assert.ok(r.shadow[1].x > tr.x - (tr.x - tl.x) * 0.2);
  const below = cardIn3d(corners, 60, size, COMPACT_SCALE, lensFor(view));
  assert.ok(below.card[0].y > 430, 'las pequeñas van debajo');
  assert.ok(below.card[2].x - below.card[3].x > below.card[1].x - below.card[0].x, 'su borde inferior se acerca');
});
