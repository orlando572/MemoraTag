import assert from 'node:assert/strict';
import { test } from 'node:test';
import { apilarTarjetas } from '../src/vista-aumentada/geometria.ts';
import { elegirEnfoque, caducarSeguidos, VIDA_SEGUIDO_MS, actualizarSeguidos } from '../src/vista-aumentada/seguimiento.ts';

const det = (id, x, y, lado = 50) => ({ id, centro: { x, y }, lado });
const vista = { width: 400, height: 800 };

test('la posición se suaviza entre imágenes', () => {
  let seguidos = actualizarSeguidos(new Map(), [det('a', 100, 100)], 0);
  assert.deepEqual(seguidos.get('a').centro, { x: 100, y: 100 });
  seguidos = actualizarSeguidos(seguidos, [det('a', 200, 100, 70)], 33, 0.5);
  assert.deepEqual(seguidos.get('a').centro, { x: 150, y: 100 });
  assert.equal(seguidos.get('a').lado, 60);
});

test('la tarjeta sigue medio segundo después de perder su código y luego desaparece', () => {
  let seguidos = actualizarSeguidos(new Map(), [det('a', 100, 100), det('b', 300, 300)], 0);
  seguidos = actualizarSeguidos(seguidos, [det('b', 300, 300)], 200);
  assert.ok(seguidos.has('a'), 'a sigue visible poco después');
  seguidos = actualizarSeguidos(seguidos, [], VIDA_SEGUIDO_MS + 1);
  assert.ok(!seguidos.has('a'));
  assert.ok(seguidos.has('b'), 'b se vio hace menos de medio segundo');
  const igual = caducarSeguidos(seguidos, 400);
  assert.equal(igual, seguidos, 'sin cambios devuelve el mismo mapa');
  assert.equal(caducarSeguidos(seguidos, 200 + VIDA_SEGUIDO_MS + 1).size, 0);
});

test('se enfoca el QR más grande y más cercano al centro, con margen para no saltar', () => {
  const centro = det('c', 200, 400, 60);
  const esquina = det('k', 40, 60, 60);
  assert.equal(elegirEnfoque([esquina, centro], vista, null), 'c');
  const mayor = det('b', 200, 300, 120);
  assert.equal(elegirEnfoque([centro, mayor], vista, null), 'b');
  // Uno apenas mejor no le quita el enfoque al actual.
  const poco = det('s', 210, 400, 66);
  assert.equal(elegirEnfoque([centro, poco], vista, 'c'), 'c');
  assert.equal(elegirEnfoque([centro, mayor], vista, 'c'), 'b');
  assert.equal(elegirEnfoque([], vista, 'c'), null);
});

test('la tarjeta enfocada usa su propio tamaño', () => {
  const [p] = apilarTarjetas([{ clave: 'a', centro: { x: 200, y: 400 }, lado: 40, medida: { width: 260, height: 150 } }], { width: 200, height: 100 }, vista);
  assert.equal(p.width, 260);
  assert.equal(p.y, 400 - 20 - 6 - 150);
});

test('con la mano quieta, el temblor de las esquinas casi desaparece', () => {
  const cuadrado = (x) => [{ x, y: 0 }, { x: x + 60, y: 0 }, { x: x + 60, y: 60 }, { x, y: 60 }];
  let seguidos = new Map();
  const xs = [];
  // 2 s a 30 imágenes por segundo, con ±2 px de ruido de detección.
  for (let f = 0; f < 60; f++) {
    seguidos = actualizarSeguidos(seguidos, [{ ...det('a', 0, 0), esquinas: cuadrado(100 + (f % 2 ? 2 : -2)) }], f * 33);
    if (f >= 30) xs.push(seguidos.get('a').esquinas[0].x);
  }
  const oscilacion = Math.max(...xs) - Math.min(...xs);
  assert.ok(oscilacion < 1, `oscila ${oscilacion.toFixed(2)} px en vez de 4`);
});

test('al mover el celular, la tarjeta sigue al QR sin quedarse atrás', () => {
  const cuadrado = (x) => [{ x, y: 0 }, { x: x + 60, y: 0 }, { x: x + 60, y: 60 }, { x, y: 60 }];
  let seguidos = new Map();
  for (let f = 0; f < 10; f++) seguidos = actualizarSeguidos(seguidos, [{ ...det('a', 0, 0), esquinas: cuadrado(100) }], f * 33);
  // Barrido rápido de 300 px en 300 ms y luego quieto 200 ms.
  for (let f = 1; f <= 9; f++) seguidos = actualizarSeguidos(seguidos, [{ ...det('a', 0, 0), esquinas: cuadrado(100 + f * 33.3) }], 330 + f * 33);
  for (let f = 1; f <= 6; f++) seguidos = actualizarSeguidos(seguidos, [{ ...det('a', 0, 0), esquinas: cuadrado(400) }], 630 + f * 33);
  assert.ok(Math.abs(seguidos.get('a').esquinas[0].x - 400) < 8, `queda en ${seguidos.get('a').esquinas[0].x.toFixed(1)}`);
});

test('la tarjeta tocada se queda grande mientras su QR siga a la vista', async () => {
  const { resolverEnfoque } = await import('../src/vista-aumentada/seguimiento.ts');
  const centro = det('c', 200, 400, 60);
  const lado = det('s', 60, 100, 40);
  // Aunque el automático elegiría el del centro, manda el que se tocó.
  assert.deepEqual(resolverEnfoque([centro, lado], vista, 'c', 's'), { enfoque: 's', fijado: 's' });
  // Si el QR elegido desaparece, vuelve el enfoque automático.
  assert.deepEqual(resolverEnfoque([centro], vista, 's', 's'), { enfoque: 'c', fijado: null });
  assert.deepEqual(resolverEnfoque([centro, lado], vista, null, null), { enfoque: 'c', fijado: null });
});
