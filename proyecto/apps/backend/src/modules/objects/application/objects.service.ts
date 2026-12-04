import { randomUUID } from 'node:crypto';
import { SHORT_CODE_PATTERN } from '@memoratag/contracts';
import type { CardsRequest, UpdateEventInput, CreateEventInput, CreateObjectInput, InventoryObject, InventoryStatus, ObjectCard, ObjectEvent, ObjectFilters, Role, UpdateObjectInput } from '@memoratag/contracts';
import type { CurrentUser } from '../../identity/domain/current-user';
import { ConflictError, ForbiddenError, InvalidInputError, NotFoundError } from '../../../shared/errors';
import { objectsToCsv } from '../domain/csv';
import { newShortCode } from '../domain/short-code';
import type { UserDirectory } from '../../identity/application/ports';
import { DuplicateShortCodeError, type EventFileReader, type MembershipReader, type ObjectRepository } from './ports';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const SHORT_CODE_ATTEMPTS = 5;

/**
 * Use cases for inventory objects and their events.
 * Admins manage objects; members can also change status and record events.
 */
export class ObjectsService {
  constructor(
    private readonly repo: ObjectRepository,
    private readonly memberships: MembershipReader,
    private readonly eventFiles?: EventFileReader,
    private readonly users?: UserDirectory,
    private readonly generateCode: () => string = newShortCode,
  ) {}

  /** Creates the object with a fresh short code, retrying when the code is already taken. */
  async create(user: CurrentUser, orgId: string, input: CreateObjectInput) {
    await this.requireRole(user, orgId, 'admin');
    const base = { ...input, id: randomUUID(), organization_id: orgId, created_at: new Date().toISOString(), archived_at: null };
    for (let attempt = 1; ; attempt++) {
      const obj: InventoryObject = { ...base, short_code: this.generateCode() };
      try {
        await this.repo.create(obj);
        return obj;
      } catch (error) {
        if (!(error instanceof DuplicateShortCodeError) || attempt >= SHORT_CODE_ATTEMPTS) throw error;
      }
    }
  }

  /** Object by the short code of its QR or NFC tag; unknown codes and non-members get 404. */
  async getByCode(user: CurrentUser, code: string) {
    const obj = SHORT_CODE_PATTERN.test(code) ? await this.repo.getByShortCode(code) : null;
    const role = obj ? await this.memberships.getRole(obj.organization_id, user.id) : null;
    if (!obj || !role) throw new NotFoundError('Object not found');
    return obj;
  }

  /**
   * Cards for the augmented view: active objects of any of the user's organizations.
   * Anything else (foreign, archived, unknown or malformed) is silently omitted so existence is not leaked.
   */
  async cards(user: CurrentUser, request: CardsRequest): Promise<ObjectCard[]> {
    const ids = [...new Set(request.ids.filter((id) => UUID.test(id)).map((id) => id.toLowerCase()))];
    const codes = [...new Set(request.codes.filter((c) => SHORT_CODE_PATTERN.test(c)))];
    if (!ids.length && !codes.length) return [];
    const orgs = await this.memberships.listForUser(user.id);
    if (!orgs.length) return [];
    const names = new Map(orgs.map((o) => [o.id, o.name]));
    const cards = await this.repo.cards([...names.keys()], ids, codes);
    return cards.map((c) => ({ ...c, organization_name: names.get(c.organization_id) ?? null }));
  }

  async list(user: CurrentUser, orgId: string, filters: ObjectFilters) {
    await this.requireRole(user, orgId);
    return this.repo.list(orgId, filters);
  }

  async exportCsv(user: CurrentUser, orgId: string) {
    return objectsToCsv(await this.list(user, orgId, {}));
  }

  async summary(user: CurrentUser, orgId: string) {
    await this.requireRole(user, orgId);
    const summary = await this.repo.summary(orgId);
    return { ...summary, recent_events: await this.withAuthors(summary.recent_events) };
  }

  async get(user: CurrentUser, id: string) {
    return (await this.load(user, id)).obj;
  }

  async update(user: CurrentUser, id: string, patch: UpdateObjectInput) {
    const { obj } = await this.load(user, id, 'admin');
    this.assertActive(obj);
    return this.repo.update(id, patch);
  }

  async archive(user: CurrentUser, id: string) {
    const { obj } = await this.load(user, id, 'admin');
    if (obj.archived_at) return obj;
    return this.repo.archive(id, new Date().toISOString());
  }

  /** Idempotent: restoring an active object is a no-op. */
  async restore(user: CurrentUser, id: string) {
    const { obj } = await this.load(user, id, 'admin');
    if (!obj.archived_at) return obj;
    return this.repo.archive(id, null);
  }

  /** Deletes an archived object (admins only). Active objects must be archived first (409). Logical deletion. */
  async remove(user: CurrentUser, id: string) {
    const { obj } = await this.load(user, id, 'admin');
    if (!obj.archived_at) throw new ConflictError('Archive the object before deleting it');
    await this.repo.softDelete(id, new Date().toISOString());
  }

  async markNfc(user: CurrentUser, id: string) {
    const { obj } = await this.load(user, id, 'admin');
    this.assertActive(obj);
    return this.repo.markNfc(id, new Date().toISOString(), user.id);
  }

  async changeStatus(user: CurrentUser, id: string, status: InventoryStatus) {
    const { obj } = await this.load(user, id);
    this.assertActive(obj);
    return this.repo.setStatus(id, status);
  }

  async listEvents(user: CurrentUser, id: string) {
    await this.load(user, id);
    const events = await this.repo.listEvents(id);
    const files = (await this.eventFiles?.listByEvents(events.map((e) => e.id))) ?? [];
    return (await this.withAuthors(events)).map((e) => ({ ...e, files: files.filter((f) => f.event_id === e.id) }));
  }

  async addEvent(user: CurrentUser, id: string, input: CreateEventInput) {
    const { obj } = await this.load(user, id);
    this.assertActive(obj);
    const event = { ...input, event_date: input.event_date ?? null, id: randomUUID(), object_id: id, created_at: new Date().toISOString(), created_by: user.id, resolved_at: null, resolved_by: null, files: [] };
    await this.repo.addEvent(event);
    return event;
  }

  /** Closes an incident (admins and members). Idempotent; other event types get 400, archived objects 409. */
  async resolveEvent(user: CurrentUser, eventId: string) {
    const event = await this.loadIncident(user, eventId);
    const updated = event.resolved_at ? event : await this.repo.setResolution(eventId, new Date().toISOString(), user.id);
    return (await this.withAuthors([updated]))[0];
  }

  /** Reopens a resolved incident. Idempotent, same rules as resolveEvent. */
  async reopenEvent(user: CurrentUser, eventId: string) {
    const event = await this.loadIncident(user, eventId);
    const updated = event.resolved_at ? await this.repo.setResolution(eventId, null, null) : event;
    return (await this.withAuthors([updated]))[0];
  }

  /** Edits title, description or date. Its author or an admin; others get 403, archived objects 409. */
  async editEvent(user: CurrentUser, eventId: string, input: UpdateEventInput) {
    const { event, role } = await this.loadEvent(user, eventId);
    if (role !== 'admin' && event.created_by !== user.id) throw new ForbiddenError('Only the author or an admin can edit this event');
    const patch = { title: input.title, description: input.description, event_date: input.event_date };
    const updated = await this.repo.updateEvent(eventId, patch, new Date().toISOString(), user.id);
    return (await this.withAuthors([{ ...updated, files: event.files }]))[0];
  }

  /** Deletes an event (soft delete). Admins only; archived objects 409. */
  async deleteEvent(user: CurrentUser, eventId: string) {
    const { role } = await this.loadEvent(user, eventId);
    if (role !== 'admin') throw new ForbiddenError('Admin role required');
    await this.repo.softDeleteEvent(eventId, new Date().toISOString(), user.id);
  }

  private async loadEvent(user: CurrentUser, eventId: string) {
    const event = await this.repo.getEventById(eventId);
    if (!event) throw new NotFoundError('Event not found');
    const { obj, role } = await this.load(user, event.object_id);
    this.assertActive(obj);
    return { event, role };
  }

  private async loadIncident(user: CurrentUser, eventId: string): Promise<ObjectEvent> {
    const event = await this.repo.getEventById(eventId);
    if (!event) throw new NotFoundError('Event not found');
    const { obj } = await this.load(user, event.object_id);
    if (event.type !== 'issue') throw new InvalidInputError('Only incidents can be resolved or reopened');
    this.assertActive(obj);
    return event;
  }

  /** Adds the email and display name of the author (and of whoever resolved it) to each event. */
  private async withAuthors<E extends { created_by: string; resolved_by?: string | null }>(events: E[]) {
    const ids = events.flatMap((e) => (e.resolved_by ? [e.created_by, e.resolved_by] : [e.created_by]));
    const found = await this.users?.findByIds([...new Set(ids)]);
    const people = new Map((found ?? []).map((u) => [u.id, u]));
    const email = (id: string | null | undefined) => (id ? (people.get(id)?.email ?? null) : null);
    const name = (id: string | null | undefined) => (id ? (people.get(id)?.display_name ?? null) : null);
    return events.map((e) => ({ ...e, created_by_email: email(e.created_by), created_by_name: name(e.created_by), resolved_by_email: email(e.resolved_by), resolved_by_name: name(e.resolved_by) }));
  }

  private assertActive(obj: InventoryObject) {
    if (obj.archived_at) throw new ConflictError('Object is archived');
  }

  /** Loads an object for a user; non-members get 404 so existence is not leaked. */
  private async load(user: CurrentUser, id: string, required?: Role) {
    const obj = await this.repo.getById(id);
    const role = obj?.organization_id ? await this.memberships.getRole(obj.organization_id, user.id) : null;
    if (!obj || !role) throw new NotFoundError('Object not found');
    if (required && role !== required) throw new ForbiddenError('Admin role required');
    return { obj, role };
  }

  private async requireRole(user: CurrentUser, orgId: string, required?: Role) {
    const role = await this.memberships.getRole(orgId, user.id);
    if (!role) throw new ForbiddenError('Not a member of this organization');
    if (required && role !== required) throw new ForbiddenError('Admin role required');
  }
}
