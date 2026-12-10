import { z } from 'zod';
import { APPLICATION_STATUSES } from './application.schema.js';

/** A MongoDB id: 24 hexadecimal characters. */
export const objectIdSchema = z.string().regex(/^[a-f\d]{24}$/i, 'must be a valid id');

const text = (max: number) => z.string().trim().min(1).max(max);

// A date sent as text: "2026-12-11", or a full ISO date-time such as "2026-12-11T09:30:00Z".
// Only text is accepted, so null, numbers and true/false can't turn into 1970-01-01,
// and impossible dates such as 2026-02-30 are rejected instead of rolled over.
const isoDate = z
  .union([z.iso.date(), z.iso.datetime({ offset: true })])
  .transform((value) => new Date(value));

// The rules for each field, shared by create and update.
const fields = {
  company: text(120),
  role: text(120),
  status: z.enum(APPLICATION_STATUSES),
  jobUrl: z.url({ protocol: /^https?$/ }).max(2048),
  location: text(120),
  appliedAt: isoDate,
  followUpAt: isoDate,
  notes: z.string().trim().max(2000),
};

// strictObject: unknown fields are a 400, so a typo is never silently ignored.
export const createApplicationSchema = z.strictObject({
  company: fields.company,
  role: fields.role,
  status: fields.status.default('applied'),
  jobUrl: fields.jobUrl.optional(),
  location: fields.location.optional(),
  appliedAt: fields.appliedAt.optional(),
  followUpAt: fields.followUpAt.optional(),
  notes: fields.notes.optional(),
});
export type CreateApplication = z.infer<typeof createApplicationSchema>;

// Any subset of the fields; each field that is sent must be valid.
// The optional fields may be sent as null to clear them.
export const updateApplicationSchema = z
  .strictObject({
    company: fields.company,
    role: fields.role,
    status: fields.status,
    jobUrl: fields.jobUrl.nullable(),
    location: fields.location.nullable(),
    appliedAt: fields.appliedAt.nullable(),
    followUpAt: fields.followUpAt.nullable(),
    notes: fields.notes.nullable(),
  })
  .partial()
  .refine((changes) => Object.keys(changes).length > 0, 'Nothing to update');
export type UpdateApplication = z.infer<typeof updateApplicationSchema>;

export const listApplicationsQuerySchema = z.object({
  status: fields.status.optional(),
  limit: z.coerce.number().int().min(1).max(100).default(20),
  cursor: objectIdSchema.optional(),
});
export type ListApplicationsQuery = z.infer<typeof listApplicationsQuerySchema>;
