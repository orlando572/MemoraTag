import { z } from 'zod';

// Event types match the mobile app ('issue' is the real value, not 'incident').
export const RoleSchema = z.enum(['admin', 'member']);
export type Role = z.infer<typeof RoleSchema>;

export const InventoryStatusSchema = z.enum(['in_use', 'in_repair', 'retired']);
export type InventoryStatus = z.infer<typeof InventoryStatusSchema>;

export const EventTypeSchema = z.enum(['note', 'issue', 'maintenance', 'resolved', 'photo', 'document']);
export type EventType = z.infer<typeof EventTypeSchema>;

const iso = z.string().min(1);

export const OrganizationSchema = z.object({ id: z.string(), name: z.string(), created_at: iso, role: RoleSchema.optional() });
export type Organization = z.infer<typeof OrganizationSchema>;
export const UpdateOrganizationSchema = z.object({ name: z.string().trim().min(1).max(80) });
export type UpdateOrganizationInput = z.infer<typeof UpdateOrganizationSchema>;
export const CreateOrganizationSchema = z.object({ name: z.string().trim().min(1).max(120) });
export type CreateOrganizationInput = z.infer<typeof CreateOrganizationSchema>;

export const MemberSchema = z.object({ user_id: z.string(), email: z.string(), display_name: z.string().nullish(), role: RoleSchema });
export type Member = z.infer<typeof MemberSchema>;
export const AddMemberSchema = z.object({ email: z.string().trim().toLowerCase().pipe(z.email()), role: RoleSchema.default('member') });
export type AddMemberInput = z.infer<typeof AddMemberSchema>;
export const UpdateMemberRoleSchema = z.object({ role: RoleSchema });
export type UpdateMemberRoleInput = z.infer<typeof UpdateMemberRoleSchema>;

export const InventoryObjectSchema = z.object({
  id: z.string(),
  organization_id: z.string(),
  name: z.string(),
  description: z.string(),
  color: z.string(),
  internal_code: z.string().nullish(),
  category: z.string().nullish(),
  location: z.string().nullish(),
  assignee: z.string().nullish(),
  status: InventoryStatusSchema,
  created_at: iso,
  archived_at: iso.nullish(),
  nfc_written_at: z.string().nullable().optional(),
  // Set when the object has a photo; also changes on every replacement (cache key).
  photo_updated_at: z.string().nullable().optional(),
  // Short code printed in QR codes and written to NFC tags as `mtg://<short_code>`.
  short_code: z.string().nullable().optional(),
});
export type InventoryObject = z.infer<typeof InventoryObjectSchema>;

const optText = z.string().trim().max(200).nullish();
export const CreateObjectSchema = z.object({
  name: z.string().trim().min(1).max(200),
  description: z.string().max(2000).default(''),
  color: z.string().max(32).default('#DCEBEE'),
  internal_code: optText,
  category: optText,
  location: optText,
  assignee: optText,
  status: InventoryStatusSchema.default('in_use'),
});
export type CreateObjectInput = z.infer<typeof CreateObjectSchema>;
export const UpdateObjectSchema = z
  .object({
    name: z.string().trim().min(1).max(200),
    description: z.string().max(2000),
    color: z.string().max(32),
    internal_code: optText,
    category: optText,
    location: optText,
    assignee: optText,
  })
  .partial()
  .refine((v) => Object.keys(v).length > 0, 'empty update');
export type UpdateObjectInput = z.infer<typeof UpdateObjectSchema>;
export const ChangeStatusSchema = z.object({ status: InventoryStatusSchema });
export type ChangeStatusInput = z.infer<typeof ChangeStatusSchema>;

export const MAX_FILE_BYTES = 5 * 1024 * 1024;
export const PHOTO_MIME_TYPES = ['image/jpeg', 'image/png', 'image/webp'] as const;
export const DOCUMENT_MIME_TYPES = [
  'application/pdf',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  'application/vnd.ms-excel',
] as const;
export const ALLOWED_FILE_MIME_TYPES = [...PHOTO_MIME_TYPES, ...DOCUMENT_MIME_TYPES] as const;

export const EventFileKindSchema = z.enum(['photo', 'document']);
export type EventFileKind = z.infer<typeof EventFileKindSchema>;
export const EventFileSchema = z.object({
  id: z.string(),
  event_id: z.string(),
  kind: EventFileKindSchema,
  name: z.string(),
  mime: z.string(),
  size: z.number().int(),
  created_at: iso,
  created_by: z.string(),
});
export type EventFile = z.infer<typeof EventFileSchema>;

export const ObjectEventSchema = z.object({
  id: z.string(),
  object_id: z.string(),
  type: EventTypeSchema,
  title: z.string(),
  description: z.string(),
  event_date: iso.nullish(),
  created_at: iso,
  created_by: z.string(),
  created_by_email: z.string().nullable().optional(),
  // Display name of the author; null when the account has none (then the email is shown).
  created_by_name: z.string().nullish(),
  // Only incidents ('issue') can be resolved; null while open.
  resolved_at: iso.nullish(),
  resolved_by: z.string().nullish(),
  resolved_by_email: z.string().nullish(),
  resolved_by_name: z.string().nullish(),
  // Set when the event was changed after it was created («Editado»).
  edited_at: iso.nullish(),
  edited_by: z.string().nullish(),
  files: z.array(EventFileSchema).default([]),
});
export type ObjectEvent = z.infer<typeof ObjectEventSchema>;
// 'resolved' events are legacy: incidents are now closed with POST /events/:id/resolve.
export const CreatableEventTypeSchema = EventTypeSchema.exclude(['resolved']);
export const CreateEventSchema = z.object({
  type: CreatableEventTypeSchema.default('note'),
  title: z.string().trim().min(1).max(200),
  description: z.string().max(4000).default(''),
  event_date: iso.nullish(),
});
export type CreateEventInput = z.infer<typeof CreateEventSchema>;
/** Editable fields of an event (its author or an admin); at least one. The type cannot change. */
export const UpdateEventSchema = z
  .object({ title: z.string().trim().min(1).max(200).optional(), description: z.string().max(4000).optional(), event_date: iso.nullish() })
  .refine((v) => v.title !== undefined || v.description !== undefined || v.event_date !== undefined, 'Nothing to change');
export type UpdateEventInput = z.infer<typeof UpdateEventSchema>;

export const ObjectFiltersSchema = z.object({
  q: z.string().trim().optional(),
  status: InventoryStatusSchema.optional(),
  location: z.string().trim().optional(),
  category: z.string().trim().optional(),
  // Query-string flag: 'true' or '1' lists only archived objects.
  nfc: z.enum(['with', 'without']).optional(),
  archived: z.union([z.boolean(), z.string()]).transform((v) => v === true || v === 'true' || v === '1').optional(),
});
export type ObjectFilters = z.infer<typeof ObjectFiltersSchema>;

export const OrganizationSummarySchema = z.object({
  total: z.number().int(),
  by_status: z.record(InventoryStatusSchema, z.number().int()),
  open_incidents: z.number().int(),
  recent_events: z.array(ObjectEventSchema),
});
export type OrganizationSummary = z.infer<typeof OrganizationSummarySchema>;


// Short codes: 8 random base62 characters. `mtg://` + code is 14 bytes, the capacity
// of the smallest QR (21×21) at error correction M, so the code must never grow.
export const SHORT_CODE_LENGTH = 8;
export const SHORT_CODE_ALPHABET = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz';
export const SHORT_CODE_PATTERN = /^[0-9A-Za-z]{8}$/;
export const TAG_SCHEME = 'mtg://';
/** Content of a QR code or NFC tag for an object. */
export const tagUri = (shortCode: string) => `${TAG_SCHEME}${shortCode}`;

// Augmented view: one card per QR code in sight, looked up by id and/or short code.
export const MAX_CARDS = 20;
export const CardsRequestSchema = z
  .object({ ids: z.array(z.string()).default([]), codes: z.array(z.string()).default([]) })
  .refine((v) => v.ids.length + v.codes.length <= MAX_CARDS, `At most ${MAX_CARDS} objects`);
export type CardsRequest = z.infer<typeof CardsRequestSchema>;
/** Compact view of an object for the augmented view. */
export const ObjectCardSchema = z.object({
  id: z.string(),
  short_code: z.string().nullish(),
  name: z.string(),
  // Colour of the object (its avatar in the app), so the card looks like the object everywhere else.
  color: z.string().nullish(),
  organization_id: z.string(),
  organization_name: z.string().nullable(),
  status: InventoryStatusSchema,
  open_incidents: z.number().int(),
  last_maintenance_at: z.string().nullable(),
  photo_updated_at: z.string().nullable(),
  // Extra details for the focused card (only shown when present).
  internal_code: z.string().nullish(),
  category: z.string().nullish(),
  location: z.string().nullish(),
  assignee: z.string().nullish(),
  last_event: z.object({ type: EventTypeSchema, title: z.string(), date: z.string() }).nullish(),
});
export type ObjectCard = z.infer<typeof ObjectCardSchema>;

// Account of the signed-in user. The display name replaces the email wherever people see who did something.
export const DISPLAY_NAME_MAX = 60;
export const ProfileSchema = z.object({ id: z.string(), email: z.string(), display_name: z.string().nullable() });
export type Profile = z.infer<typeof ProfileSchema>;
export const UpdateProfileSchema = z.object({ display_name: z.string().trim().min(1).max(DISPLAY_NAME_MAX) });
export type UpdateProfileInput = z.infer<typeof UpdateProfileSchema>;
/** What to show for a person: their display name, or their email when they have none. */
export const personLabel = (person: { display_name?: string | null; email?: string | null }) => person.display_name?.trim() || person.email || '';
