import { MemoryObjectRepository } from '../adapters/out/memory/memory-object.repository';
import { objectsToCsv } from '../domain/csv';
import { ObjectsService } from './objects.service';

const admin = { id: 'u-admin', email: 'a@x.com' };
const member = { id: 'u-member', email: 'm@x.com' };
const outsider = { id: 'u-out', email: 'o@x.com' };
const roles: Record<string, 'admin' | 'member'> = { 'u-admin': 'admin', 'u-member': 'member' };
const memberships = {
  getRole: async (_org: string, userId: string) => roles[userId] ?? null,
  listForUser: async (userId: string) => (roles[userId] ? [{ id: 'org', name: 'Acme' }] : []),
};

function setup() {
  return new ObjectsService(new MemoryObjectRepository(), memberships);
}
const input = { name: 'Laptop', description: '', color: '#fff', status: 'in_use' as const };

describe('ObjectsService', () => {
  it('lets only admins create, edit and archive', async () => {
    const s = setup();
    await expect(s.create(member, 'org', input)).rejects.toThrow('Admin');
    const obj = await s.create(admin, 'org', input);
    await expect(s.update(member, obj.id, { name: 'x' })).rejects.toThrow('Admin');
    await expect(s.archive(member, obj.id)).rejects.toThrow('Admin');
    expect((await s.archive(admin, obj.id)).archived_at).toBeTruthy();
    expect(await s.list(admin, 'org', {})).toHaveLength(0);
  });

  it('deletes only archived objects, only for admins, and hides them afterwards', async () => {
    const s = setup();
    const obj = await s.create(admin, 'org', input);
    await expect(s.remove(admin, obj.id)).rejects.toThrow('Archive');
    await s.archive(admin, obj.id);
    await expect(s.remove(member, obj.id)).rejects.toThrow('Admin');
    await expect(s.remove(outsider, obj.id)).rejects.toThrow('not found');
    await s.remove(admin, obj.id);
    await expect(s.get(admin, obj.id)).rejects.toThrow('not found');
    expect(await s.list(admin, 'org', { archived: true })).toHaveLength(0);
    await expect(s.remove(admin, obj.id)).rejects.toThrow('not found');
  });

  it('lets members change status and record events', async () => {
    const s = setup();
    const obj = await s.create(admin, 'org', input);
    expect((await s.changeStatus(member, obj.id, 'in_repair')).status).toBe('in_repair');
    const ev = await s.addEvent(member, obj.id, { type: 'issue', title: 'Broken', description: '' });
    expect(ev.created_by).toBe(member.id);
    expect(await s.listEvents(member, obj.id)).toHaveLength(1);
  });

  it('hides objects from non-members and archived objects reject changes', async () => {
    const s = setup();
    const obj = await s.create(admin, 'org', input);
    await expect(s.get(outsider, obj.id)).rejects.toThrow('not found');
    await expect(s.list(outsider, 'org', {})).rejects.toThrow('Not a member');
    await s.archive(admin, obj.id);
    await expect(s.changeStatus(admin, obj.id, 'retired')).rejects.toThrow('archived');
  });

  it('filters by text, status, location and category', async () => {
    const s = setup();
    await s.create(admin, 'org', { ...input, name: 'Drill', internal_code: 'TL-001', location: 'Warehouse A', category: 'Tools' });
    const van = await s.create(admin, 'org', { ...input, name: 'Van', internal_code: 'VH-9', location: 'Yard', category: 'Vehicles' });
    await s.changeStatus(admin, van.id, 'in_repair');
    expect(await s.list(admin, 'org', { q: 'tl-0' })).toHaveLength(1);
    expect(await s.list(admin, 'org', { q: 'yard' })).toHaveLength(1);
    expect(await s.list(admin, 'org', { status: 'in_repair' })).toHaveLength(1);
    expect(await s.list(admin, 'org', { location: 'ware' })).toHaveLength(1);
    expect(await s.list(admin, 'org', { category: 'vehicles' })).toHaveLength(1);
  });

  it('counts only unresolved incidents in the summary; legacy resolved events close nothing', async () => {
    const repo = new MemoryObjectRepository();
    const s = new ObjectsService(repo, memberships);
    const obj = await s.create(admin, 'org', input);
    const a = await s.addEvent(member, obj.id, { type: 'issue', title: 'a', description: '' });
    await s.addEvent(member, obj.id, { type: 'issue', title: 'b', description: '' });
    // Legacy event created before this increment (the API no longer accepts the type).
    await repo.addEvent({ ...a, id: 'legacy', type: 'resolved', title: 'c' });
    expect((await s.summary(member, 'org')).open_incidents).toBe(2);
    await s.resolveEvent(member, a.id);
    const sum = await s.summary(member, 'org');
    expect(sum).toMatchObject({ total: 1, open_incidents: 1, by_status: { in_use: 1, in_repair: 0, retired: 0 } });
    expect(sum.recent_events).toHaveLength(3);
    await s.archive(admin, obj.id);
    expect((await s.summary(member, 'org')).open_incidents).toBe(0);
  });
});

/** Directory where the member has a display name and the admin has none (falls back to the email). */
const directory = () => ({
  remember: async () => undefined,
  findByEmail: async () => null,
  findByIds: async (ids: string[]) => [{ ...admin, display_name: null }, { ...member, display_name: 'Marta' }].filter((u) => ids.includes(u.id)),
  setDisplayName: async () => null,
});

describe('ObjectsService resolve and reopen incidents', () => {
  it('lets admins and members resolve and reopen incidents, idempotently, with who and when', async () => {
    const users = directory();
    const s = new ObjectsService(new MemoryObjectRepository(), memberships, undefined, users);
    const obj = await s.create(admin, 'org', input);
    const issue = await s.addEvent(admin, obj.id, { type: 'issue', title: 'Broken', description: '' });
    expect(issue.resolved_at).toBeNull();
    const resolved = await s.resolveEvent(member, issue.id);
    expect(resolved).toMatchObject({ resolved_by: member.id, resolved_by_email: 'm@x.com', resolved_by_name: 'Marta', created_by_email: 'a@x.com', created_by_name: null });
    expect(resolved.resolved_at).toBeTruthy();
    expect((await s.resolveEvent(admin, issue.id)).resolved_by).toBe(member.id);
    expect((await s.listEvents(admin, obj.id))[0].resolved_by_email).toBe('m@x.com');
    const reopened = await s.reopenEvent(admin, issue.id);
    expect(reopened).toMatchObject({ resolved_at: null, resolved_by: null, resolved_by_email: null });
    expect((await s.reopenEvent(admin, issue.id)).resolved_at).toBeNull();
  });

  it('rejects other event types, outsiders, unknown events and archived objects', async () => {
    const s = setup();
    const obj = await s.create(admin, 'org', input);
    const note = await s.addEvent(member, obj.id, { type: 'note', title: 'n', description: '' });
    const issue = await s.addEvent(member, obj.id, { type: 'issue', title: 'i', description: '' });
    await expect(s.resolveEvent(member, note.id)).rejects.toThrow('Only incidents');
    await expect(s.reopenEvent(member, note.id)).rejects.toThrow('Only incidents');
    await expect(s.resolveEvent(outsider, issue.id)).rejects.toThrow('not found');
    await expect(s.resolveEvent(member, 'missing')).rejects.toThrow('not found');
    await s.archive(admin, obj.id);
    await expect(s.resolveEvent(member, issue.id)).rejects.toThrow('archived');
    await expect(s.reopenEvent(member, issue.id)).rejects.toThrow('archived');
  });
});

describe('ObjectsService archive, restore and authors', () => {
  it('lists archived objects only on request and restores them (admin only, idempotent)', async () => {
    const s = setup();
    const obj = await s.create(admin, 'org', input);
    await s.create(admin, 'org', { ...input, name: 'Other' });
    await s.archive(admin, obj.id);
    expect(await s.list(member, 'org', {})).toHaveLength(1);
    expect((await s.list(member, 'org', { archived: true })).map((o) => o.id)).toEqual([obj.id]);
    await expect(s.restore(member, obj.id)).rejects.toThrow('Admin');
    await expect(s.restore(outsider, obj.id)).rejects.toThrow('not found');
    expect((await s.restore(admin, obj.id)).archived_at).toBeNull();
    expect((await s.restore(admin, obj.id)).archived_at).toBeNull();
    expect(await s.list(admin, 'org', {})).toHaveLength(2);
    expect(await s.list(admin, 'org', { archived: true })).toHaveLength(0);
  });

  it('adds the author email and display name to events and to the summary', async () => {
    const users = directory();
    const s = new ObjectsService(new MemoryObjectRepository(), memberships, undefined, users);
    const obj = await s.create(admin, 'org', input);
    await s.addEvent(member, obj.id, { type: 'note', title: 'n', description: '' });
    expect((await s.listEvents(admin, obj.id))[0]).toMatchObject({ created_by_email: 'm@x.com', created_by_name: 'Marta' });
    expect((await s.summary(admin, 'org')).recent_events[0].created_by_email).toBe('m@x.com');
  });
});

describe('ObjectsService NFC', () => {
  it('lets only admins mark NFC, hides objects from outsiders and blocks archived ones', async () => {
    const s = setup();
    const obj = await s.create(admin, 'org', input);
    await expect(s.markNfc(member, obj.id)).rejects.toThrow('Admin');
    await expect(s.markNfc(outsider, obj.id)).rejects.toThrow('not found');
    expect((await s.markNfc(admin, obj.id)).nfc_written_at).toBeTruthy();
    await s.archive(admin, obj.id);
    await expect(s.markNfc(admin, obj.id)).rejects.toThrow('archived');
  });

  it('filters by NFC together with other filters and archived', async () => {
    const s = setup();
    const a = await s.create(admin, 'org', { ...input, name: 'A', location: 'L1' });
    await s.create(admin, 'org', { ...input, name: 'B', location: 'L1' });
    const c = await s.create(admin, 'org', { ...input, name: 'C', location: 'L2' });
    await s.markNfc(admin, a.id);
    await s.markNfc(admin, c.id);
    const names = async (f: object) => (await s.list(admin, 'org', f)).map((o) => o.name);
    expect(await names({ nfc: 'with' })).toEqual(['A', 'C']);
    expect(await names({ nfc: 'without' })).toEqual(['B']);
    expect(await names({ nfc: 'with', location: 'L2' })).toEqual(['C']);
    await s.archive(admin, c.id);
    expect(await names({ nfc: 'with', archived: true })).toEqual(['C']);
    expect(await names({ nfc: 'with' })).toEqual(['A']);
  });
});

describe('objectsToCsv', () => {
  it('escapes quotes and neutralizes formulas', () => {
    const csv = objectsToCsv([{ id: '1', organization_id: 'o', name: '=cmd', description: 'say "hi", ok', color: '', status: 'in_use', created_at: 't' }]);
    expect(csv.split('\r\n')[1]).toContain("'=cmd");
    expect(csv).toContain('"say ""hi"", ok"');
  });
});

describe('ObjectsService cards', () => {
  it('returns active objects of the user organizations with exact counters, omitting the rest', async () => {
    const repo = new MemoryObjectRepository();
    const s = new ObjectsService(repo, memberships);
    const drill = await s.create(admin, 'org', input);
    const archived = await s.create(admin, 'org', { ...input, name: 'Old' });
    await s.archive(admin, archived.id);
    await repo.create({ ...input, id: '11111111-1111-4111-8111-111111111111', organization_id: 'other', created_at: 't', archived_at: null });
    const a = await s.addEvent(member, drill.id, { type: 'issue', title: 'a', description: '' });
    await s.addEvent(member, drill.id, { type: 'issue', title: 'b', description: '' });
    await s.resolveEvent(member, a.id);
    await s.addEvent(member, drill.id, { type: 'maintenance', title: 'm1', description: '', event_date: '2026-10-01T12:00:00.000Z' });
    await s.addEvent(member, drill.id, { type: 'maintenance', title: 'm2', description: '', event_date: '2026-11-01T12:00:00.000Z' });
    const cards = await s.cards(member, { ids: [drill.id.toUpperCase(), archived.id, '11111111-1111-4111-8111-111111111111', 'not-an-id', drill.id], codes: [] });
    expect(cards).toEqual([{
      id: drill.id, short_code: drill.short_code, name: 'Laptop', color: '#fff', organization_id: 'org', organization_name: 'Acme', status: 'in_use', open_incidents: 1,
      last_maintenance_at: '2026-11-01T12:00:00.000Z', photo_updated_at: null,
      internal_code: null, category: null, location: null, assignee: null,
      // The incidents were created today, after the dated maintenances: the latest event is one of them.
      last_event: expect.objectContaining({ type: 'issue' }),
    }]);
    expect(await s.cards(outsider, { ids: [drill.id], codes: [] })).toEqual([]);
    expect(await s.cards(member, { ids: [], codes: [] })).toEqual([]);
  });

  it('finds cards by short code too, ignoring malformed codes and those of other organizations', async () => {
    const repo = new MemoryObjectRepository();
    const s = new ObjectsService(repo, memberships);
    const drill = await s.create(admin, 'org', input);
    const saw = await s.create(admin, 'org', { ...input, name: 'Saw' });
    await repo.create({ ...input, id: '11111111-1111-4111-8111-111111111111', organization_id: 'other', created_at: 't', archived_at: null, short_code: 'Zz000000' });
    const cards = await s.cards(member, { ids: [saw.id], codes: [drill.short_code!, 'Zz000000', 'mtg://xx', drill.short_code!] });
    expect(cards.map((c) => c.name).sort()).toEqual(['Laptop', 'Saw']);
  });
});

describe('ObjectsService short codes', () => {
  it('gives each new object an 8-character base62 code', async () => {
    const s = setup();
    const codes = new Set<string>();
    for (let i = 0; i < 50; i++) codes.add((await s.create(admin, 'org', input)).short_code!);
    expect(codes.size).toBe(50);
    for (const code of codes) expect(code).toMatch(/^[0-9A-Za-z]{8}$/);
  });

  it('draws another code when the first one is taken, and gives up after five attempts', async () => {
    const drawn = ['AAAAAAAA', 'AAAAAAAA', 'BBBBBBBB'];
    const s = new ObjectsService(new MemoryObjectRepository(), memberships, undefined, undefined, () => drawn.shift() ?? 'AAAAAAAA');
    expect((await s.create(admin, 'org', input)).short_code).toBe('AAAAAAAA');
    expect((await s.create(admin, 'org', input)).short_code).toBe('BBBBBBBB');
    await expect(s.create(admin, 'org', input)).rejects.toThrow('AAAAAAAA');
  });

  it('finds an object by code only for members of its organization', async () => {
    const s = setup();
    const obj = await s.create(admin, 'org', input);
    expect((await s.getByCode(member, obj.short_code!)).id).toBe(obj.id);
    await expect(s.getByCode(outsider, obj.short_code!)).rejects.toThrow('not found');
    await expect(s.getByCode(member, 'ZZZZZZZZ')).rejects.toThrow('not found');
    await expect(s.getByCode(member, 'bad')).rejects.toThrow('not found');
  });
});
