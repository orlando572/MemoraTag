import { personLabel, type EventType, type ObjectEvent } from '@memoratag/contracts';
import type { Palette } from '../ui/tokens';
import { eventTypes } from '../ui/event-types.ts';
import type { IconName } from '../ui/components';
import { dayOf, relativeDate } from '../ui/format.ts';

/**
 * Types a field user can register; photo/document events come from the web and are only displayed.
 * Incidents are closed with «Marcar resuelta» on the incident itself, not with a «Resuelto» event.
 */
export const registrableTypes = ['note', 'issue', 'maintenance'] as const;

type Look = { icon: IconName; color: string; soft: string; label: string; hint: string };

/** Same icons and labels as the local history, plus legacy «resolved» events (success colour) and web-only types. */
export function companyEventLook(type: EventType, c: Palette): Look {
  if (type === 'resolved') return { icon: 'checkmark-circle-outline', color: c.success, soft: c.successSoft, label: 'Incidencia resuelta', hint: '' };
  if (type === 'photo') return { icon: 'image-outline', color: c.muted, soft: c.surfaceAlt, label: 'Foto', hint: '' };
  if (type === 'document') return { icon: 'document-attach-outline', color: c.muted, soft: c.surfaceAlt, label: 'Documento', hint: '' };
  const info = eventTypes[type];
  return { icon: info.icon, color: info.color(c), soft: info.soft(c), label: info.label, hint: info.hint };
}

/** Look of a timeline event: resolved incidents switch to the success colour, as in the personal mode. */
export function companyEventAppearance(event: Pick<ObjectEvent, 'type' | 'resolved_at'>, c: Palette): Look {
  if (event.type === 'issue' && event.resolved_at) return { ...companyEventLook('issue', c), icon: 'checkmark-circle-outline', color: c.success, soft: c.successSoft, label: 'Incidencia resuelta' };
  return companyEventLook(event.type, c);
}

/** «Resuelta por Ana Torres · hoy, 14:05» (the email when there is no name); null while the incident is open. */
export function resolvedByText(event: Pick<ObjectEvent, 'resolved_at' | 'resolved_by_email' | 'resolved_by_name'>, now: Date = new Date()): string | null {
  if (!event.resolved_at) return null;
  const at = new Date(event.resolved_at);
  const time = `${String(at.getHours()).padStart(2, '0')}:${String(at.getMinutes()).padStart(2, '0')}`;
  const who = personLabel({ display_name: event.resolved_by_name, email: event.resolved_by_email }) || 'alguien de la empresa';
  return `Resuelta por ${who} · ${relativeDate(dayOf(event.resolved_at), now).toLowerCase()}, ${time}`;
}

/** Applies a resolve/reopen answer to the timeline. */
export const replaceEvent = (events: ObjectEvent[], updated: ObjectEvent) => events.map((e) => (e.id === updated.id ? { ...updated, files: e.files } : e));
