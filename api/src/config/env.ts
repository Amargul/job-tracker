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
});

export type Env = z.infer<typeof envSchema>;
