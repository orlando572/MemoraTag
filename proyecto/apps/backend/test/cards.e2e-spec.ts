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

describe('POST /objects/cards', () => {
  let app: INestApplication;
  let http: ReturnType<typeof request>;
  let mine: string;
  let foreign: string;
  let archived: string;
  let mineCode: string;
  let foreignCode: string;
  const cards = (who: Name, body: unknown) => http.post('/objects/cards').set('Authorization', as(who)).send(body as object);

  beforeAll(async () => {
    process.env.PERSISTENCE = 'memory';
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).overrideProvider(TOKEN_VERIFIER).useValue(fakeVerifier).compile();
    app = moduleRef.createNestApplication();
    await app.init();
    http = request(app.getHttpServer());
    const users = app.get<UserDirectory>(USER_DIRECTORY);
    for (const name of Object.keys(ID) as Name[]) await users.remember({ id: ID[name], email: `${name}@x.com` });
    const org = (await http.post('/organizations').set('Authorization', as('admin')).send({ name: 'Acme' }).expect(201)).body.id;
    await http.post(`/organizations/${org}/members`).set('Authorization', as('admin')).send({ email: 'member@x.com' }).expect(201);
    const other = (await http.post('/organizations').set('Authorization', as('outsider')).send({ name: 'Other' }).expect(201)).body.id;
    const create = async (who: Name, orgId: string, name: string) => (await http.post(`/organizations/${orgId}/objects`).set('Authorization', as(who)).send({ name }).expect(201)).body;
    ({ id: mine, short_code: mineCode } = await create('admin', org, 'Drill'));
    archived = (await create('admin', org, 'Old')).id;
    ({ id: foreign, short_code: foreignCode } = await create('outsider', other, 'Theirs'));
    await http.post(`/objects/${archived}/archive`).set('Authorization', as('admin')).expect(200);
    await http.post(`/objects/${mine}/events`).set('Authorization', as('member')).send({ type: 'issue', title: 'Broken' }).expect(201);
  });
  afterAll(() => app.close());

  it('returns cards of the member organizations and silently omits foreign, archived and unknown ids', async () => {
    const body = (await cards('member', { ids: [mine, foreign, archived, '00000000-0000-4000-8000-0000000000ff', 'qr-junk'] }).expect(200)).body;
    expect(body).toEqual([expect.objectContaining({ id: mine, name: 'Drill', organization_name: 'Acme', status: 'in_use', open_incidents: 1, last_maintenance_at: null })]);
    expect((await cards('outsider', { ids: [mine] }).expect(200)).body).toEqual([]);
  });

  it('finds cards by short code as well', async () => {
    const body = (await cards('member', { codes: [mineCode, foreignCode, 'nope'] }).expect(200)).body;
    expect(body).toEqual([expect.objectContaining({ id: mine, short_code: mineCode })]);
  });

  it('accepts at most 20 ids and codes in total and requires authentication', async () => {
    await cards('member', { ids: Array.from({ length: 21 }, () => mine) }).expect(400);
    await cards('member', { ids: Array.from({ length: 10 }, () => mine), codes: Array.from({ length: 11 }, () => mineCode) }).expect(400);
    await cards('member', { ids: 'x' }).expect(400);
    expect((await cards('member', {}).expect(200)).body).toEqual([]);
    await http.post('/objects/cards').send({ ids: [mine] }).expect(401);
  });
});

describe('GET /objects/by-code/:code', () => {
  let app: INestApplication;
  let http: ReturnType<typeof request>;

  beforeAll(async () => {
    process.env.PERSISTENCE = 'memory';
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).overrideProvider(TOKEN_VERIFIER).useValue(fakeVerifier).compile();
    app = moduleRef.createNestApplication();
    await app.init();
    http = request(app.getHttpServer());
    const users = app.get<UserDirectory>(USER_DIRECTORY);
    for (const name of Object.keys(ID) as Name[]) await users.remember({ id: ID[name], email: `${name}@x.com` });
  });
  afterAll(() => app.close());

  it('returns the object to members and 404 to everyone else', async () => {
    const org = (await http.post('/organizations').set('Authorization', as('admin')).send({ name: 'Acme' }).expect(201)).body.id;
    const obj = (await http.post(`/organizations/${org}/objects`).set('Authorization', as('admin')).send({ name: 'Drill' }).expect(201)).body;
    expect(obj.short_code).toMatch(/^[0-9A-Za-z]{8}$/);
    expect((await http.get(`/objects/by-code/${obj.short_code}`).set('Authorization', as('admin')).expect(200)).body.id).toBe(obj.id);
    await http.get(`/objects/by-code/${obj.short_code}`).set('Authorization', as('outsider')).expect(404);
    await http.get('/objects/by-code/ZZZZZZZZ').set('Authorization', as('admin')).expect(404);
    await http.get('/objects/by-code/bad').set('Authorization', as('admin')).expect(404);
  });
});
