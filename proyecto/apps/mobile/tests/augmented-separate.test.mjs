import assert from 'node:assert/strict';
import { test } from 'node:test';
import { separar, colocarTarjetas } from '../src/vista-aumentada/separacion.ts';

const vista = { width: 400, height: 800 };
const caja = (id, x, y, w = 100, h = 50, fija = false) => ({ id, x, y, width: w, height: h, fija });
const colocada = (c, d) => ({ x: c.x + d.get(c.id).dx, y: c.y + d.get(c.id).dy, w: c.width, h: c.height });
const solapan = (p, q) => p.x < q.x + q.w && q.x < p.x + p.w && p.y < q.y + q.h && q.y < p.y + p.h;

test('dos tarjetas encimadas se separan y dejan de pisarse', () => {
  const a = caja('a', 100, 100), b = caja('b', 150, 110);
  const d = separar([a, b], new Map(), vista);
  assert.ok(!solapan(colocada(a, d), colocada(b, d)));
});

test('la tarjeta enfocada no se mueve: se aparta la otra', () => {
  const f = caja('f', 100, 100, 200, 100, true), c = caja('c', 150, 150);
  const d = separar([f, c], new Map(), vista);
  assert.deepEqual(d.get('f'), { dx: 0, dy: 0 });
  assert.ok(!solapan(colocada(f, d), colocada(c, d)));
});

test('tres tarjetas en fila se acomodan sin pisarse', () => {
  const cajas = [caja('a', 100, 300), caja('b', 140, 305), caja('c', 180, 300)];
  const d = separar(cajas, new Map(), vista, { iteraciones: 20 });
  for (let i = 0; i < 3; i++) for (let j = i + 1; j < 3; j++) assert.ok(!solapan(colocada(cajas[i], d), colocada(cajas[j], d)), `${i}-${j}`);
});

test('sin conflicto vuelven poco a poco a su sitio y no salen de la pantalla', () => {
  const a = caja('a', 10, 100);
  const d = separar([a], new Map([['a', { dx: 40, dy: 0 }]]), vista, { decaimiento: 0.5 });
  assert.deepEqual(d.get('a'), { dx: 20, dy: 0 });
  const borde = caja('e', -30, 100);
  assert.equal(separar([borde], new Map(), vista).get('e').dx, 34);
});

test('entre imágenes parte de la posición anterior (no salta)', () => {
  const a = caja('a', 100, 100), b = caja('b', 150, 110);
  const primera = separar([a, b], new Map(), vista);
  const segunda = separar([a, b], primera, vista);
  assert.ok(Math.abs(segunda.get('a').dx - primera.get('a').dx) < 30);
});

test('una tarjeta pequeña con su hueco ocupado se va al otro lado de su QR', () => {
  const codigo = caja('q', 150, 300, 50, 50);
  const tarjeta = caja('a', 125, 356, 100, 40); // debajo del QR
  const enfocada = caja('f', 100, 360, 200, 100, true); // ocupa el hueco de abajo
  const lugares = colocarTarjetas([enfocada, tarjeta], new Map([['a', codigo]]), () => true, new Map(), vista);
  assert.equal(lugares.get('a').lugar, 1);
  assert.ok(tarjeta.y + lugares.get('a').dy + tarjeta.height <= codigo.y, 'queda encima del QR');
  assert.deepEqual(lugares.get('f'), { dx: 0, dy: 0 });
});

test('no se va a un lado que se sale de la pantalla', () => {
  const codigo = caja('q', 330, 300, 50, 50);
  const tarjeta = caja('a', 305, 356, 100, 40);
  const bloqueo = caja('f', 250, 356, 150, 100, true);
  const lugares = colocarTarjetas([bloqueo, tarjeta], new Map([['a', codigo]]), () => true, new Map(), vista);
  assert.notEqual(lugares.get('a').lugar, 3);
});

test('mantiene su sitio anterior si el cambio no compensa (no salta de un lado a otro)', () => {
  const codigo = caja('q', 150, 300, 50, 50);
  const tarjeta = caja('a', 125, 356, 100, 40);
  const lugares = colocarTarjetas([tarjeta], new Map([['a', codigo]]), () => true, new Map([['a', { dx: 0, dy: -96, lugar: 1 }]]), vista);
  assert.equal(lugares.get('a').lugar, 1);
});
