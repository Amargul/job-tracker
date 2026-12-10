import type { ConfigService } from '@nestjs/config';
import { DEFAULT_GEMINI_MODEL, envSchema, type Env } from '../config/env.js';
import { createJobAnalyzer, GeminiJobAnalyzer } from './gemini-job-analyzer.js';
import { JobAnalysisError } from './job-analyzer.js';

// A fake key that only has the right shape. It is never sent anywhere: no call is made.
const FAKE_KEY = 'fake-test-key-0000000000000000';

// A stand-in for ConfigService with only the values we pass in.
function fakeConfig(values: Record<string, string | undefined>) {
  return { get: (key: string) => values[key] } as unknown as ConfigService<Env, true>;
}

describe('createJobAnalyzer', () => {
  it.each([
    ['missing', undefined],
    ['empty', ''],
  ])('returns an analyzer with no client when the key is %s, and it answers not_configured', async (_label, key) => {
    const analyzer = createJobAnalyzer(fakeConfig({ JOB_TRACKER_GEMINI_API_KEY: key, GEMINI_MODEL: DEFAULT_GEMINI_MODEL }));
    expect(analyzer).toBeInstanceOf(GeminiJobAnalyzer);

    const error = await analyzer
      .analyze({ jobDescription: 'x'.repeat(60), skills: ['React'] })
      .catch((e: unknown) => e);
    expect(error).toBeInstanceOf(JobAnalysisError);
    expect((error as JobAnalysisError).code).toBe('not_configured');
  });

  it('returns a Gemini analyzer when a key is present (no call is made)', () => {
    const analyzer = createJobAnalyzer(
      fakeConfig({ JOB_TRACKER_GEMINI_API_KEY: FAKE_KEY, GEMINI_MODEL: 'test-model' }),
    );
    expect(analyzer).toBeInstanceOf(GeminiJobAnalyzer);
  });

  // Regression: the development laptop had GEMINI_API_KEY and GOOGLE_API_KEY set for the
  // whole computer, and they replaced the project's key. Now the key and the service are
  // passed explicitly, so those variables change nothing.
  it('uses its own key and the Gemini API even when the computer has other Google variables', () => {
    vi.stubEnv('GEMINI_API_KEY', 'machine-gemini-key-0000000000000');
    vi.stubEnv('GOOGLE_API_KEY', 'machine-google-key-0000000000000');
    vi.stubEnv('GOOGLE_GENAI_USE_VERTEXAI', 'true');
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    try {
      const analyzer = createJobAnalyzer(
        fakeConfig({ JOB_TRACKER_GEMINI_API_KEY: FAKE_KEY, GEMINI_MODEL: 'test-model' }),
      );
      // Look at the SDK client that the analyzer will call.
      const client = (analyzer as unknown as { client: { apiKey?: string; vertexai?: boolean } }).client;
      expect(client.apiKey).toBe(FAKE_KEY);
      expect(client.vertexai).toBe(false);
    } finally {
      warn.mockRestore();
      vi.unstubAllEnvs();
    }
  });
});

describe('environment variables for AI analysis', () => {
  const base = { MONGODB_URI: 'mongodb://localhost:27017/jobtracker' };

  it('treats an empty JOB_TRACKER_GEMINI_API_KEY as not set', () => {
    const env = envSchema.parse({ ...base, JOB_TRACKER_GEMINI_API_KEY: '' });
    expect(env.JOB_TRACKER_GEMINI_API_KEY).toBeUndefined();
  });

  it('rejects a key that contains a space', () => {
    expect(() => envSchema.parse({ ...base, JOB_TRACKER_GEMINI_API_KEY: `${FAKE_KEY} extra` })).toThrow();
  });

  it('uses the default model when GEMINI_MODEL is empty or missing', () => {
    expect(envSchema.parse({ ...base, GEMINI_MODEL: '' }).GEMINI_MODEL).toBe(DEFAULT_GEMINI_MODEL);
    expect(envSchema.parse(base).GEMINI_MODEL).toBe(DEFAULT_GEMINI_MODEL);
  });
});
