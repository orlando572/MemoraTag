// Resolves the short codes in sight into cards: the phone first, then the company for the rest.
import { companyCards } from '../company/api';
import { findActiveObject, findObjectByCode } from '../storage';
import { cardFor, isLegacyKey, type CardModel, type LocalLookup } from './cards';

async function localLookup(code: string): Promise<LocalLookup> {
  const found = await findObjectByCode(code);
  if (!found) return { state: 'missing' };
  const object = found.archived ? null : await findActiveObject(found.id);
  if (!object) return { state: 'archived' };
  const lastEvent = object.latest_event_title && object.latest_event_type && object.latest_event_date
    ? { type: object.latest_event_type, title: object.latest_event_title, date: object.latest_event_date } : null;
  return { state: 'active', id: object.id, name: object.name, color: object.color, icon: object.icon ?? null, cover: object.cover_image ?? null, openIssues: object.open_issues ?? 0, lastMaintenance: object.last_maintenance ?? null, description: object.description || null, lastEvent };
}

/** `keys` are short codes (or legacy keys, which need no lookup). */
export async function loadCards(keys: string[]): Promise<Map<string, CardModel>> {
  const codes = keys.filter((key) => !isLegacyKey(key));
  const local = new Map(await Promise.all(codes.map(async (code) => [code, await localLookup(code).catch((): LocalLookup => ({ state: 'missing' }))] as const)));
  const missing = codes.filter((code) => local.get(code)!.state === 'missing');
  const company = missing.length ? await companyCards(missing) : ({ kind: 'none' } as const);
  return new Map(keys.map((key) => [key, cardFor(key, local.get(key) ?? { state: 'missing' }, company)]));
}
