import assert from 'node:assert/strict';
import { test } from 'node:test';
import { companyEventAppearance, companyEventLook, registrableTypes, replaceEvent, resolvedByText } from '../src/company/events.ts';
import { light } from '../src/ui/tokens.ts';

test('el formulario de empresa ya no ofrece el tipo «Resuelto»', () => {
  assert.deepEqual([...registrableTypes], ['note', 'issue', 'maintenance']);
});

test('una incidencia resuelta se ve en verde; un evento «Resuelto» antiguo se sigue mostrando', () => {
  assert.equal(companyEventAppearance({ type: 'issue', resolved_at: null }, light).color, light.danger);
  const done = companyEventAppearance({ type: 'issue', resolved_at: '2026-11-30T10:00:00.000Z' }, light);
  assert.equal(done.color, light.success);
  assert.equal(done.label, 'Incidencia resuelta');
  assert.equal(companyEventLook('resolved', light).label, 'Incidencia resuelta');
});

test('«Resuelta por … · hora» con quién y cuándo; nada si sigue abierta', () => {
  const at = new Date(2026, 10, 30, 9, 5);
  assert.equal(resolvedByText({ resolved_at: at.toISOString(), resolved_by_email: 'ana@acme.com' }, new Date(2026, 10, 30, 18)), 'Resuelta por ana@acme.com · hoy, 09:05');
  assert.equal(resolvedByText({ resolved_at: at.toISOString(), resolved_by_email: 'ana@acme.com', resolved_by_name: 'Ana Torres' }, new Date(2026, 10, 30, 18)), 'Resuelta por Ana Torres · hoy, 09:05');
  assert.equal(resolvedByText({ resolved_at: at.toISOString(), resolved_by_email: null }, new Date(2026, 11, 1, 8)), 'Resuelta por alguien de la empresa · ayer, 09:05');
  assert.equal(resolvedByText({ resolved_at: null, resolved_by_email: null }), null);
});

test('al resolver se reemplaza el evento y se conservan sus adjuntos', () => {
  const files = [{ id: 'f' }];
  const events = [{ id: 'a', resolved_at: null, files }, { id: 'b', resolved_at: null, files: [] }];
  const next = replaceEvent(events, { id: 'a', resolved_at: 'x', files: [] });
  assert.equal(next[0].resolved_at, 'x');
  assert.equal(next[0].files, files);
  assert.equal(next[1], events[1]);
});
