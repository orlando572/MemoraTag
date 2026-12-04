import assert from 'node:assert/strict';
import { test } from 'node:test';
import { VENTANA_LOTE_MS, crearPeticionesTarjetas, REINTENTOS_MS } from '../src/vista-aumentada/peticiones.ts';

/** Reloj manual: los temporizadores solo corren cuando la prueba avanza el tiempo. */
function relojFalso() {
  let now = 0;
  let pendientes = [];
  return {
    ahora: () => now,
    programar: (fn, ms) => { const t = { at: now + ms, fn }; pendientes.push(t); return t; },
    cancelar: (t) => { pendientes = pendientes.filter((x) => x !== t); },
    async avanzar(ms) {
      now += ms;
      const vencidos = pendientes.filter((t) => t.at <= now);
      pendientes = pendientes.filter((t) => t.at > now);
      for (const t of vencidos) t.fn();
      // Deja que corran la carga y la entrega pendientes.
      for (let i = 0; i < 5; i++) await Promise.resolve();
    },
  };
}

/** Carga que registra cada llamada; `respuesta` decide el valor de cada id. */
function cargaFalsa(respuesta = (id) => `ok:${id}`) {
  const llamadas = [];
  const cargar = async (ids) => { llamadas.push(ids); return new Map(ids.map((id) => [id, respuesta(id)])); };
  return { llamadas, cargar };
}

const provisional = (value) => value.startsWith('off');

test('un código ya respondido no se vuelve a pedir aunque la cámara lo lea en cada imagen', async () => {
  const reloj = relojFalso();
  const { llamadas, cargar } = cargaFalsa();
  const entregadas = [];
  const r = crearPeticionesTarjetas(cargar, (m) => entregadas.push(m), provisional, reloj);
  for (let i = 0; i < 30; i++) { r.querer(['A']); await reloj.avanzar(33); }
  assert.equal(llamadas.length, 1);
  assert.deepEqual(llamadas[0], ['A']);
  assert.equal(entregadas.length, 1);
});

test('los códigos que aparecen en imágenes seguidas van en una sola petición', async () => {
  const reloj = relojFalso();
  const { llamadas, cargar } = cargaFalsa();
  const r = crearPeticionesTarjetas(cargar, () => {}, provisional, reloj);
  r.querer(['A']);
  await reloj.avanzar(30);
  r.querer(['A', 'B']);
  await reloj.avanzar(30);
  r.querer(['A', 'B', 'C']);
  await reloj.avanzar(VENTANA_LOTE_MS);
  assert.deepEqual(llamadas, [['A', 'B', 'C']]);
});

test('mientras una petición está en curso, el mismo código no se pide otra vez', async () => {
  const reloj = relojFalso();
  const llamadas = [];
  let liberar;
  const cargar = (ids) => { llamadas.push(ids); return new Promise((resolve) => { liberar = () => resolve(new Map(ids.map((id) => [id, 'ok']))); }); };
  const r = crearPeticionesTarjetas(cargar, () => {}, provisional, reloj);
  r.querer(['A']);
  await reloj.avanzar(VENTANA_LOTE_MS);
  for (let i = 0; i < 10; i++) { r.querer(['A']); await reloj.avanzar(33); }
  liberar();
  await reloj.avanzar(0);
  r.querer(['A']);
  await reloj.avanzar(VENTANA_LOTE_MS);
  assert.equal(llamadas.length, 1);
});

test('sin conexión se muestra el aviso y se reintenta con espera creciente mientras el código siga a la vista', async () => {
  const reloj = relojFalso();
  let conRed = false;
  const { llamadas, cargar } = cargaFalsa((id) => (conRed ? `ok:${id}` : `offline:${id}`));
  const entregadas = [];
  const r = crearPeticionesTarjetas(cargar, (m) => entregadas.push([...m.values()][0]), provisional, reloj);
  r.querer(['A']);
  await reloj.avanzar(VENTANA_LOTE_MS);
  assert.equal(llamadas.length, 1);
  assert.deepEqual(entregadas, ['offline:A']);
  // Antes de la espera no se vuelve a pedir.
  r.querer(['A']);
  await reloj.avanzar(REINTENTOS_MS[0] - 1);
  r.querer(['A']);
  await reloj.avanzar(VENTANA_LOTE_MS);
  assert.equal(llamadas.length, 1);
  // Pasada la espera, sí.
  await reloj.avanzar(REINTENTOS_MS[0]);
  r.querer(['A']);
  await reloj.avanzar(VENTANA_LOTE_MS);
  assert.equal(llamadas.length, 2);
  // Vuelve la conexión: la respuesta es definitiva y ya no se pide más.
  conRed = true;
  await reloj.avanzar(REINTENTOS_MS[1]);
  r.querer(['A']);
  await reloj.avanzar(VENTANA_LOTE_MS);
  assert.equal(llamadas.length, 3);
  assert.equal(entregadas.at(-1), 'ok:A');
  await reloj.avanzar(60_000);
  r.querer(['A']);
  await reloj.avanzar(VENTANA_LOTE_MS);
  assert.equal(llamadas.length, 3);
});

test('un fallo del cargador no deja el código bloqueado: se reintenta más tarde', async () => {
  const reloj = relojFalso();
  let fallar = true;
  const llamadas = [];
  const cargar = async (ids) => { llamadas.push(ids); if (fallar) throw new Error('db'); return new Map(ids.map((id) => [id, 'ok'])); };
  const entregadas = [];
  const r = crearPeticionesTarjetas(cargar, (m) => entregadas.push(m), provisional, reloj);
  r.querer(['A']);
  await reloj.avanzar(VENTANA_LOTE_MS);
  assert.equal(entregadas.length, 0);
  fallar = false;
  await reloj.avanzar(REINTENTOS_MS[0]);
  r.querer(['A']);
  await reloj.avanzar(VENTANA_LOTE_MS);
  assert.equal(llamadas.length, 2);
  assert.equal(entregadas.length, 1);
});

test('al cerrar la vista no se pide nada más ni se entregan respuestas tardías', async () => {
  const reloj = relojFalso();
  const { llamadas, cargar } = cargaFalsa();
  const entregadas = [];
  const r = crearPeticionesTarjetas(cargar, (m) => entregadas.push(m), provisional, reloj);
  r.querer(['A']);
  r.detener();
  await reloj.avanzar(VENTANA_LOTE_MS);
  r.querer(['B']);
  await reloj.avanzar(VENTANA_LOTE_MS);
  assert.equal(llamadas.length, 0);
  assert.equal(entregadas.length, 0);
});
