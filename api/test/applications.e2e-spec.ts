import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { getConnectionToken, getModelToken } from '@nestjs/mongoose';
import type { Connection, Model } from 'mongoose';
import request from 'supertest';
import type { App } from 'supertest/types.js';
import { Application } from '../src/applications/application.schema.js';

type Item = { company: string };
const companies = (items: Item[]) => items.map((item) => item.company);

describe('Applications (e2e)', () => {
  let app: INestApplication<App>;
  let applications: Model<Application>;
  const api = () => request(app.getHttpServer());
  const create = (body: Record<string, unknown>) => api().post('/applications').send(body).expect(201);

  beforeAll(async () => {
    // A throwaway database just for this file. It is dropped in afterAll.
    process.env.MONGODB_DB_NAME = `jobtracker_test_${Date.now()}`;
    // Import after setting the variable, so the app picks it up.
    const { AppModule } = await import('../src/app.module.js');
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = moduleRef.createNestApplication();
    await app.init();
    applications = app.get<Model<Application>>(getModelToken(Application.name));
  });

  // Every test starts from an empty collection, so no test depends on another.
  beforeEach(async () => {
    await applications.deleteMany({});
  });

  afterAll(async () => {
    if (!app) return; // startup failed: nothing to clean up
    const connection = app.get<Connection>(getConnectionToken());
    // Safety check: only ever drop a test database.
    if (connection.db?.databaseName.startsWith('jobtracker_test_')) {
      await connection.dropDatabase();
    }
    await app.close();
  });

  describe('POST /applications', () => {
    it('creates an application (201), with status "applied" by default', async () => {
      const res = await create({ company: 'Acme', role: 'Full Stack Developer', jobUrl: 'https://example.com/jobs/1' });
      expect(res.body).toMatchObject({ company: 'Acme', role: 'Full Stack Developer', status: 'applied' });
      expect(res.body.id).toMatch(/^[a-f\d]{24}$/);
      expect(res.body._id).toBeUndefined();
    });

    it('accepts a date or a full ISO date-time', async () => {
      const res = await create({ company: 'D Co', role: 'Dev', appliedAt: '2026-12-11', followUpAt: '2026-12-18T09:30:00+05:00' });
      expect(res.body.appliedAt).toBe('2026-12-11T00:00:00.000Z');
      expect(res.body.followUpAt).toBe('2026-12-18T04:30:00.000Z');
    });

    it('rejects bad input with 400 and a message per field', async () => {
      const res = await api()
        .post('/applications')
        .send({ role: '', status: 'hired', jobUrl: 'not-a-url', salary: 1 })
        .expect(400);
      const messages = (res.body.message as string[]).join(' | ');
      for (const field of ['company', 'role', 'status', 'jobUrl', 'salary']) {
        expect(messages).toContain(field);
      }
    });

    it.each([null, true, 0, '2026-02-30', 'tomorrow'])(
      'rejects appliedAt = %j with 400 and stores nothing',
      async (appliedAt) => {
        await api().post('/applications').send({ company: 'E Co', role: 'Dev', appliedAt }).expect(400);
        expect(await applications.countDocuments()).toBe(0);
      },
    );
  });

  describe('GET /applications', () => {
    it('returns an empty list with no next page', async () => {
      const res = await api().get('/applications').expect(200);
      expect(res.body).toEqual({ items: [], nextCursor: null });
    });

    it('lists newest first and pages with a cursor until the last page', async () => {
      for (const company of ['A', 'B', 'C']) await create({ company, role: 'Dev' });

      const first = await api().get('/applications?limit=2').expect(200);
      expect(companies(first.body.items)).toEqual(['C', 'B']);
      expect(first.body.nextCursor).toMatch(/^[a-f\d]{24}$/);

      const last = await api().get(`/applications?limit=2&cursor=${first.body.nextCursor}`).expect(200);
      expect(companies(last.body.items)).toEqual(['A']);
      expect(last.body.nextCursor).toBeNull();
    });

    it('gives no next page when the last page is exactly full', async () => {
      for (const company of ['A', 'B']) await create({ company, role: 'Dev' });
      const res = await api().get('/applications?limit=2').expect(200);
      expect(res.body.items).toHaveLength(2);
      expect(res.body.nextCursor).toBeNull();
    });

    it('returns 20 per page by default', async () => {
      await applications.insertMany(Array.from({ length: 21 }, (_, i) => ({ company: `Co ${i}`, role: 'Dev' })));
      const res = await api().get('/applications').expect(200);
      expect(res.body.items).toHaveLength(20);
      expect(res.body.nextCursor).not.toBeNull();
    });

    it('filters by status', async () => {
      await create({ company: 'Applied Co', role: 'Dev' });
      await create({ company: 'Saved Co', role: 'Dev', status: 'saved' });
      const res = await api().get('/applications?status=saved').expect(200);
      expect(companies(res.body.items)).toEqual(['Saved Co']);
    });

    it.each(['limit=0', 'limit=101', 'limit=abc', 'status=hired', 'cursor=bad'])(
      'rejects ?%s with 400',
      async (query) => {
        await api().get(`/applications?${query}`).expect(400);
      },
    );
  });

  describe('GET, PATCH and DELETE /applications/:id', () => {
    it('gets, updates and deletes one application', async () => {
      const { body } = await create({ company: 'C Ltd', role: 'Shopify Developer' });

      await api().get(`/applications/${body.id}`).expect(200);

      const updated = await api().patch(`/applications/${body.id}`).send({ status: 'interviewing' }).expect(200);
      expect(updated.body).toMatchObject({ id: body.id, company: 'C Ltd', status: 'interviewing' });

      await api().delete(`/applications/${body.id}`).expect(204);
      await api().get(`/applications/${body.id}`).expect(404);
      await api().delete(`/applications/${body.id}`).expect(404);
    });

    it('clears an optional field when it is sent as null', async () => {
      const { body } = await create({ company: 'F Co', role: 'Dev', location: 'Lahore', followUpAt: '2026-12-20' });
      const res = await api()
        .patch(`/applications/${body.id}`)
        .send({ location: null, followUpAt: null })
        .expect(200);
      expect(res.body).toMatchObject({ company: 'F Co', role: 'Dev' });
      expect(res.body.location).toBeUndefined();
      expect(res.body.followUpAt).toBeUndefined();
    });

    it('rejects bad updates with 400', async () => {
      const { body } = await create({ company: 'G Co', role: 'Dev' });
      const empty = await api().patch(`/applications/${body.id}`).send({}).expect(400);
      expect(String(empty.body.message)).toContain('Nothing to update');
      await api().patch(`/applications/${body.id}`).send({ status: 'hired' }).expect(400);
      await api().patch(`/applications/${body.id}`).send({ salary: 1 }).expect(400);
      await api().patch(`/applications/${body.id}`).send({ company: null }).expect(400);
    });

    it('answers 400 for a malformed id and 404 for an unknown one', async () => {
      await api().get('/applications/not-an-id').expect(400);
      const unknown = '0123456789abcdef01234567';
      await api().get(`/applications/${unknown}`).expect(404);
      await api().patch(`/applications/${unknown}`).send({ status: 'offer' }).expect(404);
      await api().delete(`/applications/${unknown}`).expect(404);
    });
  });
});
