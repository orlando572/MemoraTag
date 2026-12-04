import type { EventFile, InventoryObject, InventoryStatus, ObjectCard, ObjectEvent, ObjectFilters, OrganizationSummary, Role } from '@memoratag/contracts';

export const OBJECT_REPOSITORY = Symbol('OBJECT_REPOSITORY');
export const EVENT_FILE_READER = Symbol('EVENT_FILE_READER');
export const MEMBERSHIP_READER = Symbol('MEMBERSHIP_READER');

/** Narrow view of organization membership needed to authorize object operations. */
export interface MembershipReader {
  getRole(orgId: string, userId: string): Promise<Role | null>;
  /** Organizations the user belongs to (for lookups that span all of them). */
  listForUser(userId: string): Promise<{ id: string; name: string }[]>;
}

/** Attachments of events, provided by the files module. */
export interface EventFileReader {
  listByEvents(eventIds: string[]): Promise<EventFile[]>;
}

export type EventPatch = Partial<Pick<ObjectEvent, 'title' | 'description' | 'event_date'>>;
export type ObjectPatch = Partial<Pick<InventoryObject, 'name' | 'description' | 'color' | 'internal_code' | 'category' | 'location' | 'assignee'>>;

export interface ObjectRepository {
  /** Fails with DuplicateShortCodeError when the short code is already taken. */
  create(obj: InventoryObject): Promise<void>;
  /** Returns the object even when archived. */
  getById(id: string): Promise<InventoryObject | null>;
  /** Same as getById, by short code. */
  getByShortCode(code: string): Promise<InventoryObject | null>;
  /** Active objects of the given organizations matching any id or short code; organization_name is left null. */
  cards(orgIds: string[], ids: string[], codes: string[]): Promise<ObjectCard[]>;
  /** Non-archived objects of the organization matching the filters (only archived ones with `archived`). */
  list(orgId: string, filters: ObjectFilters): Promise<InventoryObject[]>;
  update(id: string, patch: ObjectPatch): Promise<InventoryObject>;
  setStatus(id: string, status: InventoryStatus): Promise<InventoryObject>;
  archive(id: string, at: string | null): Promise<InventoryObject>;
  /** Logical deletion: the object disappears from every query (getById included). */
  softDelete(id: string, at: string): Promise<void>;
  /** Records that an NFC tag was written for the object. */
  markNfc(id: string, at: string, userId: string): Promise<InventoryObject>;
  /** Storage path of the object's photo, or null. */
  getPhotoPath(id: string): Promise<string | null>;
  /** Sets (or clears with nulls) the object's photo. */
  setPhoto(id: string, path: string | null, at: string | null): Promise<InventoryObject>;
  listEvents(objectId: string): Promise<ObjectEvent[]>;
  getEventById(id: string): Promise<ObjectEvent | null>;
  addEvent(event: ObjectEvent): Promise<void>;
  /** Changes title, description or date of an event and records who edited it. */
  updateEvent(eventId: string, patch: EventPatch, at: string, by: string): Promise<ObjectEvent>;
  /** Logical deletion: the event disappears from every query. */
  softDeleteEvent(eventId: string, at: string, by: string): Promise<void>;
  /** Marks an incident as resolved (or reopens it with nulls). */
  setResolution(eventId: string, at: string | null, by: string | null): Promise<ObjectEvent>;
  summary(orgId: string): Promise<OrganizationSummary>;
}

/** Raised by the repository when a new object's short code collides with an existing one. */
export class DuplicateShortCodeError extends Error {}
