import { z } from 'zod';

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
});

export type Env = z.infer<typeof envSchema>;
