import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { TOKEN_VERIFIER } from '../src/modules/identity/application/ports';

const fakeVerifier = {
  async verify(token: string) {
    const [id, email] = token.split(':');
    if (!id || !email) throw new Error('bad token');
    return { id, email };
  },
};
const ID = { admin: '00000000-0000-4000-8000-000000000021', member: '00000000-0000-4000-8000-000000000022', other: '00000000-0000-4000-8000-000000000023', outsider: '00000000-0000-4000-8000-000000000024' } as const;
type Name = keyof typeof ID;
const as = (name: Name) => `Bearer ${ID[name]}:${name}@x.com`;

describe('Edit and delete company events', () => {
  let app: INestApplication;
  let http: ReturnType<typeof request>;
  let obj: string;
  const addEvent = async (who: Name, title: string) => (await http.post(`/objects/${obj}/events`).set('Authorization', as(who)).send({ type: 'note', title }).expect(201)).body.id as string;

  beforeAll(async () => {
    process.env.PERSISTENCE = 'memory';
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).overrideProvider(TOKEN_VERIFIER).useValue(fakeVerifier).compile();
    app = moduleRef.createNestApplication();
    await app.init();
    http = request(app.getHttpServer());
    for (const name of Object.keys(ID) as Name[]) await http.get('/me').set('Authorization', as(name)).expect(200);
    const org = (await http.post('/organizations').set('Authorization', as('admin')).send({ name: 'Acme' }).expect(201)).body.id;
    for (const email of ['member@x.com', 'other@x.com']) await http.post(`/organizations/${org}/members`).set('Authorization', as('admin')).send({ email }).expect(201);
    obj = (await http.post(`/organizations/${org}/objects`).set('Authorization', as('admin')).send({ name: 'Drill' }).expect(201)).body.id;
  });
  afterAll(() => app.close());

  it('lets the author edit their event and marks it as edited', async () => {
    const id = await addEvent('member', 'Nota');
    const body = (await http.patch(`/events/${id}`).set('Authorization', as('member')).send({ title: '  Nota corregida ', description: 'Detalle' }).expect(200)).body;
    expect(body).toMatchObject({ title: 'Nota corregida', description: 'Detalle', edited_by: ID.member });
    expect(body.edited_at).toBeTruthy();
    expect((await http.get(`/objects/${obj}/events`).set('Authorization', as('admin')).expect(200)).body.find((e: { id: string }) => e.id === id).title).toBe('Nota corregida');
  });

  it('lets an admin edit any event but not other members, and validates the input', async () => {
    const id = await addEvent('member', 'Nota del miembro');
    await http.patch(`/events/${id}`).set('Authorization', as('other')).send({ title: 'x' }).expect(403);
    await http.patch(`/events/${id}`).set('Authorization', as('outsider')).send({ title: 'x' }).expect(404);
    await http.patch(`/events/${id}`).set('Authorization', as('admin')).send({ title: 'Revisada por admin' }).expect(200);
    await http.patch(`/events/${id}`).set('Authorization', as('admin')).send({}).expect(400);
    await http.patch(`/events/${id}`).set('Authorization', as('admin')).send({ title: '   ' }).expect(400);
  });

  it('lets only admins delete, and the event disappears', async () => {
    const id = await addEvent('member', 'Para borrar');
    await http.delete(`/events/${id}`).set('Authorization', as('member')).expect(403);
    await http.delete(`/events/${id}`).set('Authorization', as('admin')).expect(204);
    const events = (await http.get(`/objects/${obj}/events`).set('Authorization', as('admin')).expect(200)).body;
    expect(events.some((e: { id: string }) => e.id === id)).toBe(false);
    await http.delete(`/events/${id}`).set('Authorization', as('admin')).expect(404);
    await http.patch(`/events/${id}`).set('Authorization', as('admin')).send({ title: 'x' }).expect(404);
  });

  it('blocks changes on archived objects', async () => {
    const id = await addEvent('admin', 'Antes de archivar');
    await http.post(`/objects/${obj}/archive`).set('Authorization', as('admin')).expect(200);
    await http.patch(`/events/${id}`).set('Authorization', as('admin')).send({ title: 'x' }).expect(409);
    await http.delete(`/events/${id}`).set('Authorization', as('admin')).expect(409);
  });
});
