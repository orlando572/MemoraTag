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
const ADMIN = '00000000-0000-4000-8000-000000000011';
const MEMBER = '00000000-0000-4000-8000-000000000012';
const as = (id: string, name: string) => `Bearer ${id}:${name}@x.com`;

describe('Display names', () => {
  let app: INestApplication;
  let http: ReturnType<typeof request>;

  beforeAll(async () => {
    process.env.PERSISTENCE = 'memory';
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).overrideProvider(TOKEN_VERIFIER).useValue(fakeVerifier).compile();
    app = moduleRef.createNestApplication();
    await app.init();
    http = request(app.getHttpServer());
  });
  afterAll(() => app.close());

  it('reads and changes the name of the signed-in account, validating it', async () => {
    expect((await http.get('/me').set('Authorization', as(ADMIN, 'admin')).expect(200)).body).toEqual({ id: ADMIN, email: 'admin@x.com', display_name: null });
    expect((await http.patch('/me').set('Authorization', as(ADMIN, 'admin')).send({ display_name: '  Ana Torres ' }).expect(200)).body.display_name).toBe('Ana Torres');
    expect((await http.get('/me').set('Authorization', as(ADMIN, 'admin')).expect(200)).body.display_name).toBe('Ana Torres');
    await http.patch('/me').set('Authorization', as(ADMIN, 'admin')).send({ display_name: '   ' }).expect(400);
    await http.patch('/me').set('Authorization', as(ADMIN, 'admin')).send({ display_name: 'x'.repeat(61) }).expect(400);
    await http.get('/me').expect(401);
  });

  it('shows the name in members and as author of events, and null when there is none', async () => {
    await http.get('/me').set('Authorization', as(MEMBER, 'member')).expect(200);
    const org = (await http.post('/organizations').set('Authorization', as(ADMIN, 'admin')).send({ name: 'Acme' }).expect(201)).body.id;
    await http.post(`/organizations/${org}/members`).set('Authorization', as(ADMIN, 'admin')).send({ email: 'member@x.com' }).expect(201);
    const members = (await http.get(`/organizations/${org}/members`).set('Authorization', as(ADMIN, 'admin')).expect(200)).body;
    expect(members).toEqual(expect.arrayContaining([
      expect.objectContaining({ email: 'admin@x.com', display_name: 'Ana Torres' }),
      expect.objectContaining({ email: 'member@x.com', display_name: null }),
    ]));
    const obj = (await http.post(`/organizations/${org}/objects`).set('Authorization', as(ADMIN, 'admin')).send({ name: 'Drill' }).expect(201)).body.id;
    const issue = (await http.post(`/objects/${obj}/events`).set('Authorization', as(ADMIN, 'admin')).send({ type: 'issue', title: 'Broken' }).expect(201)).body.id;
    const resolved = (await http.post(`/events/${issue}/resolve`).set('Authorization', as(MEMBER, 'member')).expect(200)).body;
    expect(resolved).toMatchObject({ created_by_name: 'Ana Torres', resolved_by_email: 'member@x.com', resolved_by_name: null });
  });
});
