// Resolves the short codes in sight into cards: the phone first, then the company for the rest.
import { companyCards } from '../company/api';
import { findObjectsByCodes, type MemoryObject } from '../storage';
import { cardFor, isLegacyKey, type CardModel, type LocalLookup } from './cards';

function localOf(object: (MemoryObject & { archived_at: string | null }) | undefined): LocalLookup {
  if (!object) return { state: 'missing' };
  if (object.archived_at) return { state: 'archived' };
  const lastEvent = object.latest_event_title && object.latest_event_type && object.latest_event_date
    ? { type: object.latest_event_type, title: object.latest_event_title, date: object.latest_event_date } : null;
  return { state: 'active', id: object.id, name: object.name, color: object.color, icon: object.icon ?? null, cover: object.cover_image ?? null, openIssues: object.open_issues ?? 0, lastMaintenance: object.last_maintenance ?? null, description: object.description || null, lastEvent };
}

/** `keys` are short codes (or legacy keys, which need no lookup). The phone is asked once for all of them. */
export async function loadCards(keys: string[]): Promise<Map<string, CardModel>> {
  const codes = keys.filter((key) => !isLegacyKey(key));
  const rows = await findObjectsByCodes(codes).catch(() => []);
  const byCode = new Map(rows.map((row) => [row.short_code, row]));
  const local = new Map(codes.map((code) => [code, localOf(byCode.get(code))]));
  const missing = codes.filter((code) => local.get(code)!.state === 'missing');
  const company = missing.length ? await companyCards(missing) : ({ kind: 'none' } as const);
  return new Map(keys.map((key) => [key, cardFor(key, local.get(key) ?? { state: 'missing' }, company)]));
}
