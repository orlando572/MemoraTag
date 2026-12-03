import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { TOKEN_VERIFIER, USER_DIRECTORY, UserDirectory } from '../src/modules/identity/application/ports';

const fakeVerifier = {
  async verify(token: string) {
    const [id, email] = token.split(':');
    if (!id || !email) throw new Error('bad token');
    return { id, email };
  },
};
const ID = { admin: '00000000-0000-4000-8000-000000000001', member: '00000000-0000-4000-8000-000000000002', outsider: '00000000-0000-4000-8000-000000000003' } as const;
type Name = keyof typeof ID;
const as = (name: Name) => `Bearer ${ID[name]}:${name}@x.com`;

describe('Resolving and reopening incidents', () => {
  let app: INestApplication;
  let http: ReturnType<typeof request>;
  let orgId: string;
  let objectId: string;
  const addEvent = async (type: string, expected = 201) => (await http.post(`/objects/${objectId}/events`).set('Authorization', as('member')).send({ type, title: type }).expect(expected)).body;
  const openIncidents = async () => (await http.get(`/organizations/${orgId}/summary`).set('Authorization', as('member')).expect(200)).body.open_incidents;

  beforeAll(async () => {
    process.env.PERSISTENCE = 'memory';
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).overrideProvider(TOKEN_VERIFIER).useValue(fakeVerifier).compile();
    app = moduleRef.createNestApplication();
    await app.init();
    http = request(app.getHttpServer());
    const users = app.get<UserDirectory>(USER_DIRECTORY);
    for (const name of Object.keys(ID) as Name[]) await users.remember({ id: ID[name], email: `${name}@x.com` });
    orgId = (await http.post('/organizations').set('Authorization', as('admin')).send({ name: 'Acme' }).expect(201)).body.id;
    await http.post(`/organizations/${orgId}/members`).set('Authorization', as('admin')).send({ email: 'member@x.com' }).expect(201);
    objectId = (await http.post(`/organizations/${orgId}/objects`).set('Authorization', as('admin')).send({ name: 'Drill' }).expect(201)).body.id;
  });
  afterAll(() => app.close());

  it('no longer accepts new "resolved" events', async () => {
    await addEvent('resolved', 400);
  });

  it('resolves and reopens an incident and keeps the counter exact', async () => {
    const issue = await addEvent('issue');
    await addEvent('issue');
    expect(await openIncidents()).toBe(2);
    await http.post(`/events/${issue.id}/resolve`).set('Authorization', as('outsider')).expect(404);
    const resolved = (await http.post(`/events/${issue.id}/resolve`).set('Authorization', as('member')).expect(200)).body;
    expect(resolved).toMatchObject({ id: issue.id, resolved_by_email: 'member@x.com' });
    expect(resolved.resolved_at).toBeTruthy();
    expect(await openIncidents()).toBe(1);
    const listed = (await http.get(`/objects/${objectId}/events`).set('Authorization', as('admin')).expect(200)).body.find((e: { id: string }) => e.id === issue.id);
    expect(listed.resolved_by_email).toBe('member@x.com');
    const reopened = (await http.post(`/events/${issue.id}/reopen`).set('Authorization', as('admin')).expect(200)).body;
    expect(reopened.resolved_at).toBeNull();
    expect(await openIncidents()).toBe(2);
  });

  it('rejects non-incidents (400), unknown ids (404) and archived objects (409)', async () => {
    const note = await addEvent('note');
    await http.post(`/events/${note.id}/resolve`).set('Authorization', as('member')).expect(400);
    await http.post('/events/00000000-0000-4000-8000-0000000000ff/resolve').set('Authorization', as('member')).expect(404);
    await http.post('/events/not-a-uuid/reopen').set('Authorization', as('member')).expect(404);
    const issue = await addEvent('issue');
    await http.post(`/objects/${objectId}/archive`).set('Authorization', as('admin')).expect(200);
    await http.post(`/events/${issue.id}/resolve`).set('Authorization', as('member')).expect(409);
    await http.post(`/events/${issue.id}/reopen`).set('Authorization', as('member')).expect(409);
  });
});
