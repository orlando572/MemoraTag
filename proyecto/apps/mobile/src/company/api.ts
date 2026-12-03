import * as FileSystem from 'expo-file-system/legacy';
import { EventFileSchema, InventoryObjectSchema, ObjectCardSchema, OrganizationSummarySchema, ObjectEventSchema, OrganizationSchema, ProfileSchema, type ChangeStatusInput, type CreateEventInput, type CreateObjectInput, type UpdateEventInput } from '@memoratag/contracts';
import { CompanyError, kindFromStatus } from './errors';
import { buildQuery, type CompanyFilters } from './filters';
import { apiUrl, supabase } from './supabase';
import { lookupOutcome, type LookupOutcome } from './scan';
import type { CompanyLookup } from '../vista-aumentada/tarjetas';

async function token() {
  if (!supabase) throw new CompanyError('auth');
  const { data } = await supabase.auth.getSession();
  if (!data.session) throw new CompanyError('auth');
  return data.session.access_token;
}

async function send(path: string, init: { method?: string; body?: unknown } = {}) {
  const bearer = await token();
  try {
    return await fetch(`${apiUrl}${path}`, {
      method: init.method ?? 'GET',
      headers: { Authorization: `Bearer ${bearer}`, Accept: 'application/json', ...(init.body !== undefined ? { 'Content-Type': 'application/json' } : {}) },
      body: init.body !== undefined ? JSON.stringify(init.body) : undefined,
    });
  } catch { throw new CompanyError('offline'); }
}

type Schema<T> = { safeParse: (value: unknown) => { success: true; data: T } | { success: false } };

async function request<T>(path: string, schema: Schema<T>, init?: { method?: string; body?: unknown }): Promise<T> {
  const response = await send(path, init);
  if (!response.ok) throw new CompanyError(kindFromStatus(response.status));
  const parsed = schema.safeParse(await response.json().catch(() => null));
  if (!parsed.success) throw new CompanyError('server');
  return parsed.data;
}

export const listOrganizations = () => request('/organizations', OrganizationSchema.array());

/** The signed-in account and its display name (the name the team sees instead of the email). */
export const getProfile = () => request('/me', ProfileSchema);
export const updateDisplayName = (displayName: string) => request('/me', ProfileSchema, { method: 'PATCH', body: { display_name: displayName } });

export const listObjects = (orgId: string, filters: CompanyFilters) =>
  request(`/organizations/${orgId}/objects${buildQuery(filters)}`, InventoryObjectSchema.array());

export const getSummary = (orgId: string) => request(`/organizations/${orgId}/summary`, OrganizationSummarySchema);

export const getObject = (id: string) => request(`/objects/${id}`, InventoryObjectSchema);

export const listEvents = (id: string) => request(`/objects/${id}/events`, ObjectEventSchema.array());

export const changeStatus = (id: string, status: ChangeStatusInput['status']) =>
  request(`/objects/${id}/status`, InventoryObjectSchema, { method: 'PATCH', body: { status } });

export const addEvent = (id: string, input: CreateEventInput) =>
  request(`/objects/${id}/events`, ObjectEventSchema, { method: 'POST', body: input });

/** Marks an incident as resolved (admins and members). */
export const resolveEvent = (eventId: string) => request(`/events/${eventId}/resolve`, ObjectEventSchema, { method: 'POST' });

/** Reopens a resolved incident. */
/** Edits title, description or date of an event (its author or an admin). */
export const updateEvent = (eventId: string, input: UpdateEventInput) => request(`/events/${eventId}`, ObjectEventSchema, { method: 'PATCH', body: input });

/** Deletes an event (admins only). The backend answers 204 without a body. */
export async function deleteEvent(eventId: string) {
  const response = await send(`/events/${eventId}`, { method: 'DELETE' });
  if (!response.ok) throw new CompanyError(kindFromStatus(response.status));
}

export const reopenEvent = (eventId: string) => request(`/events/${eventId}/reopen`, ObjectEventSchema, { method: 'POST' });

/**
 * Cards of the augmented view for short codes that are not on the phone. Never throws:
 * without a company session the answer is «none», without connection «offline».
 */
export async function companyCards(codes: string[], timeoutMs = LOOKUP_TIMEOUT_MS): Promise<CompanyLookup> {
  if (!supabase || codes.length === 0) return { kind: 'none' };
  const { data } = await supabase.auth.getSession().catch(() => ({ data: { session: null } }));
  if (!data.session) return { kind: 'none' };
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const response = await fetch(`${apiUrl}/objects/cards`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${data.session.access_token}`, Accept: 'application/json', 'Content-Type': 'application/json' },
      body: JSON.stringify({ codes }),
      signal: controller.signal,
    });
    if (!response.ok) return { kind: response.status === 401 ? 'none' : 'error' };
    const parsed = ObjectCardSchema.array().safeParse(await response.json().catch(() => null));
    return parsed.success ? { kind: 'ok', cards: parsed.data } : { kind: 'error' };
  } catch {
    return { kind: 'offline' };
  } finally {
    clearTimeout(timer);
  }
}

/** Longest wait for the company when resolving a scan, so a weak signal never leaves the scanner hanging. */
export const LOOKUP_TIMEOUT_MS = 8000;

/** Asks whether a scanned id is a company object. Never throws: the result tells the scanner what to do. */
export async function lookupCompanyObject(id: string, timeoutMs = LOOKUP_TIMEOUT_MS): Promise<LookupOutcome> {
  if (!supabase) return 'missing';
  const { data } = await supabase.auth.getSession().catch(() => ({ data: { session: null } }));
  if (!data.session) return 'missing'; // No company session: behave as before.
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const response = await fetch(`${apiUrl}/objects/${id}`, { headers: { Authorization: `Bearer ${data.session.access_token}`, Accept: 'application/json' }, signal: controller.signal });
    return lookupOutcome(response.status);
  } catch {
    return controller.signal.aborted ? 'timeout' : lookupOutcome(null);
  } finally {
    clearTimeout(timer);
  }
}

/** Finds a company object by the short code of its QR or NFC tag. Never throws, like lookupCompanyObject. */
export async function lookupCompanyByCode(code: string, timeoutMs = LOOKUP_TIMEOUT_MS): Promise<{ outcome: LookupOutcome; id?: string }> {
  if (!supabase) return { outcome: 'missing' };
  const { data } = await supabase.auth.getSession().catch(() => ({ data: { session: null } }));
  if (!data.session) return { outcome: 'missing' };
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const response = await fetch(`${apiUrl}/objects/by-code/${encodeURIComponent(code)}`, { headers: { Authorization: `Bearer ${data.session.access_token}`, Accept: 'application/json' }, signal: controller.signal });
    const outcome = lookupOutcome(response.status);
    if (outcome !== 'company') return { outcome };
    const parsed = InventoryObjectSchema.safeParse(await response.json().catch(() => null));
    return parsed.success ? { outcome, id: parsed.data.id } : { outcome: 'error' };
  } catch {
    return { outcome: controller.signal.aborted ? 'timeout' : lookupOutcome(null) };
  } finally {
    clearTimeout(timer);
  }
}

type UploadFile = { uri: string; name: string; type: string };

/**
 * Sends one local file as multipart (field «file») and parses the answer.
 * Uses the native uploader instead of fetch + FormData: since Expo 57 the global fetch is expo/fetch,
 * which rejects React Native's { uri, name, type } file parts before sending anything.
 */
async function upload<T>(path: string, file: UploadFile, schema: Schema<T>): Promise<T> {
  const bearer = await token();
  let response: FileSystem.FileSystemUploadResult;
  try {
    response = await FileSystem.uploadAsync(`${apiUrl}${path}`, file.uri, {
      httpMethod: 'POST',
      uploadType: FileSystem.FileSystemUploadType.MULTIPART,
      fieldName: 'file',
      mimeType: file.type,
      headers: { Authorization: `Bearer ${bearer}`, Accept: 'application/json' },
    });
  } catch { throw new CompanyError('offline'); }
  if (response.status < 200 || response.status >= 300) throw new CompanyError(kindFromStatus(response.status));
  let body: unknown = null;
  try { body = JSON.parse(response.body); } catch { /* handled below */ }
  const parsed = schema.safeParse(body);
  if (!parsed.success) throw new CompanyError('server');
  return parsed.data;
}

/** Uploads one photo to an event. The event must already exist. */
export const uploadEventFile = (eventId: string, file: UploadFile) => upload(`/events/${eventId}/files`, file, EventFileSchema);

/** Creates a company object (admin only; the backend answers 403 to members). */
export const createCompanyObject = (orgId: string, input: CreateObjectInput) =>
  request(`/organizations/${orgId}/objects`, InventoryObjectSchema, { method: 'POST', body: input });

/** Sets or replaces the object's photo (admin only). */
export const uploadObjectPhoto = (id: string, file: UploadFile) => upload(`/objects/${id}/photo`, file, InventoryObjectSchema);

const urlSchema = { safeParse: (v: unknown) => typeof (v as { url?: unknown } | null)?.url === 'string' ? { success: true as const, data: (v as { url: string }).url } : { success: false as const } };

/** Signed URL of an attachment; it expires after about 5 minutes. */
export const fileUrl = (fileId: string) => request<string>(`/files/${fileId}/url`, urlSchema);

/** Signed URL of the object's photo (404 when it has none); it expires after about 5 minutes. */
export const objectPhotoUrl = (id: string) => request<string>(`/objects/${id}/photo/url`, urlSchema);

/** Tells the backend that an NFC tag was written for this object (admin only). */
export const markCompanyNfcWritten = (id: string) => request(`/objects/${id}/nfc`, InventoryObjectSchema, { method: 'POST' });
