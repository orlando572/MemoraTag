// Content of the augmented view cards. Pure: it receives what the phone and the company know.
import type { EventType, InventoryStatus, ObjectCard } from '@memoratag/contracts';
import { inventoryStatuses } from '../company/status.ts';
import { objectIcon } from '../objects/icons.ts';
import { LEGACY_QR_MESSAGE, readTag } from '../tag.ts';
import { dayOf, relativeDate } from '../ui/format.ts';

/** Latest event of an object; `date` is a local day (personal) or a timestamp (company). */
export type LastEvent = { type: EventType; title: string; date: string };
/** Extra details, shown only on the focused card and only when present. */
/** `cover` is the photo of a personal object; `photoUpdatedAt` tells that a company object has one. */
export type CardDetails = { color?: string | null; icon?: string | null; cover?: string | null; photoUpdatedAt?: string | null; description?: string | null; code?: string | null; category?: string | null; location?: string | null; assignee?: string | null; lastEvent?: LastEvent | null };

/** Why a code has a neutral marker instead of a card; `offline` and `error` are temporary (the code is asked again). */
export type NeutralReason = 'archived' | 'unknown' | 'offline' | 'error' | 'legacy';

// `key` identifies the code in sight (its short code); `id` is the object's id.
export type CardModel =
  | ({ kind: 'personal'; key: string; id: string; name: string; openIssues: number; lastMaintenance: string | null } & CardDetails)
  | ({ kind: 'company'; key: string; id: string; name: string; orgLabel: string | null; status: InventoryStatus; openIssues: number; lastMaintenance: string | null; organizationId: string } & CardDetails)
  | { kind: 'neutral'; key: string; reason: NeutralReason };

/** What the phone knows about a short code. */
export type LocalLookup = ({ state: 'active'; id: string; name: string; openIssues: number; lastMaintenance: string | null } & CardDetails) | { state: 'archived' } | { state: 'missing' };
/** Answer of the company for the codes missing on the phone. */
export type CompanyLookup = { kind: 'ok'; cards: ObjectCard[] } | { kind: 'none' } | { kind: 'offline' } | { kind: 'error' };

export const MAX_CODES = 20;

export type FoundCode<T> = { id: string; code: T };

// Old labels (memoratag://objeto/<id>) get a key of their own so they show a «Etiqueta antigua» marker.
const LEGACY_KEY = 'legacy:';
export const isLegacyKey = (key: string) => key.startsWith(LEGACY_KEY);

/**
 * MemoraTag codes of a frame, one per label (the first one wins): `id` is the short code, or a legacy
 * key for old labels. Foreign QR codes are dropped.
 */
export function memoraTagCodes<T extends { data: string }>(codes: T[]): FoundCode<T>[] {
  const seen = new Set<string>();
  const found: FoundCode<T>[] = [];
  for (const code of codes) {
    const content = readTag(code.data);
    const id = content.kind === 'code' ? content.code : content.kind === 'legacy' ? `${LEGACY_KEY}${code.data.trim()}` : null;
    if (!id || seen.has(id)) continue;
    seen.add(id);
    found.push({ id, code });
  }
  return found.slice(0, MAX_CODES);
}

/** Name of the company shown on its cards; null when unknown (then the line is left out). */
export const companyLabel = (organizationName: string | null | undefined) => organizationName?.trim() || null;

/** The phone wins; the company is only used for codes the phone does not know. */
export function cardFor(key: string, local: LocalLookup, company: CompanyLookup): CardModel {
  if (isLegacyKey(key)) return { kind: 'neutral', key, reason: 'legacy' };
  if (local.state === 'active') {
    const { state: _state, ...data } = local;
    return { kind: 'personal', key, ...data };
  }
  if (local.state === 'archived') return { kind: 'neutral', key, reason: 'archived' };
  if (company.kind === 'offline') return { kind: 'neutral', key, reason: 'offline' };
  // A failed answer says nothing about the code: it is not «unknown», it must be asked again.
  if (company.kind === 'error') return { kind: 'neutral', key, reason: 'error' };
  const card = company.kind === 'ok' ? company.cards.find((c) => c.short_code === key) : undefined;
  if (!card) return { kind: 'neutral', key, reason: 'unknown' };
  return {
    kind: 'company', key, id: card.id, name: card.name, color: card.color ?? null, photoUpdatedAt: card.photo_updated_at ?? null, orgLabel: companyLabel(card.organization_name), status: card.status, openIssues: card.open_incidents,
    lastMaintenance: card.last_maintenance_at, organizationId: card.organization_id,
    code: card.internal_code ?? null, category: card.category ?? null, location: card.location ?? null, assignee: card.assignee ?? null, lastEvent: card.last_event ?? null,
  };
}

export function issuesText(n: number) {
  if (n === 0) return 'Sin incidencias';
  return n === 1 ? '1 incidencia' : `${n} incidencias`;
}

/** Last maintenance as a short relative date; accepts a local day (personal) or a timestamp (company). */
export function maintenanceText(value: string | null, today: Date = new Date()) {
  if (!value) return 'Sin mantenimientos';
  const day = /^\d{4}-\d{2}-\d{2}$/.test(value) ? value : dayOf(value);
  return `Mantenimiento: ${relativeDate(day, today).toLowerCase()}`;
}

export const statusLabel = (status: InventoryStatus) => inventoryStatuses[status].label;

/** Text of a neutral marker; null for unknown codes (marker without data). */
export function neutralText(reason: NeutralReason) {
  return { archived: 'Archivado', offline: 'Sin conexión', error: 'Error al cargar', legacy: 'Etiqueta antigua', unknown: null }[reason];
}

/** Whether a card is only a temporary answer (no network, server error) that must be asked again. */
export const isTransientCard = (card: CardModel) => card.kind === 'neutral' && (card.reason === 'offline' || card.reason === 'error');

/** Screen-reader description of a card. */
export function cardLabel(card: CardModel, today: Date = new Date()) {
  if (card.kind === 'neutral') return card.reason === 'unknown' ? 'Código de MemoraTag no encontrado' : card.reason === 'legacy' ? LEGACY_QR_MESSAGE : `Objeto: ${neutralText(card.reason)}`;
  const parts = [card.name, issuesText(card.openIssues), maintenanceText(card.lastMaintenance, today)];
  if (card.kind === 'company') parts.splice(1, 0, card.orgLabel ?? '', statusLabel(card.status));
  return parts.filter(Boolean).join('. ');
}

/** Relative day of a local day or a timestamp, in lower case («hoy», «hace 3 días»). */
const when = (value: string, today: Date) => relativeDate(/^\d{4}-\d{2}-\d{2}$/.test(value) ? value : dayOf(value), today).toLowerCase();

type Icon = ReturnType<typeof objectIcon>;
export type ChipTone = 'danger' | 'success' | 'warning' | 'neutral';
/** Pill like the app's Badge: incidents and inventory status. */
export type CardChip = { tone: ChipTone; icon: Icon; text: string };
/** Detail row with its icon (location, assignee…), shown on the focused card only. */
export type CardRow = { icon: Icon; text: string; tone?: 'warning' };
export type CardContent = { tag: string | null; name: string; icon: Icon; color: string | null; chips: CardChip[]; rows: CardRow[]; note: string | null };

const MAX_ROWS = 5;
const statusTone: Record<InventoryStatus, ChipTone> = { in_use: 'success', in_repair: 'warning', retired: 'neutral' };

/**
 * What a card shows, following the lists of the app. The small card: icon, name and only what needs
 * attention (open incidents; the status of company objects that are not «En uso»). The focused one adds
 * the status, «Sin incidencias» when there are none, every detail it has (one row each) and the description.
 */
export function cardContent(card: Exclude<CardModel, { kind: 'neutral' }>, big: boolean, today: Date = new Date()): CardContent {
  const clean = (text: string | null | undefined) => (text && text.trim() ? text.trim() : null);
  const chips: CardChip[] = [];
  if (card.kind === 'company' && (big || card.status !== 'in_use')) chips.push({ tone: statusTone[card.status], icon: inventoryStatuses[card.status].icon, text: statusLabel(card.status) });
  if (card.openIssues > 0) chips.push({ tone: 'danger', icon: 'alert-circle', text: issuesText(card.openIssues) });
  else if (big) chips.push({ tone: 'success', icon: 'checkmark-circle', text: 'Sin incidencias' });
  const rows: CardRow[] = [];
  if (big) {
    const add = (icon: Icon, text: string | null | undefined, tone?: 'warning') => { const value = clean(text); if (value) rows.push(tone ? { icon, text: value, tone } : { icon, text: value }); };
    if (card.lastEvent) add('time-outline', `${card.lastEvent.title} · ${when(card.lastEvent.date, today)}`);
    // Amber when there is a maintenance, as in the summary of the object sheet.
    if (card.lastMaintenance) add('build-outline', `Mantenimiento ${when(card.lastMaintenance, today)}`, 'warning');
    else add('build-outline', 'Sin mantenimientos');
    add('location-outline', card.location);
    add('person-outline', card.assignee);
    add('pricetag-outline', card.category);
  }
  // The internal code goes next to the company name (as on the sheet), so it does not take a row.
  const tag = card.kind === 'company' ? [card.orgLabel, big ? clean(card.code) : null].filter(Boolean).join(' · ') || null : null;
  return {
    tag,
    name: card.name.trim(),
    // Company objects get the same icon as in the company list (guessed from the name).
    icon: objectIcon(card.kind === 'company' ? null : card.icon, card.name),
    color: card.color ?? null,
    chips,
    rows: rows.slice(0, MAX_ROWS),
    note: big ? clean(card.description) : null,
  };
}

/** Card geometry in card pixels; CardLayer draws exactly these boxes. */
export const CARD = {
  pad: 14,
  width: { big: 304, small: 248 },
  tile: { big: 48, small: 40 },
  chip: { big: 28, small: 26 },
  row: 24,
  noteLine: 19,
  footer: 22,
  gap: 10,
} as const;
/** Characters of the description that fit on one line (it takes up to two). */
const NOTE_LINE_CHARS = 38;

export type CardLayout = { width: number; height: number; tile: number; chipsY: number | null; chipHeight: number; dividerY: number | null; rowsY: number; noteY: number; noteLines: number; footerLineY: number | null; footerY: number | null };

export function cardLayout(content: CardContent, big: boolean): CardLayout {
  const size = big ? 'big' : 'small';
  const tile = CARD.tile[size];
  const chipHeight = CARD.chip[size];
  let y = CARD.pad + tile;
  // A small card without anything to flag is just its icon and name.
  const chipsY = content.chips.length ? y + CARD.gap : null;
  if (chipsY !== null) y = chipsY + chipHeight;
  let dividerY: number | null = null;
  const noteLines = content.note ? (content.note.length > NOTE_LINE_CHARS ? 2 : 1) : 0;
  if (big && (content.rows.length || noteLines)) {
    dividerY = y + CARD.gap + 2;
    y = dividerY + CARD.gap;
  }
  const rowsY = y;
  y += content.rows.length * CARD.row;
  const noteY = y + (noteLines ? 4 : 0);
  y = noteY + noteLines * CARD.noteLine;
  // The focused card ends with a thin line and «Abrir ›»: one more tap opens the object.
  const footerLineY = big ? y + CARD.gap : null;
  const footerY = footerLineY !== null ? footerLineY + 8 : null;
  if (footerY !== null) y = footerY + CARD.footer;
  return { width: CARD.width[size], height: y + CARD.pad, tile, chipsY, chipHeight, dividerY, rowsY, noteY, noteLines, footerLineY, footerY };
}
