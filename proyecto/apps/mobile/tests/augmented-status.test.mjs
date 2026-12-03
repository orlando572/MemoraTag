import assert from 'node:assert/strict';
import { test } from 'node:test';
import { estadoBarra } from '../src/vista-aumentada/estado.ts';

const enVivo = (objetos, neutros = {}, problema = null) => estadoBarra({ enPausa: false, objetos, neutros, problema });

test('en vivo dice cuántos objetos hay y cómo elegir uno', () => {
  assert.equal(enVivo(0).titulo, 'Buscando códigos QR…');
  assert.deepEqual([enVivo(1).titulo, enVivo(1).pista], ['Objeto encontrado', 'Toca para abrirlo.']);
  assert.equal(enVivo(3).titulo, '3 objetos encontrados');
  assert.match(enVivo(3).pista, /ampliarla/);
});

test('en pausa lo indica, también cuando la imagen no tiene códigos', () => {
  assert.equal(estadoBarra({ enPausa: true, objetos: 0, neutros: {} }).pista, 'Sin códigos en la imagen.');
  assert.equal(estadoBarra({ enPausa: true, objetos: 2, neutros: {} }).titulo, 'En pausa · 2 objetos encontrados');
});

test('un error gana a todo y una etiqueta antigua gana al estado', () => {
  assert.equal(enVivo(2, { antigua: 1 }, 'No se pudo congelar la imagen.').tono, 'error');
  assert.deepEqual([enVivo(2, { antigua: 1 }).tono, enVivo(2, { antigua: 1 }).titulo], ['aviso', 'Etiqueta antigua']);
  assert.equal(enVivo(0, { antigua: 2 }).titulo, '2 etiquetas antiguas');
  assert.equal(enVivo(1, { sinConexion: 1 }).titulo, 'Sin conexión');
  assert.equal(enVivo(1, { error: 1 }).titulo, 'No se pudieron cargar los datos');
  assert.equal(enVivo(0, { error: 1, desconocido: 1 }).tono, 'aviso');
});

test('los códigos sin datos solo se explican si no hay ninguna tarjeta', () => {
  assert.equal(enVivo(0, { desconocido: 1 }).titulo, 'Código no encontrado');
  assert.equal(enVivo(0, { archivado: 1 }).titulo, 'Objeto archivado');
  assert.equal(enVivo(1, { desconocido: 1, archivado: 1 }).titulo, 'Objeto encontrado');
});
