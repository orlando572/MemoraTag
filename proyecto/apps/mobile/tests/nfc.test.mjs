import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createRequire } from 'node:module';
import { randomBytes } from 'node:crypto';
import { encodeNfcIdentifier, decodeNfcIdentifier } from '../src/nfc-protocol.ts';
import { NfcSession } from '../src/nfc-session.ts';
import { LEGACY_NFC_MESSAGE, codeFromTag, newShortCode, readTag, tagLink } from '../src/tag.ts';

const id = 'k3J9xQ2a';
const value = tagLink(id);
const oldUuid = '123e4567-e89b-42d3-a456-426614174000';
const oldLink = `memoratag://objeto/${oldUuid}`;
const legacy = `memoratag-local:v1:${oldUuid}`;
const ndef = createRequire(import.meta.url)('react-native-nfc-manager/dist/ndef-lib');
const record = () => ({ tnf: 1, type: [0x55], payload: encodeNfcIdentifier(value).slice(4) });
const oldUriRecord = () => ({ tnf: 1, type: [0x55], payload: ndef.encodeMessage([ndef.uriRecord(oldLink)]).slice(4) });
const legacyRecord = () => ({ tnf: 1, type: [0x54], payload: ndef.encodeMessage([ndef.textRecord(legacy, 'en')]).slice(4) });
function adapter(overrides = {}) {
  const calls = [];
  return { calls, isSupported: async () => true, isEnabled: async () => true, start: async () => {}, request: async () => {}, tag: async () => ({ isWritable: true, maxSize: 504 }), status: async () => ({ writable: true, capacity: 504 }), write: async () => { calls.push('write'); }, read: async () => [record()], cancel: async () => { calls.push('cancel'); }, ...overrides };
}

test('QR y NFC usan mtg://<código> y rechazan los formatos antiguos', () => {
  assert.equal(value, 'mtg://k3J9xQ2a');
  assert.deepEqual(readTag(value), { kind: 'code', code: id });
  assert.deepEqual(readTag(` MTG://${id}/ `), { kind: 'code', code: id });
  // The code is case-sensitive: changing its case is another code.
  assert.equal(codeFromTag('mtg://K3J9XQ2A'), 'K3J9XQ2A');
  assert.deepEqual(readTag(oldLink), { kind: 'legacy' });
  assert.deepEqual(readTag(oldLink.toUpperCase()), { kind: 'legacy' });
  assert.deepEqual(readTag(legacy), { kind: 'legacy' });
  for (const other of ['mtg://k3J9xQ2', 'mtg://k3J9xQ2ab', 'mtg://k3J9-Q2a', 'https://ejemplo.com/k3J9xQ2a', '', 'k3J9xQ2a']) assert.deepEqual(readTag(other), { kind: 'foreign' }, other);
  assert.match(LEGACY_NFC_MESSAGE, /Etiqueta NFC antigua/);
});

test('los códigos nuevos tienen 8 caracteres base62 sin sesgo por módulo', () => {
  const bytes = (count) => new Uint8Array(randomBytes(count));
  const seen = new Set();
  for (let i = 0; i < 200; i++) {
    const code = newShortCode(bytes);
    assert.match(code, /^[0-9A-Za-z]{8}$/);
    seen.add(code);
  }
  assert.equal(seen.size, 200);
  // Bytes of 248 or more are skipped.
  assert.equal(newShortCode(() => Uint8Array.from([255, 248, 0, 1, 2, 3, 4, 5, 6, 61, 62])), '0123456z');
});

test('la etiqueta guarda un registro URI estándar sin datos privados', () => {
  const bytes = encodeNfcIdentifier(value);
  assert.deepEqual(bytes.slice(0, 4), [0xd1, 1, bytes.length - 4, 0x55]);
  assert.deepEqual(bytes, ndef.encodeMessage([ndef.uriRecord(value)]));
  assert.deepEqual(decodeNfcIdentifier([record()]), { kind: 'code', code: id });
  assert.deepEqual(decodeNfcIdentifier([{ ...record(), type: 'U' }]), { kind: 'code', code: id });
  assert.deepEqual(decodeNfcIdentifier([]), { kind: 'foreign' });
  assert.deepEqual(decodeNfcIdentifier([record(), record()]), { kind: 'foreign' });
  assert.deepEqual(decodeNfcIdentifier([{ ...record(), payload: [0x04, ...record().payload.slice(1)] }]), { kind: 'foreign' });
  assert.deepEqual(decodeNfcIdentifier([{ ...record(), tnf: 2 }]), { kind: 'foreign' });
  assert.deepEqual(decodeNfcIdentifier([{ tnf: 1, type: [0x55], payload: ndef.encodeMessage([ndef.uriRecord('https://ejemplo.com')]).slice(4) }]), { kind: 'foreign' });
  assert.throws(() => encodeNfcIdentifier('https://ejemplo.com'), /INVALID_IDENTIFIER/);
  assert.throws(() => encodeNfcIdentifier(oldLink), /INVALID_IDENTIFIER/);
  assert.throws(() => encodeNfcIdentifier(legacy), /INVALID_IDENTIFIER/);
});

test('reconoce las etiquetas antiguas (URI y texto) para pedir reescribirlas', async () => {
  assert.deepEqual(decodeNfcIdentifier([oldUriRecord()]), { kind: 'legacy' });
  assert.deepEqual(decodeNfcIdentifier([legacyRecord()]), { kind: 'legacy' });
  assert.deepEqual(decodeNfcIdentifier([{ ...legacyRecord(), payload: [0x82, 101, 110, 65] }]), { kind: 'foreign' });
  assert.deepEqual(decodeNfcIdentifier([{ tnf: 1, type: [0x54], payload: ndef.encodeMessage([ndef.textRecord(value, 'en')]).slice(4) }]), { kind: 'foreign' });
  for (const old of [oldUriRecord, legacyRecord]) await assert.rejects(new NfcSession(adapter({ read: async () => [old()] })).run('read'), /LEGACY_TAG/);
});

test('lee identificador y libera la sesión', async () => {
  const device = adapter();
  assert.equal(await new NfcSession(device).run('read'), id);
  assert.deepEqual(device.calls, ['cancel']);
});

test('escribe solo si la lectura posterior coincide', async () => {
  const device = adapter();
  const phases = [];
  assert.equal(await new NfcSession(device, (phase) => phases.push(phase)).run('write', value), id);
  assert.deepEqual(phases, ['checking', 'waiting', 'checkingTag', 'writing', 'verifying']);
  assert.deepEqual(device.calls, ['write', 'cancel']);
  const failed = adapter({ read: async () => [] });
  await assert.rejects(new NfcSession(adapter({ read: async () => [legacyRecord()] })).run('write', tagLink('Zz000000')), /WRITE_UNCONFIRMED/);
  await assert.rejects(new NfcSession(failed).run('write', value), /WRITE_UNCONFIRMED/);
  assert.deepEqual(failed.calls, ['write', 'cancel']);
});

test('rechaza etiquetas protegidas o pequeñas sin escribir', async () => {
  for (const status of [{ writable: false, capacity: 504 }, { writable: true, capacity: 2 }]) {
    const device = adapter({ status: async () => status });
    await assert.rejects(new NfcSession(device).run('write', value), /READ_ONLY|CAPACITY/);
    assert.deepEqual(device.calls, ['cancel']);
  }
});

test('detecta NFC apagado y etiquetas no reconocidas', async () => {
  await assert.rejects(new NfcSession(adapter({ isSupported: async () => false })).run('read'), /UNSUPPORTED/);
  await assert.rejects(new NfcSession(adapter({ isEnabled: async () => false })).run('read'), /DISABLED/);
  const device = adapter({ read: async () => [] });
  await assert.rejects(new NfcSession(device).run('read'), /INVALID_TAG/);
  assert.deepEqual(device.calls, ['cancel']);
});

test('no interrumpe la escritura y exige verificarla', async () => {
  let finish;
  let started;
  const writing = new Promise((resolve) => { started = resolve; });
  const device = adapter({ write: () => { device.calls.push('write'); started(); return new Promise((resolve) => { finish = resolve; }); } });
  const session = new NfcSession(device);
  const operation = session.run('write', value);
  await writing;
  assert.equal(await session.cancel(), false);
  finish();
  assert.equal(await operation, id);
  assert.deepEqual(device.calls, ['write', 'cancel']);
});

test('cancelar una solicitud pendiente no escribe y libera la sesión', async () => {
  let rejectRequest;
  let started;
  const requested = new Promise((resolve) => { started = resolve; });
  const device = adapter({ request: () => { started(); return new Promise((_, reject) => { rejectRequest = reject; }); }, cancel: async () => { device.calls.push('cancel'); rejectRequest?.(new Error('native cancelled')); } });
  const session = new NfcSession(device);
  const operation = session.run('write', value);
  await requested;
  await session.cancel();
  await assert.rejects(operation, /CANCELLED/);
  assert.ok(!device.calls.includes('write'));
  assert.ok(device.calls.includes('cancel'));
});

test('deja de esperar la etiqueta tras el tiempo máximo y libera la sesión', async () => {
  let rejectRequest;
  const device = adapter({ request: () => new Promise((_, reject) => { rejectRequest = reject; }), cancel: async () => { device.calls.push('cancel'); rejectRequest?.(new Error('native cancelled')); } });
  await assert.rejects(new NfcSession(device, undefined, 50).run('write', value), /TIMEOUT/);
  assert.ok(!device.calls.includes('write'));
  assert.ok(device.calls.includes('cancel'));
});
