import assert from 'node:assert/strict';
import { test } from 'node:test';
import { tarjetaPara, etiquetaTarjeta, etiquetaEmpresa, esTarjetaProvisional, textoIncidencias, textoMantenimiento, codigosMemoraTag, textoNeutro } from '../src/vista-aumentada/tarjetas.ts';
import { fotoAPantalla, apilarTarjetas, medidaVertical, cuadroDe } from '../src/vista-aumentada/geometria.ts';

const A = '3f2504e0-4f89-41d3-9a0c-0305e82c3301';
const B = '7c9e6679-7425-40de-944b-e07fc1f90ae7';
const KA = 'k3J9xQ2a';
const KB = 'Zz09AbCd';

test('la foto se trata siempre en vertical', () => {
  assert.deepEqual(medidaVertical({ width: 4000, height: 3000 }), { width: 3000, height: 4000 });
  assert.deepEqual(medidaVertical({ width: 3000, height: 4000 }), { width: 3000, height: 4000 });
});

test('las esquinas de la foto pasan a coordenadas de pantalla con recorte «cover»', () => {
  const imagen = { width: 3000, height: 4000 };
  // Pantalla más alargada que la foto: se escala por la altura y se recortan los lados.
  const vista = { width: 400, height: 800 };
  assert.deepEqual(fotoAPantalla({ x: 1500, y: 2000 }, imagen, vista), { x: 200, y: 400 });
  assert.deepEqual(fotoAPantalla({ x: 0, y: 0 }, imagen, vista), { x: -100, y: 0 });
  // Pantalla más ancha: se escala por el ancho y se recorta arriba y abajo.
  assert.deepEqual(fotoAPantalla({ x: 3000, y: 0 }, imagen, { width: 600, height: 600 }), { x: 600, y: -100 });
});

test('centro y lado del QR a partir de sus esquinas', () => {
  const q = cuadroDe([{ x: 0, y: 0 }, { x: 10, y: 0 }, { x: 10, y: 10 }, { x: 0, y: 10 }]);
  assert.deepEqual(q, { centro: { x: 5, y: 5 }, lado: 10 });
});

test('cada tarjeta va encima de su QR, dentro de la pantalla, y debajo si no cabe arriba', () => {
  const vista = { width: 400, height: 800 };
  const tarjeta = { width: 200, height: 80 };
  const [a] = apilarTarjetas([{ clave: 'a', centro: { x: 200, y: 400 }, lado: 60 }], tarjeta, vista);
  assert.deepEqual({ x: a.x, y: a.y, debajo: a.debajo }, { x: 100, y: 400 - 30 - 6 - 80, debajo: false });
  const [borde] = apilarTarjetas([{ clave: 'e', centro: { x: 10, y: 50 }, lado: 40 }], tarjeta, vista);
  assert.equal(borde.x, 8);
  assert.equal(borde.debajo, true);
  assert.equal(borde.y, 50 + 20 + 6);
});

test('las tarjetas encimadas se separan', () => {
  const colocadas = apilarTarjetas([
    { clave: 'a', centro: { x: 200, y: 400 }, lado: 40 },
    { clave: 'b', centro: { x: 230, y: 420 }, lado: 40 },
  ], { width: 200, height: 80 }, { width: 400, height: 800 });
  const [a, b] = colocadas;
  assert.ok(b.y >= a.y + a.height, 'la segunda queda por debajo de la primera');
});

test('solo se dibujan códigos de MemoraTag, uno por etiqueta y como máximo 20', () => {
  const codigos = [{ data: `mtg://${KA}` }, { data: 'https://example.com' }, { data: `mtg://${KA}/` }, { data: `mtg://${KB}` }, { data: `memoratag://objeto/${A}` }];
  assert.deepEqual(codigosMemoraTag(codigos).map((c) => c.id), [KA, KB, `legacy:memoratag://objeto/${A}`]);
  const muchos = Array.from({ length: 25 }, (_, i) => ({ data: `mtg://${String(i).padStart(8, '0')}` }));
  assert.equal(codigosMemoraTag(muchos).length, 20);
});

test('contenido de cada tipo de tarjeta', () => {
  const ninguna = { kind: 'none' };
  const personal = tarjetaPara(KA, { estado: 'activo', id: A, nombre: 'Bici', incidenciasAbiertas: 2, ultimoMantenimiento: '2026-11-29' }, ninguna);
  assert.deepEqual(personal, { tipo: 'personal', clave: KA, id: A, nombre: 'Bici', incidenciasAbiertas: 2, ultimoMantenimiento: '2026-11-29' });
  assert.deepEqual(tarjetaPara(KA, { estado: 'archivado' }, ninguna), { tipo: 'neutro', clave: KA, motivo: 'archivado' });
  assert.deepEqual(tarjetaPara(KA, { estado: 'ausente' }, ninguna), { tipo: 'neutro', clave: KA, motivo: 'desconocido' });
  assert.deepEqual(tarjetaPara(KA, { estado: 'ausente' }, { kind: 'offline' }), { tipo: 'neutro', clave: KA, motivo: 'sinConexion' });
  // Un error del servidor no significa que el código no exista.
  assert.deepEqual(tarjetaPara(KA, { estado: 'ausente' }, { kind: 'error' }), { tipo: 'neutro', clave: KA, motivo: 'error' });
  assert.equal(esTarjetaProvisional(tarjetaPara(KA, { estado: 'ausente' }, { kind: 'error' })), true);
  assert.equal(esTarjetaProvisional(tarjetaPara(KA, { estado: 'ausente' }, { kind: 'offline' })), true);
  assert.equal(esTarjetaProvisional(tarjetaPara(KA, { estado: 'ausente' }, ninguna)), false);
  assert.equal(textoNeutro('error'), 'Error al cargar');
  const antigua = tarjetaPara(`legacy:memoratag://objeto/${A}`, { estado: 'ausente' }, ninguna);
  assert.deepEqual(antigua, { tipo: 'neutro', clave: `legacy:memoratag://objeto/${A}`, motivo: 'antigua' });
  assert.equal(textoNeutro('antigua'), 'Etiqueta antigua');
  assert.match(etiquetaTarjeta(antigua), /Vuelve a imprimir/);
  const empresa = { kind: 'ok', cards: [{ id: A, short_code: KA, name: 'Taladro', organization_id: 'o', organization_name: 'Acme', status: 'in_repair', open_incidents: 1, last_maintenance_at: null, photo_updated_at: null }] };
  assert.deepEqual(tarjetaPara(KA, { estado: 'ausente' }, empresa), { tipo: 'empresa', clave: KA, id: A, nombre: 'Taladro', color: null, fotoActualizada: null, nombreEmpresa: 'Acme', estado: 'in_repair', incidenciasAbiertas: 1, ultimoMantenimiento: null, organizacionId: 'o', codigo: null, categoria: null, ubicacion: null, responsable: null, ultimoEvento: null });
  assert.deepEqual(tarjetaPara(KB, { estado: 'ausente' }, empresa), { tipo: 'neutro', clave: KB, motivo: 'desconocido' });
  // El teléfono gana aunque la empresa también lo conozca.
  assert.equal(tarjetaPara(KA, { estado: 'activo', id: B, nombre: 'Mío', incidenciasAbiertas: 0, ultimoMantenimiento: null }, empresa).tipo, 'personal');
  // Solo el nombre de la empresa; nada si no se conoce.
  assert.equal(etiquetaEmpresa(' Acme '), 'Acme');
  assert.equal(etiquetaEmpresa(null), null);
});

test('el último evento de la empresa pasa a la tarjeta', () => {
  const empresa = { kind: 'ok', cards: [{ id: A, short_code: KA, name: 'Tractor', organization_id: 'o', organization_name: null, status: 'in_use', open_incidents: 0, last_maintenance_at: null, photo_updated_at: null, last_event: { type: 'note', title: 'Revisado', date: '2026-11-29T10:00:00Z' } }] };
  assert.deepEqual(tarjetaPara(KA, { estado: 'ausente' }, empresa).ultimoEvento, { tipo: 'note', titulo: 'Revisado', fecha: '2026-11-29T10:00:00Z' });
});

test('textos de las tarjetas', () => {
  const hoy = new Date(2026, 10, 30, 12);
  assert.equal(textoIncidencias(0), 'Sin incidencias');
  assert.equal(textoIncidencias(1), '1 incidencia');
  assert.equal(textoIncidencias(3), '3 incidencias');
  assert.equal(textoMantenimiento(null), 'Sin mantenimientos');
  assert.equal(textoMantenimiento('2026-11-29', hoy), 'Mantenimiento: ayer');
  assert.equal(textoMantenimiento(new Date(2026, 10, 30, 9).toISOString(), hoy), 'Mantenimiento: hoy');
  assert.equal(textoNeutro('archivado'), 'Archivado');
  assert.equal(textoNeutro('sinConexion'), 'Sin conexión');
  assert.equal(textoNeutro('desconocido'), null);
  assert.equal(etiquetaTarjeta({ tipo: 'empresa', id: A, nombre: 'Taladro', nombreEmpresa: 'Acme', estado: 'in_use', incidenciasAbiertas: 0, ultimoMantenimiento: null, organizacionId: 'o' }, hoy), 'Taladro. Acme. En uso. Sin incidencias. Sin mantenimientos');
});

test('la tarjeta prioritaria muestra todos los datos que tenga; la pequeña, solo lo esencial', async () => {
  const { contenidoTarjeta } = await import('../src/vista-aumentada/tarjetas.ts');
  const hoy = new Date(2026, 10, 30, 12);
  const empresa = {
    tipo: 'empresa', id: A, nombre: 'Tractor', nombreEmpresa: 'Acme', estado: 'in_repair', incidenciasAbiertas: 2, ultimoMantenimiento: null, organizacionId: 'o', color: '#E1EDDF',
    codigo: 'TRC-002', ubicacion: 'Nave A', responsable: 'Carlos', categoria: null, ultimoEvento: { tipo: 'issue', titulo: 'Fuga de aceite', fecha: new Date(2026, 10, 29, 9).toISOString() },
  };
  const pequena = contenidoTarjeta(empresa, false, hoy);
  assert.deepEqual([pequena.etiqueta, pequena.nombre, pequena.icono, pequena.color], ['Acme', 'Tractor', 'cube-outline', '#E1EDDF']);
  // La pequeña muestra el estado solo si no es «En uso».
  assert.deepEqual(pequena.insignias.map((i) => [i.tono, i.texto]), [['warning', 'En reparación'], ['danger', '2 incidencias']]);
  assert.deepEqual(pequena.filas, []);
  assert.deepEqual(contenidoTarjeta({ ...empresa, estado: 'in_use' }, false, hoy).insignias.map((i) => i.texto), ['2 incidencias']);
  const grande = contenidoTarjeta(empresa, true, hoy);
  // El código interno va junto al nombre de la empresa en vez de ocupar una fila.
  assert.equal(grande.etiqueta, 'Acme · TRC-002');
  assert.deepEqual(grande.filas, [
    { icono: 'time-outline', texto: 'Fuga de aceite · ayer' },
    { icono: 'build-outline', texto: 'Sin mantenimientos' },
    { icono: 'location-outline', texto: 'Nave A' },
    { icono: 'person-outline', texto: 'Carlos' },
  ]);
  const personal = { tipo: 'personal', id: A, nombre: 'Bici', incidenciasAbiertas: 0, ultimoMantenimiento: '2026-11-28', descripcion: '  La llave está en el cajón ', ultimoEvento: null, icono: null };
  const mia = contenidoTarjeta(personal, true, hoy);
  assert.deepEqual([mia.etiqueta, mia.icono, mia.nota], [null, 'bicycle-outline', 'La llave está en el cajón']);
  assert.deepEqual(mia.insignias, [{ tono: 'success', icono: 'checkmark-circle', texto: 'Sin incidencias' }]);
  assert.deepEqual(mia.filas, [{ icono: 'build-outline', texto: 'Mantenimiento hace 2 días', tono: 'warning' }]);
  // Pequeña y sin incidencias: nada que avisar, sin insignias.
  assert.deepEqual(contenidoTarjeta(personal, false, hoy).insignias, []);
});

test('el tamaño de la tarjeta crece con sus datos y la grande termina en «Abrir»', async () => {
  const { contenidoTarjeta, disposicionTarjeta } = await import('../src/vista-aumentada/tarjetas.ts');
  const base = { tipo: 'personal', id: A, nombre: 'Bici', incidenciasAbiertas: 0, ultimoMantenimiento: null, ultimoEvento: null };
  const pequena = disposicionTarjeta(contenidoTarjeta(base, false), false);
  assert.deepEqual([pequena.width, pequena.pieY, pequena.divisorY, pequena.insigniasY], [248, null, null, null]);
  // Sin insignias la pequeña es solo su icono y su nombre.
  assert.equal(pequena.height, 14 * 2 + 40);
  const grande = disposicionTarjeta(contenidoTarjeta(base, true), true);
  assert.equal(grande.width, 304);
  assert.ok(grande.pieY > grande.filasY);
  const notaLarga = disposicionTarjeta(contenidoTarjeta({ ...base, descripcion: 'Una descripción bastante larga que ocupa dos líneas' }, true), true);
  assert.equal(notaLarga.lineasNota, 2);
  assert.ok(notaLarga.height > grande.height);
});
