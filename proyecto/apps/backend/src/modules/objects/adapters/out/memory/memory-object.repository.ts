import type { InventoryObject, InventoryStatus, ObjectCard, ObjectEvent, ObjectFilters, OrganizationSummary } from '@memoratag/contracts';
import { DuplicateShortCodeError, type EventPatch, type ObjectPatch, type ObjectRepository } from '../../../application/ports';

const isOpenIncident = (e: ObjectEvent) => e.type === 'issue' && !e.resolved_at;
const has = (value: string | null | undefined, needle: string) => (value ?? '').toLowerCase().includes(needle.toLowerCase());

export class MemoryObjectRepository implements ObjectRepository {
  private readonly objects = new Map<string, InventoryObject>();
  private events: ObjectEvent[] = [];
  private readonly photos = new Map<string, string>();

  async create(obj: InventoryObject) {
    if (obj.short_code && [...this.objects.values()].some((o) => o.short_code === obj.short_code)) throw new DuplicateShortCodeError(obj.short_code);
    this.objects.set(obj.id, { ...obj });
  }
  async getById(id: string) {
    const o = this.objects.get(id);
    return o ? { ...o } : null;
  }
  async getByShortCode(code: string) {
    const o = [...this.objects.values()].find((x) => x.short_code === code);
    return o ? { ...o } : null;
  }
  async cards(orgIds: string[], ids: string[], codes: string[]): Promise<ObjectCard[]> {
    return [...this.objects.values()]
      .filter((o) => orgIds.includes(o.organization_id) && !o.archived_at && (ids.includes(o.id) || (!!o.short_code && codes.includes(o.short_code))))
      .map((o) => {
        const evs = this.events.filter((e) => e.object_id === o.id);
        const maintenance = evs.filter((e) => e.type === 'maintenance').map((e) => e.event_date ?? e.created_at).sort();
        const last = [...evs].sort((a, b) => (b.event_date ?? b.created_at).localeCompare(a.event_date ?? a.created_at) || b.created_at.localeCompare(a.created_at))[0];
        return {
          id: o.id,
          short_code: o.short_code ?? null,
          name: o.name,
          color: o.color,
          organization_id: o.organization_id,
          organization_name: null,
          status: o.status,
          open_incidents: evs.filter(isOpenIncident).length,
          last_maintenance_at: maintenance.at(-1) ?? null,
          photo_updated_at: o.photo_updated_at ?? null,
          internal_code: o.internal_code ?? null,
          category: o.category ?? null,
          location: o.location ?? null,
          assignee: o.assignee ?? null,
          last_event: last ? { type: last.type, title: last.title, date: last.event_date ?? last.created_at } : null,
        };
      });
  }
  async list(orgId: string, f: ObjectFilters) {
    return [...this.objects.values()]
      .filter((o) => o.organization_id === orgId && !!o.archived_at === !!f.archived)
      .filter((o) => !f.nfc || !!o.nfc_written_at === (f.nfc === 'with'))
      .filter((o) => !f.status || o.status === f.status)
      .filter((o) => !f.location || has(o.location, f.location))
      .filter((o) => !f.category || (o.category ?? '').toLowerCase() === f.category.toLowerCase())
      .filter((o) => !f.q || has(o.name, f.q) || has(o.internal_code, f.q) || has(o.location, f.q))
      .sort((a, b) => a.created_at.localeCompare(b.created_at))
      .map((o) => ({ ...o }));
  }
  async update(id: string, patch: ObjectPatch) {
    return this.mutate(id, patch);
  }
  async markNfc(id: string, at: string, _userId: string) {
    return this.mutate(id, { nfc_written_at: at });
  }
  async softDelete(id: string, _at: string) {
    this.objects.delete(id);
    this.photos.delete(id);
  }
  async getPhotoPath(id: string) {
    return this.photos.get(id) ?? null;
  }
  async setPhoto(id: string, path: string | null, at: string | null) {
    if (path) this.photos.set(id, path);
    else this.photos.delete(id);
    return this.mutate(id, { photo_updated_at: at });
  }
  async setStatus(id: string, status: InventoryStatus) {
    return this.mutate(id, { status });
  }
  async archive(id: string, at: string | null) {
    return this.mutate(id, { archived_at: at });
  }
  async listEvents(objectId: string) {
    return this.events.filter((e) => e.object_id === objectId).sort((a, b) => b.created_at.localeCompare(a.created_at));
  }
  async getEventById(id: string) {
    return this.events.find((e) => e.id === id) ?? null;
  }
  async addEvent(event: ObjectEvent) {
    this.events.push({ ...event });
  }
  async updateEvent(eventId: string, patch: EventPatch, at: string, by: string) {
    const event = this.events.find((e) => e.id === eventId)!;
    for (const [key, value] of Object.entries(patch)) if (value !== undefined) Object.assign(event, { [key]: value });
    Object.assign(event, { edited_at: at, edited_by: by });
    return { ...event };
  }
  async softDeleteEvent(eventId: string, _at: string, _by: string) {
    this.events = this.events.filter((e) => e.id !== eventId);
  }
  async setResolution(eventId: string, at: string | null, by: string | null) {
    const event = this.events.find((e) => e.id === eventId)!;
    Object.assign(event, { resolved_at: at, resolved_by: by });
    return { ...event };
  }
  async summary(orgId: string): Promise<OrganizationSummary> {
    const active = [...this.objects.values()].filter((o) => o.organization_id === orgId && !o.archived_at);
    const ids = new Set(active.map((o) => o.id));
    const by_status: Record<InventoryStatus, number> = { in_use: 0, in_repair: 0, retired: 0 };
    for (const o of active) by_status[o.status]++;
    const open_incidents = this.events.filter((e) => ids.has(e.object_id) && isOpenIncident(e)).length;
    const recent_events = this.events.filter((e) => ids.has(e.object_id)).sort((a, b) => b.created_at.localeCompare(a.created_at)).slice(0, 10);
    return { total: active.length, by_status, open_incidents, recent_events };
  }

  private mutate(id: string, patch: Partial<InventoryObject>) {
    const next = { ...this.objects.get(id)!, ...patch };
    this.objects.set(id, next);
    return { ...next };
  }
}
