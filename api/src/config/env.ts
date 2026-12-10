import { z } from 'zod';

// The Gemini model used for job analysis. Change it here, or set GEMINI_MODEL in api/.env.
export const DEFAULT_GEMINI_MODEL = 'gemini-3.5-flash-lite';

// An empty value (for example from docker compose, which passes empty strings) counts as "not set".
const emptyToUndefined = (value: unknown) =>
  typeof value === 'string' && value.trim() === '' ? undefined : value;

/**
 * Environment variables the API needs. They are checked once at startup,
 * so a missing or wrong value stops the app straight away with a clear error.
 */
export const envSchema = z.object({
  MONGODB_URI: z
    .string()
    .regex(/^mongodb(\+srv)?:\/\//, 'must start with mongodb:// or mongodb+srv://'),
  PORT: z.coerce.number().int().min(1).max(65535).default(3000),
  // Which network address to listen on. 127.0.0.1 = this computer only (the API has no
  // login yet). Docker will set 0.0.0.0 so the container can be reached from outside.
  HOST: z.string().min(1).default('127.0.0.1'),
  // Optional: use a different database than the one in MONGODB_URI (the tests use this).
  MONGODB_DB_NAME: z
    .string()
    .regex(/^[\w-]{1,63}$/, 'letters, digits, _ and - only')
    .optional(),
  // Optional: without a key the analysis route answers 503; everything else still works.
  // Never log or return this value.
  // Why not the usual GEMINI_API_KEY? Real environment variables win over api/.env, and tools
  // such as the Gemini CLI often set GEMINI_API_KEY for the whole computer. That key would
  // silently replace this project's key. A project-specific name cannot clash.
  JOB_TRACKER_GEMINI_API_KEY: z.preprocess(
    emptyToUndefined,
    z
      .string()
      .trim()
      .min(20)
      .regex(/^\S+$/, 'must not contain spaces')
      .optional(),
  ),
  GEMINI_MODEL: z.preprocess(
    emptyToUndefined,
    z
      .string()
      .trim()
      .regex(/^[\w.-]+$/, 'letters, digits, ., _ and - only')
      .default(DEFAULT_GEMINI_MODEL),
  ),
});

export type Env = z.infer<typeof envSchema>;
