import type { Pool } from 'pg';
import type { InventoryObject, InventoryStatus, ObjectCard, ObjectEvent, ObjectFilters, OrganizationSummary } from '@memoratag/contracts';
import { DuplicateShortCodeError, type EventPatch, type ObjectPatch, type ObjectRepository } from '../../../application/ports';

const iso = (d: Date | string | null) => (d ? new Date(d).toISOString() : null);
const like = (s: string) => `%${s.replace(/[\\%_]/g, '\\$&')}%`;
const COLS = 'id, organization_id, name, description, color, internal_code, category, location, assignee, status, created_at, archived_at, nfc_written_at, photo_updated_at, short_code';
const EVENT_COLS = 'id, object_id, type, title, description, event_date, created_at, created_by, resolved_at, resolved_by, edited_at, edited_by';
const PATCHABLE = ['name', 'description', 'color', 'internal_code', 'category', 'location', 'assignee'] as const;

const toObject = (r: any): InventoryObject => ({ ...r, created_at: iso(r.created_at)!, archived_at: iso(r.archived_at), nfc_written_at: iso(r.nfc_written_at), photo_updated_at: iso(r.photo_updated_at) });
const toEvent = (r: any): ObjectEvent => ({ ...r, files: [], event_date: iso(r.event_date), created_at: iso(r.created_at)!, resolved_at: iso(r.resolved_at), edited_at: iso(r.edited_at) });
const toCard = ({ last_event_type, last_event_title, last_event_date, ...r }: any): ObjectCard => ({
  ...r,
  organization_name: null,
  last_maintenance_at: iso(r.last_maintenance_at),
  photo_updated_at: iso(r.photo_updated_at),
  last_event: last_event_type ? { type: last_event_type, title: last_event_title, date: iso(last_event_date)! } : null,
});
// An incident is open until it is resolved; old 'resolved' events close nothing.
const OPEN_INCIDENT = "e.type = 'issue' and e.resolved_at is null and e.deleted_at is null";

export class PgObjectRepository implements ObjectRepository {
  constructor(private readonly pool: Pool) {}

  async create(o: InventoryObject) {
    try {
      // Without a short code the database draws one (gen_short_code()).
      await this.pool.query(
        `insert into objects (id, organization_id, name, description, color, internal_code, category, location, assignee, status, created_at, short_code)
         values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,coalesce($12, gen_short_code()))`,
        [o.id, o.organization_id, o.name, o.description, o.color, o.internal_code ?? null, o.category ?? null, o.location ?? null, o.assignee ?? null, o.status, o.created_at, o.short_code ?? null],
      );
    } catch (error) {
      if ((error as { constraint?: string }).constraint === 'objects_short_code_idx') throw new DuplicateShortCodeError(o.short_code ?? '');
      throw error;
    }
  }
  async getByShortCode(code: string) {
    const r = await this.pool.query(`select ${COLS} from objects where short_code = $1 and deleted_at is null`, [code]);
    return r.rows[0] ? toObject(r.rows[0]) : null;
  }
  async getById(id: string) {
    const r = await this.pool.query(`select ${COLS} from objects where id = $1 and deleted_at is null`, [id]);
    return r.rows[0] ? toObject(r.rows[0]) : null;
  }
  async cards(orgIds: string[], ids: string[], codes: string[]) {
    const r = await this.pool.query(
      `select o.id, o.short_code, o.name, o.color, o.organization_id, o.status, o.photo_updated_at, o.internal_code, o.category, o.location, o.assignee,
         (select count(*)::int from events e where e.object_id = o.id and ${OPEN_INCIDENT}) as open_incidents,
         (select max(coalesce(e.event_date, e.created_at)) from events e where e.object_id = o.id and e.type = 'maintenance' and e.deleted_at is null) as last_maintenance_at,
         le.type as last_event_type, le.title as last_event_title, le.date as last_event_date
       from objects o
       left join lateral (
         select e.type, e.title, coalesce(e.event_date, e.created_at) as date from events e
         where e.object_id = o.id and e.deleted_at is null order by coalesce(e.event_date, e.created_at) desc, e.created_at desc limit 1
       ) le on true
       where o.organization_id = any($1::uuid[]) and (o.id = any($2::uuid[]) or o.short_code = any($3::text[]))
         and o.deleted_at is null and o.archived_at is null`,
      [orgIds, ids, codes],
    );
    return r.rows.map(toCard);
  }
  async list(orgId: string, f: ObjectFilters) {
    const where = ['organization_id = $1', 'deleted_at is null', f.archived ? 'archived_at is not null' : 'archived_at is null'];
    const args: unknown[] = [orgId];
    const add = (sql: string, value: unknown) => {
      args.push(value);
      where.push(sql.replaceAll('$n', `$${args.length}`));
    };
    if (f.nfc) where.push(f.nfc === 'with' ? 'nfc_written_at is not null' : 'nfc_written_at is null');
    if (f.status) add('status = $n', f.status);
    if (f.location) add('location ilike $n', like(f.location));
    if (f.category) add('lower(category) = lower($n)', f.category);
    if (f.q) add(`(name ilike $n or internal_code ilike $n or location ilike $n)`, like(f.q));
    const r = await this.pool.query(`select ${COLS} from objects where ${where.join(' and ')} order by created_at`, args);
    return r.rows.map(toObject);
  }
  async update(id: string, patch: ObjectPatch) {
    const keys = PATCHABLE.filter((k) => k in patch);
    const sets = keys.map((k, i) => `${k} = $${i + 2}`);
    const r = await this.pool.query(`update objects set ${[...sets, 'updated_at = now()'].join(', ')} where id = $1 returning ${COLS}`, [id, ...keys.map((k) => patch[k] ?? null)]);
    return toObject(r.rows[0]);
  }
  async markNfc(id: string, at: string, userId: string) {
    const r = await this.pool.query(`update objects set nfc_written_at = $2, nfc_written_by = $3, updated_at = now() where id = $1 returning ${COLS}`, [id, at, userId]);
    return toObject(r.rows[0]);
  }
  async softDelete(id: string, at: string) {
    await this.pool.query('update objects set deleted_at = $2, updated_at = now() where id = $1 and deleted_at is null', [id, at]);
  }
  async getPhotoPath(id: string) {
    const r = await this.pool.query('select photo_path from objects where id = $1 and deleted_at is null', [id]);
    return (r.rows[0]?.photo_path as string | null | undefined) ?? null;
  }
  async setPhoto(id: string, path: string | null, at: string | null) {
    const r = await this.pool.query(`update objects set photo_path = $2, photo_updated_at = $3, updated_at = now() where id = $1 returning ${COLS}`, [id, path, at]);
    return toObject(r.rows[0]);
  }
  async setStatus(id: string, status: InventoryStatus) {
    const r = await this.pool.query(`update objects set status = $2, updated_at = now() where id = $1 returning ${COLS}`, [id, status]);
    return toObject(r.rows[0]);
  }
  async archive(id: string, at: string | null) {
    const r = await this.pool.query(`update objects set archived_at = $2, updated_at = now() where id = $1 returning ${COLS}`, [id, at]);
    return toObject(r.rows[0]);
  }
  async listEvents(objectId: string) {
    const r = await this.pool.query(`select ${EVENT_COLS} from events where object_id = $1 and deleted_at is null order by created_at desc`, [objectId]);
    return r.rows.map(toEvent);
  }
  async getEventById(id: string) {
    const r = await this.pool.query(`select ${EVENT_COLS} from events where id = $1 and deleted_at is null`, [id]);
    return r.rows[0] ? toEvent(r.rows[0]) : null;
  }
  async updateEvent(eventId: string, patch: EventPatch, at: string, by: string) {
    const keys = (['title', 'description', 'event_date'] as const).filter((k) => patch[k] !== undefined);
    const sets = keys.map((k, i) => `${k} = $${i + 4}`);
    const r = await this.pool.query(
      `update events set ${[...sets, 'edited_at = $2', 'edited_by = $3'].join(', ')} where id = $1 and deleted_at is null returning ${EVENT_COLS}`,
      [eventId, at, by, ...keys.map((k) => patch[k] ?? null)],
    );
    return toEvent(r.rows[0]);
  }
  async softDeleteEvent(eventId: string, at: string, by: string) {
    await this.pool.query('update events set deleted_at = $2, deleted_by = $3 where id = $1 and deleted_at is null', [eventId, at, by]);
  }
  async setResolution(eventId: string, at: string | null, by: string | null) {
    const r = await this.pool.query(`update events set resolved_at = $2, resolved_by = $3 where id = $1 returning ${EVENT_COLS}`, [eventId, at, by]);
    return toEvent(r.rows[0]);
  }
  async addEvent(e: ObjectEvent) {
    await this.pool.query('insert into events (id, object_id, type, title, description, event_date, created_at, created_by) values ($1,$2,$3,$4,$5,$6,$7,$8)', [e.id, e.object_id, e.type, e.title, e.description, e.event_date ?? null, e.created_at, e.created_by]);
  }
  async summary(orgId: string): Promise<OrganizationSummary> {
    const base = 'o.organization_id = $1 and o.deleted_at is null and o.archived_at is null';
    const [status, incidents, recent] = await Promise.all([
      this.pool.query(`select o.status, count(*)::int as n from objects o where ${base} group by o.status`, [orgId]),
      this.pool.query(`select count(*)::int as n from objects o join events e on e.object_id = o.id where ${base} and ${OPEN_INCIDENT}`, [orgId]),
      this.pool.query(
        `select e.id, e.object_id, e.type, e.title, e.description, e.event_date, e.created_at, e.created_by, e.resolved_at, e.resolved_by
         from events e join objects o on o.id = e.object_id where ${base} and e.deleted_at is null order by e.created_at desc limit 10`,
        [orgId],
      ),
    ]);
    const by_status: Record<InventoryStatus, number> = { in_use: 0, in_repair: 0, retired: 0 };
    for (const row of status.rows) by_status[row.status as InventoryStatus] = row.n;
    return { total: Object.values(by_status).reduce((a, b) => a + b, 0), by_status, open_incidents: incidents.rows[0].n, recent_events: recent.rows.map(toEvent) };
  }
}
