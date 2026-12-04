import { readTag, type TagContent } from './tag.ts';

// Tags store one NDEF URI record with the object's link (mtg://<short code>), so Android can open the
// app even when it is closed. Tags written by earlier versions (URI memoratag://objeto/<id> or text
// memoratag-local:v1:<id>) are recognised as legacy so the app can ask to write them again.
export type NfcRecord = { tnf: number; type: number[] | string; payload: number[] };

const TNF_WELL_KNOWN = 1;
const RTD_TEXT = 0x54; // 'T'
const RTD_URI = 0x55; // 'U'

function isAscii(bytes: number[]) {
  return bytes.every((byte) => Number.isInteger(byte) && byte >= 0 && byte <= 127);
}

export function encodeNfcIdentifier(value: string): number[] {
  if (!value.startsWith('mtg://') || readTag(value).kind !== 'code') throw new Error('INVALID_IDENTIFIER');
  // URI identifier code 0x00: no abbreviation, the full URI follows.
  const payload = [0x00, ...Array.from(value, (character) => character.charCodeAt(0))];
  return [0xd1, 1, payload.length, RTD_URI, ...payload];
}

function recordType(record: NfcRecord) {
  if (typeof record.type === 'string') return record.type.length === 1 ? record.type.charCodeAt(0) : null;
  return Array.isArray(record.type) && record.type.length === 1 ? record.type[0] : null;
}

/** What the tag holds: a short code, a legacy MemoraTag tag, or something else ('foreign'). */
export function decodeNfcIdentifier(records: NfcRecord[]): TagContent {
  const foreign: TagContent = { kind: 'foreign' };
  if (records.length !== 1) return foreign;
  const record = records[0];
  const type = recordType(record);
  if (record.tnf !== TNF_WELL_KNOWN || !Array.isArray(record.payload)) return foreign;
  if (type === RTD_URI) {
    const [code, ...rest] = record.payload;
    if (code !== 0x00 || !isAscii(rest)) return foreign;
    return readTag(String.fromCharCode(...rest));
  }
  if (type === RTD_TEXT) {
    const [status, ...payload] = record.payload;
    if (status === undefined || (status & 0x80) !== 0 || (status & 0x40) !== 0) return foreign;
    const languageLength = status & 0x3f;
    if (payload.length < languageLength || !isAscii(payload)) return foreign;
    const value = String.fromCharCode(...payload.slice(languageLength));
    // Only version 1 used text records; they are always legacy now.
    return readTag(value).kind === 'legacy' ? { kind: 'legacy' } : foreign;
  }
  return foreign;
}
