import assert from 'node:assert/strict';
import { test } from 'node:test';
import { cardFor, cardLabel, companyLabel, isTransientCard, issuesText, maintenanceText, memoraTagCodes, neutralText } from '../src/augmented/cards.ts';
import { coverToView, layoutCards, portraitSize, quadOf } from '../src/augmented/geometry.ts';

const A = '3f2504e0-4f89-41d3-9a0c-0305e82c3301';
const B = '7c9e6679-7425-40de-944b-e07fc1f90ae7';
const KA = 'k3J9xQ2a';
const KB = 'Zz09AbCd';

test('la foto se trata siempre en vertical', () => {
  assert.deepEqual(portraitSize({ width: 4000, height: 3000 }), { width: 3000, height: 4000 });
  assert.deepEqual(portraitSize({ width: 3000, height: 4000 }), { width: 3000, height: 4000 });
});

test('las esquinas de la foto pasan a coordenadas de pantalla con recorte «cover»', () => {
  const image = { width: 3000, height: 4000 };
  // Pantalla más alargada que la foto: se escala por la altura y se recortan los lados.
  const view = { width: 400, height: 800 };
  assert.deepEqual(coverToView({ x: 1500, y: 2000 }, image, view), { x: 200, y: 400 });
  assert.deepEqual(coverToView({ x: 0, y: 0 }, image, view), { x: -100, y: 0 });
  // Pantalla más ancha: se escala por el ancho y se recorta arriba y abajo.
  assert.deepEqual(coverToView({ x: 3000, y: 0 }, image, { width: 600, height: 600 }), { x: 600, y: -100 });
});

test('centro y lado del QR a partir de sus esquinas', () => {
  const q = quadOf([{ x: 0, y: 0 }, { x: 10, y: 0 }, { x: 10, y: 10 }, { x: 0, y: 10 }]);
  assert.deepEqual(q, { center: { x: 5, y: 5 }, side: 10 });
});

test('cada tarjeta va encima de su QR, dentro de la pantalla, y debajo si no cabe arriba', () => {
  const view = { width: 400, height: 800 };
  const card = { width: 200, height: 80 };
  const [a] = layoutCards([{ key: 'a', center: { x: 200, y: 400 }, side: 60 }], card, view);
  assert.deepEqual({ x: a.x, y: a.y, below: a.below }, { x: 100, y: 400 - 30 - 6 - 80, below: false });
  const [edge] = layoutCards([{ key: 'e', center: { x: 10, y: 50 }, side: 40 }], card, view);
  assert.equal(edge.x, 8);
  assert.equal(edge.below, true);
  assert.equal(edge.y, 50 + 20 + 6);
});

test('las tarjetas encimadas se separan', () => {
  const placed = layoutCards([
    { key: 'a', center: { x: 200, y: 400 }, side: 40 },
    { key: 'b', center: { x: 230, y: 420 }, side: 40 },
  ], { width: 200, height: 80 }, { width: 400, height: 800 });
  const [a, b] = placed;
  assert.ok(b.y >= a.y + a.height, 'la segunda queda por debajo de la primera');
});

test('solo se dibujan códigos de MemoraTag, uno por etiqueta y como máximo 20', () => {
  const codes = [{ data: `mtg://${KA}` }, { data: 'https://example.com' }, { data: `mtg://${KA}/` }, { data: `mtg://${KB}` }, { data: `memoratag://objeto/${A}` }];
  assert.deepEqual(memoraTagCodes(codes).map((c) => c.id), [KA, KB, `legacy:memoratag://objeto/${A}`]);
  const many = Array.from({ length: 25 }, (_, i) => ({ data: `mtg://${String(i).padStart(8, '0')}` }));
  assert.equal(memoraTagCodes(many).length, 20);
});

test('contenido de cada tipo de tarjeta', () => {
  const none = { kind: 'none' };
  const personal = cardFor(KA, { state: 'active', id: A, name: 'Bici', openIssues: 2, lastMaintenance: '2026-11-29' }, none);
  assert.deepEqual(personal, { kind: 'personal', key: KA, id: A, name: 'Bici', openIssues: 2, lastMaintenance: '2026-11-29' });
  assert.deepEqual(cardFor(KA, { state: 'archived' }, none), { kind: 'neutral', key: KA, reason: 'archived' });
  assert.deepEqual(cardFor(KA, { state: 'missing' }, none), { kind: 'neutral', key: KA, reason: 'unknown' });
  assert.deepEqual(cardFor(KA, { state: 'missing' }, { kind: 'offline' }), { kind: 'neutral', key: KA, reason: 'offline' });
  // Un error del servidor no significa que el código no exista.
  assert.deepEqual(cardFor(KA, { state: 'missing' }, { kind: 'error' }), { kind: 'neutral', key: KA, reason: 'error' });
  assert.equal(isTransientCard(cardFor(KA, { state: 'missing' }, { kind: 'error' })), true);
  assert.equal(isTransientCard(cardFor(KA, { state: 'missing' }, { kind: 'offline' })), true);
  assert.equal(isTransientCard(cardFor(KA, { state: 'missing' }, none)), false);
  assert.equal(neutralText('error'), 'Error al cargar');
  const legacy = cardFor(`legacy:memoratag://objeto/${A}`, { state: 'missing' }, none);
  assert.deepEqual(legacy, { kind: 'neutral', key: `legacy:memoratag://objeto/${A}`, reason: 'legacy' });
  assert.equal(neutralText('legacy'), 'Etiqueta antigua');
  assert.match(cardLabel(legacy), /Vuelve a imprimir/);
  const company = { kind: 'ok', cards: [{ id: A, short_code: KA, name: 'Taladro', organization_id: 'o', organization_name: 'Acme', status: 'in_repair', open_incidents: 1, last_maintenance_at: null, photo_updated_at: null }] };
  assert.deepEqual(cardFor(KA, { state: 'missing' }, company), { kind: 'company', key: KA, id: A, name: 'Taladro', color: null, photoUpdatedAt: null, orgLabel: 'Acme', status: 'in_repair', openIssues: 1, lastMaintenance: null, organizationId: 'o', code: null, category: null, location: null, assignee: null, lastEvent: null });
  assert.deepEqual(cardFor(KB, { state: 'missing' }, company), { kind: 'neutral', key: KB, reason: 'unknown' });
  // El teléfono gana aunque la empresa también lo conozca.
  assert.equal(cardFor(KA, { state: 'active', id: B, name: 'Mío', openIssues: 0, lastMaintenance: null }, company).kind, 'personal');
  // Only the company name; nothing when it is unknown.
  assert.equal(companyLabel(' Acme '), 'Acme');
  assert.equal(companyLabel(null), null);
});

test('textos de las tarjetas', () => {
  const today = new Date(2026, 10, 30, 12);
  assert.equal(issuesText(0), 'Sin incidencias');
  assert.equal(issuesText(1), '1 incidencia');
  assert.equal(issuesText(3), '3 incidencias');
  assert.equal(maintenanceText(null), 'Sin mantenimientos');
  assert.equal(maintenanceText('2026-11-29', today), 'Mantenimiento: ayer');
  assert.equal(maintenanceText(new Date(2026, 10, 30, 9).toISOString(), today), 'Mantenimiento: hoy');
  assert.equal(neutralText('archived'), 'Archivado');
  assert.equal(neutralText('offline'), 'Sin conexión');
  assert.equal(neutralText('unknown'), null);
  assert.equal(cardLabel({ kind: 'company', id: A, name: 'Taladro', orgLabel: 'Acme', status: 'in_use', openIssues: 0, lastMaintenance: null, organizationId: 'o' }, today), 'Taladro. Acme. En uso. Sin incidencias. Sin mantenimientos');
});

test('la tarjeta prioritaria muestra todos los datos que tenga; la pequeña, solo lo esencial', async () => {
  const { cardContent, cardLayout } = await import('../src/augmented/cards.ts');
  const today = new Date(2026, 10, 30, 12);
  const company = {
    kind: 'company', id: A, name: 'Tractor', orgLabel: 'Acme', status: 'in_repair', openIssues: 2, lastMaintenance: null, organizationId: 'o', color: '#E1EDDF',
    code: 'TRC-002', location: 'Nave A', assignee: 'Carlos', category: null, lastEvent: { type: 'issue', title: 'Fuga de aceite', date: new Date(2026, 10, 29, 9).toISOString() },
  };
  const small = cardContent(company, false, today);
  assert.deepEqual([small.tag, small.name, small.icon, small.color], ['Acme', 'Tractor', 'cube-outline', '#E1EDDF']);
  // The small card shows the status only when it is not «En uso».
  assert.deepEqual(small.chips.map((c) => [c.tone, c.text]), [['warning', 'En reparación'], ['danger', '2 incidencias']]);
  assert.deepEqual(small.rows, []);
  assert.deepEqual(cardContent({ ...company, status: 'in_use' }, false, today).chips.map((c) => c.text), ['2 incidencias']);
  const big = cardContent(company, true, today);
  // The internal code goes next to the company name instead of taking a row.
  assert.equal(big.tag, 'Acme · TRC-002');
  assert.deepEqual(big.rows, [
    { icon: 'time-outline', text: 'Fuga de aceite · ayer' },
    { icon: 'build-outline', text: 'Sin mantenimientos' },
    { icon: 'location-outline', text: 'Nave A' },
    { icon: 'person-outline', text: 'Carlos' },
  ]);
  const personal = { kind: 'personal', id: A, name: 'Bici', openIssues: 0, lastMaintenance: '2026-11-28', description: '  La llave está en el cajón ', lastEvent: null, icon: null };
  const mine = cardContent(personal, true, today);
  assert.deepEqual([mine.tag, mine.icon, mine.note], [null, 'bicycle-outline', 'La llave está en el cajón']);
  assert.deepEqual(mine.chips, [{ tone: 'success', icon: 'checkmark-circle', text: 'Sin incidencias' }]);
  assert.deepEqual(mine.rows, [{ icon: 'build-outline', text: 'Mantenimiento hace 2 días', tone: 'warning' }]);
  // Small card without incidents: nothing to flag, so no chips.
  assert.deepEqual(cardContent(personal, false, today).chips, []);
});

test('el tamaño de la tarjeta crece con sus datos y la grande termina en «Abrir»', async () => {
  const { cardContent, cardLayout } = await import('../src/augmented/cards.ts');
  const base = { kind: 'personal', id: A, name: 'Bici', openIssues: 0, lastMaintenance: null, lastEvent: null };
  const small = cardLayout(cardContent(base, false), false);
  assert.deepEqual([small.width, small.footerY, small.dividerY, small.chipsY], [248, null, null, null]);
  // Without chips the small card is just its icon and name.
  assert.equal(small.height, 14 * 2 + 40);
  const big = cardLayout(cardContent(base, true), true);
  assert.equal(big.width, 304);
  assert.ok(big.footerY > big.rowsY);
  const longNote = cardLayout(cardContent({ ...base, description: 'Una descripción bastante larga que ocupa dos líneas' }, true), true);
  assert.equal(longNote.noteLines, 2);
  assert.ok(longNote.height > big.height);
});
