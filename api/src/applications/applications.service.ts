import {
  BadGatewayException,
  ConflictException,
  GatewayTimeoutException,
  HttpException,
  HttpStatus,
  Inject,
  Injectable,
  NotFoundException,
  ServiceUnavailableException,
  UnprocessableEntityException,
} from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Types, type Model, type QueryFilter, type UpdateQuery } from 'mongoose';
import { JOB_ANALYZER, JobAnalysisError, type AnalyzerOutput, type JobAnalyzer } from '../analysis/job-analyzer.js';
import { Application, type ApplicationRow } from './application.schema.js';
import type {
  AnalyzeApplication,
  CreateApplication,
  ListApplicationsQuery,
  UpdateApplication,
} from './applications.dto.js';

/** What the API sends back: `id` instead of MongoDB's `_id`. */
export type ApplicationView = Omit<ApplicationRow, '_id'> & { id: string };

/** The analysis as the API returns it. */
export type AnalysisView = {
  summary: string;
  matchScore: number;
  requiredSkills: AnalyzerOutput['requiredSkills'];
  analyzedAt: Date;
  aiModel: string;
};

function toView({ _id, ...rest }: ApplicationRow): ApplicationView {
  return { id: _id.toString(), ...rest };
}

/**
 * Maps each analysis failure to one HTTP status and message.
 * This is the one place to read the status table. Messages never contain the key,
 * the provider's text, the job post or the skills.
 */
function toHttpException(error: unknown): HttpException {
  const code = error instanceof JobAnalysisError ? error.code : 'unexpected';
  switch (code) {
    case 'not_configured':
      return new ServiceUnavailableException('AI analysis is not set up: add JOB_TRACKER_GEMINI_API_KEY to api/.env');
    case 'rate_limited':
      return new HttpException(
        'The free-tier limit for AI analysis was reached, try again later',
        HttpStatus.TOO_MANY_REQUESTS,
      );
    case 'provider_rejected':
      return new BadGatewayException(
        'The AI provider rejected the request. Check JOB_TRACKER_GEMINI_API_KEY and GEMINI_MODEL in api/.env',
      );
    case 'timeout':
      return new GatewayTimeoutException('The AI analysis took too long, try again');
    case 'unavailable':
      return new ServiceUnavailableException('The AI service is unavailable right now, try again later');
    case 'blocked':
      return new UnprocessableEntityException('The AI provider blocked this text, so no analysis was made');
    case 'no_skills':
      return new UnprocessableEntityException(
        'No required skills were found in this job description. Paste the full post.',
      );
    case 'bad_output':
    case 'unexpected':
    default:
      return new BadGatewayException('AI returned an unexpected answer, try again');
  }
}

@Injectable()
export class ApplicationsService {
  // Application ids that have an analysis running right now (per process).
  // It stops a double click from paying for two model calls.
  private readonly analysesInFlight = new Set<string>();

  constructor(
    @InjectModel(Application.name) private readonly applications: Model<Application>,
    @Inject(JOB_ANALYZER) private readonly analyzer: JobAnalyzer,
  ) {}

  async create(input: CreateApplication): Promise<ApplicationView> {
    const created = await this.applications.create(input);
    // timestamps: true adds createdAt/updatedAt, which Mongoose's types don't infer.
    return toView(created.toObject<ApplicationRow>());
  }

  /** Newest first. Pass the returned `nextCursor` to get the next page. */
  async list({ status, limit, cursor }: ListApplicationsQuery) {
    const filter: QueryFilter<Application> = {};
    if (status) filter.status = status;
    if (cursor) filter._id = { $lt: new Types.ObjectId(cursor) };

    // Ask for one extra row: if it comes back, there is a next page.
    const rows = await this.applications
      .find(filter)
      .sort({ _id: -1 })
      .limit(limit + 1)
      .lean<ApplicationRow[]>();
    const hasMore = rows.length > limit;
    const page = hasMore ? rows.slice(0, limit) : rows;
    return {
      items: page.map(toView),
      nextCursor: hasMore ? page[page.length - 1]._id.toString() : null,
    };
  }

  async findOne(id: string): Promise<ApplicationView> {
    const row = await this.applications.findById(id).lean<ApplicationRow>();
    if (!row) throw new NotFoundException('Application not found');
    return toView(row);
  }

  /** Updates only the fields sent, in one database call (no read-then-save). */
  async update(id: string, changes: UpdateApplication): Promise<ApplicationView> {
    // A field sent as null is cleared ($unset); every other field is set ($set).
    const $set: Record<string, unknown> = {};
    const $unset: Record<string, 1> = {};
    for (const [field, value] of Object.entries(changes)) {
      if (value === null) $unset[field] = 1;
      else $set[field] = value;
    }
    const update: UpdateQuery<Application> = {};
    if (Object.keys($set).length > 0) update.$set = $set;
    if (Object.keys($unset).length > 0) update.$unset = $unset;

    const row = await this.applications
      .findByIdAndUpdate(id, update, { returnDocument: 'after', runValidators: true })
      .lean<ApplicationRow>();
    if (!row) throw new NotFoundException('Application not found');
    return toView(row);
  }

  /**
   * Runs the AI analysis and saves the result on the application.
   * Nothing is saved when the analysis fails.
   */
  async analyze(id: string, input: AnalyzeApplication): Promise<AnalysisView> {
    // The same id can be sent in upper or lower case, so use one lower-case key for both.
    const key = id.toLowerCase();
    // Check and add in one synchronous step (before any await), so two
    // overlapping requests for the same id cannot both get through.
    if (this.analysesInFlight.has(key)) {
      throw new ConflictException('An analysis for this application is already running');
    }
    this.analysesInFlight.add(key);
    try {
      // Check the id first, so an unknown id never spends a model call.
      if (!(await this.applications.exists({ _id: id }))) {
        throw new NotFoundException('Application not found');
      }

      let result: AnalyzerOutput;
      try {
        result = await this.analyzer.analyze(input);
      } catch (error) {
        throw toHttpException(error);
      }

      const analysis = { ...result, analyzedAt: new Date() };
      // runValidators checks the saved shape against the schema, the same as update does.
      const row = await this.applications
        .findByIdAndUpdate(
          id,
          { $set: { analysis } },
          { returnDocument: 'after', runValidators: true },
        )
        .lean<ApplicationRow>();
      // The application was deleted while the model was thinking.
      if (!row?.analysis) throw new NotFoundException('Application not found');
      return row.analysis;
    } finally {
      this.analysesInFlight.delete(key);
    }
  }

  async remove(id: string): Promise<void> {
    const row = await this.applications.findByIdAndDelete(id).lean<ApplicationRow>();
    if (!row) throw new NotFoundException('Application not found');
  }
}
