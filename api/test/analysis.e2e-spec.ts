import type { INestApplication } from '@nestjs/common';
import { Logger } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { getConnectionToken, getModelToken } from '@nestjs/mongoose';
import type { Connection, Model } from 'mongoose';
import request from 'supertest';
import type { App } from 'supertest/types.js';
import { GeminiJobAnalyzer } from '../src/analysis/gemini-job-analyzer.js';
import { JOB_ANALYZER } from '../src/analysis/job-analyzer.js';
import { Application } from '../src/applications/application.schema.js';

// The fake SDK: the only model client in these tests. No real key, no network.
const fakeSdk = { models: { generateContent: vi.fn() } };

const JOB = 'Senior React developer. Required: React and TypeScript. Nice to have: Docker.';
const reply = (requiredSkills: unknown[], summary = 'A React role.') => ({
  text: JSON.stringify({ summary, requiredSkills }),
  candidates: [{ finishReason: 'STOP' }],
});
const goodSkills = [
  { name: 'React', importance: 'must', matchedWith: 'React' },
  { name: 'TypeScript', importance: 'must', matchedWith: null },
  { name: 'Docker', importance: 'nice', matchedWith: 'Docker' },
];

describe('AI analysis (e2e)', () => {
  let app: INestApplication<App>;
  // An app with no provider override: it uses the real factory, which sees no key in tests.
  let unconfigured: INestApplication<App>;
  let applications: Model<Application>;
  const api = () => request(app.getHttpServer());
  const apiUnconfigured = () => request(unconfigured.getHttpServer());

  const createApp = async () => {
    const res = await api().post('/applications').send({ company: 'Acme', role: 'Dev' }).expect(201);
    return res.body.id as string;
  };
  const analyze = (id: string, body: Record<string, unknown> = {}) =>
    api()
      .post(`/applications/${id}/analysis`)
      .send({ jobDescription: JOB, skills: ['React', 'Docker'], ...body });

  beforeAll(async () => {
    // Its own throwaway database, so it never clashes with the other e2e files.
    process.env.MONGODB_DB_NAME = `jobtracker_test_analysis_${Date.now()}`;
    // Import after setting the variable, so the app picks it up.
    const { AppModule } = await import('../src/app.module.js');

    const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(JOB_ANALYZER)
      .useValue(new GeminiJobAnalyzer(fakeSdk, 'test-model'))
      .compile();
    app = moduleRef.createNestApplication();
    await app.init();

    const plainRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
    unconfigured = plainRef.createNestApplication();
    await unconfigured.init();

    applications = app.get<Model<Application>>(getModelToken(Application.name));
  });

  beforeEach(async () => {
    await applications.deleteMany({});
    fakeSdk.models.generateContent.mockReset();
    fakeSdk.models.generateContent.mockResolvedValue(reply(goodSkills));
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  afterAll(async () => {
    if (!app) return; // startup failed: nothing to clean up
    const connection = app.get<Connection>(getConnectionToken());
    // Safety check: only ever drop a test database.
    if (connection.db?.databaseName.startsWith('jobtracker_test_')) {
      await connection.dropDatabase();
    }
    await unconfigured?.close();
    await app.close();
  });

  describe('POST /applications/:id/analysis', () => {
    it('answers 201 with the analysis, and saves it on the application', async () => {
      const id = await createApp();
      const res = await analyze(id).expect(201);

      expect(res.body).toEqual({
        summary: 'A React role.',
        matchScore: 60,
        analyzedAt: expect.any(String),
        aiModel: 'test-model',
        requiredSkills: goodSkills,
      });

      const single = await api().get(`/applications/${id}`).expect(200);
      expect(single.body.analysis).toMatchObject({ matchScore: 60, aiModel: 'test-model' });

      const list = await api().get('/applications').expect(200);
      expect(list.body.items[0].analysis).toMatchObject({ matchScore: 60 });
    });

    it('replaces the first analysis with the second one', async () => {
      const id = await createApp();
      await analyze(id).expect(201);
      fakeSdk.models.generateContent.mockResolvedValueOnce(reply([{ name: 'Docker', importance: 'nice', matchedWith: null }]));
      await analyze(id).expect(201);

      const single = await api().get(`/applications/${id}`).expect(200);
      expect(single.body.analysis.matchScore).toBe(0);
      expect(single.body.analysis.requiredSkills).toHaveLength(1);
    });

    it('sends the skills without duplicates to the model', async () => {
      const id = await createApp();
      await analyze(id, { skills: ['React', 'react ', 'Docker'] }).expect(201);

      const contents: string = fakeSdk.models.generateContent.mock.calls[0][0].contents;
      const skillsJson = /<candidate_skills>\n([\s\S]*?)\n<\/candidate_skills>/.exec(contents)?.[1];
      expect(JSON.parse(skillsJson ?? 'null')).toEqual(['React', 'Docker']);
    });

    it.each([
      ['a 49-character post', { jobDescription: 'x'.repeat(49) }],
      ['zero skills', { skills: [] }],
      ['101 skills', { skills: Array.from({ length: 101 }, (_, i) => `Skill ${i}`) }],
      ['an unknown field', { extra: 1 }],
      ['an empty skill', { skills: [''] }],
    ])('answers 400 for %s, and the model is not called', async (_label, body) => {
      const id = await createApp();
      await analyze(id, body).expect(400);
      expect(fakeSdk.models.generateContent).not.toHaveBeenCalled();
    });

    it('answers 400 for a malformed id', async () => {
      await analyze('not-an-id').expect(400);
    });

    it('answers 404 for an unknown id, and spends no model call', async () => {
      await analyze('0123456789abcdef01234567').expect(404);
      expect(fakeSdk.models.generateContent).not.toHaveBeenCalled();
    });

    it('answers 502 for a non-JSON answer, and saves nothing', async () => {
      const id = await createApp();
      fakeSdk.models.generateContent.mockResolvedValueOnce({ text: 'not json', candidates: [{ finishReason: 'STOP' }] });
      await analyze(id).expect(502);

      const single = await api().get(`/applications/${id}`).expect(200);
      expect(single.body.analysis).toBeUndefined();
    });

    it('answers 429 with the free-tier message, and hides the provider text', async () => {
      const id = await createApp();
      fakeSdk.models.generateContent.mockRejectedValueOnce(
        Object.assign(new Error('PROVIDER-SECRET-TEXT'), { status: 429 }),
      );
      const res = await analyze(id).expect(429);
      expect(res.body.message).toBe('The free-tier limit for AI analysis was reached, try again later');
      expect(JSON.stringify(res.body)).not.toContain('PROVIDER-SECRET-TEXT');
    });

    it('answers 422 for a safety block', async () => {
      const id = await createApp();
      fakeSdk.models.generateContent.mockResolvedValueOnce({ promptFeedback: { blockReason: 'SAFETY' } });
      await analyze(id).expect(422);
    });

    it('answers 422 when the model stops for a content block other than SAFETY', async () => {
      const id = await createApp();
      fakeSdk.models.generateContent.mockResolvedValueOnce({ text: '', candidates: [{ finishReason: 'BLOCKLIST' }] });
      await analyze(id).expect(422);
    });

    it('answers 422 when the model finds no skills', async () => {
      const id = await createApp();
      fakeSdk.models.generateContent.mockResolvedValueOnce(reply([]));
      const res = await analyze(id).expect(422);
      expect(res.body.message).toBe('No required skills were found in this job description. Paste the full post.');
    });

    it('answers 504 when the request times out', async () => {
      const id = await createApp();
      // This is the error name the SDK really throws when httpOptions.timeout runs out.
      fakeSdk.models.generateContent.mockRejectedValueOnce(Object.assign(new Error('aborted'), { name: 'AbortError' }));
      await analyze(id).expect(504);
    });

    it('answers 503 when no key is set (the real factory, no override), and saves nothing', async () => {
      const id = await createApp();
      const res = await apiUnconfigured()
        .post(`/applications/${id}/analysis`)
        .send({ jobDescription: JOB, skills: ['React'] })
        .expect(503);
      expect(res.body.message).toBe('AI analysis is not set up: add JOB_TRACKER_GEMINI_API_KEY to api/.env');

      const single = await api().get(`/applications/${id}`).expect(200);
      expect(single.body.analysis).toBeUndefined();
    });

    it('answers 409 for a second request while the first is still running', async () => {
      const id = await createApp();
      let finish!: () => void;
      fakeSdk.models.generateContent.mockImplementationOnce(
        () =>
          new Promise((resolve) => {
            finish = () => resolve(reply(goodSkills));
          }),
      );

      const first = analyze(id).then((res) => res);
      await vi.waitFor(() => expect(fakeSdk.models.generateContent).toHaveBeenCalledTimes(1));

      await analyze(id).expect(409);
      finish();
      await first.then((res) => expect(res.status).toBe(201));
      expect(fakeSdk.models.generateContent).toHaveBeenCalledTimes(1);
    });

    it('keeps the post and the provider text out of the logs and the responses', async () => {
      const warn = vi.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined);
      const id = await createApp();
      fakeSdk.models.generateContent.mockRejectedValueOnce(
        Object.assign(new Error(`PROVIDER-SECRET-TEXT ${JOB}`), { status: 500 }),
      );
      const res = await analyze(id).expect(503);

      expect(JSON.stringify(res.body)).not.toContain('PROVIDER-SECRET-TEXT');
      expect(JSON.stringify(res.body)).not.toContain('Senior React developer');
      expect(JSON.stringify(warn.mock.calls)).not.toContain('Senior React developer');
      expect(JSON.stringify(warn.mock.calls)).not.toContain('PROVIDER-SECRET-TEXT');
    });
  });

  describe('PATCH with analysis', () => {
    it('answers 400: analysis is not a field the client can set', async () => {
      const id = await createApp();
      await api().patch(`/applications/${id}`).send({ analysis: { summary: 'x' } }).expect(400);
    });
  });
});
