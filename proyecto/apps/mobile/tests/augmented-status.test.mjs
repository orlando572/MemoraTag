import assert from 'node:assert/strict';
import { test } from 'node:test';
import { barStatus } from '../src/augmented/status.ts';

const live = (objects, neutral = {}, problem = null) => barStatus({ paused: false, objects, neutral, problem });

test('en vivo dice cuántos objetos hay y cómo elegir uno', () => {
  assert.equal(live(0).title, 'Buscando códigos QR…');
  assert.deepEqual([live(1).title, live(1).hint], ['Objeto encontrado', 'Toca para abrirlo.']);
  assert.equal(live(3).title, '3 objetos encontrados');
  assert.match(live(3).hint, /ampliarla/);
});

test('en pausa lo indica, también cuando la imagen no tiene códigos', () => {
  assert.equal(barStatus({ paused: true, objects: 0, neutral: {} }).hint, 'Sin códigos en la imagen.');
  assert.equal(barStatus({ paused: true, objects: 2, neutral: {} }).title, 'En pausa · 2 objetos encontrados');
});

test('un error gana a todo y una etiqueta antigua gana al estado', () => {
  assert.equal(live(2, { legacy: 1 }, 'No se pudo congelar la imagen.').tone, 'error');
  assert.deepEqual([live(2, { legacy: 1 }).tone, live(2, { legacy: 1 }).title], ['warning', 'Etiqueta antigua']);
  assert.equal(live(0, { legacy: 2 }).title, '2 etiquetas antiguas');
  assert.equal(live(1, { offline: 1 }).title, 'Sin conexión');
  assert.equal(live(1, { error: 1 }).title, 'No se pudieron cargar los datos');
  assert.equal(live(0, { error: 1, unknown: 1 }).tone, 'warning');
});

test('los códigos sin datos solo se explican si no hay ninguna tarjeta', () => {
  assert.equal(live(0, { unknown: 1 }).title, 'Código no encontrado');
  assert.equal(live(0, { archived: 1 }).title, 'Objeto archivado');
  assert.equal(live(1, { unknown: 1, archived: 1 }).title, 'Objeto encontrado');
});
