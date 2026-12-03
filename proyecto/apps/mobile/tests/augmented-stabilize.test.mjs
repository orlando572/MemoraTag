import assert from 'node:assert/strict';
import { test } from 'node:test';
import { CASILLA } from '../src/vista-aumentada/escena.ts';
import { estabilizar } from '../src/vista-aumentada/estabilizador.ts';

/** Datos de un QR con la esquina superior izquierda de su tarjeta en (x, y) y una tarjeta de 200×100. */
function datos(x, y) {
  const v = new Array(CASILLA.largo).fill(0);
  [[x + 50, y + 120], [x + 110, y + 120], [x + 110, y + 180], [x + 50, y + 180]].forEach(([a, b], i) => { v[i * 2] = a; v[i * 2 + 1] = b; });
  [[x, y], [x + 200, y], [x + 200, y + 100], [x, y + 100]].forEach(([a, b], i) => { v[8 + i * 2] = a; v[9 + i * 2] = b; });
  v[CASILLA.conTarjeta] = 1;
  return v;
}

test('con la mano quieta la tarjeta queda inmóvil aunque la detección tiemble', () => {
  let estados = new Map();
  const vistos = [];
  for (let f = 0; f < 90; f++) {
    // ±3 px de temblor en el borde lejano de la tarjeta.
    const r = estabilizar(estados, { a: datos(100 + (f % 2 ? 3 : -3), 300 + (f % 3) - 1) }, f * 33);
    estados = r.estados;
    if (f >= 45) vistos.push(r.escena.a[8]);
  }
  assert.equal(Math.max(...vistos) - Math.min(...vistos), 0, 'no se mueve ni un píxel');
});

test('al mover el celular la tarjeta sigue al objeto', () => {
  let estados = new Map();
  let ultimo;
  for (let f = 0; f < 10; f++) { ultimo = estabilizar(estados, { a: datos(100, 300) }, f * 33); estados = ultimo.estados; }
  for (let f = 1; f <= 10; f++) { ultimo = estabilizar(estados, { a: datos(100 + f * 20, 300) }, 330 + f * 33); estados = ultimo.estados; }
  for (let f = 1; f <= 10; f++) { ultimo = estabilizar(estados, { a: datos(300, 300) }, 660 + f * 33); estados = ultimo.estados; }
  assert.ok(Math.abs(ultimo.escena.a[8] - 300) < 3, `queda en ${ultimo.escena.a[8].toFixed(1)}`);
});

test('una tarjeta nueva aparece en su sitio y los indicadores pasan tal cual', () => {
  const r = estabilizar(new Map(), { a: datos(10, 20) }, 0);
  assert.equal(r.escena.a[8], 10);
  assert.equal(r.escena.a[CASILLA.conTarjeta], 1);
  const sinTarjeta = { a: datos(10, 20) };
  sinTarjeta.a[CASILLA.conTarjeta] = 0;
  sinTarjeta.a[8] = 500;
  assert.equal(estabilizar(r.estados, sinTarjeta, 33).escena.a[8], 500, 'al cambiar de estado no se arrastra el filtro anterior');
});
