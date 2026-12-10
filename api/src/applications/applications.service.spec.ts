import { HttpException } from '@nestjs/common';
import type { Model } from 'mongoose';
import { JobAnalysisError, type AnalysisErrorCode, type AnalyzerOutput, type JobAnalyzer } from '../analysis/job-analyzer.js';
import type { Application } from './application.schema.js';
import { ApplicationsService } from './applications.service.js';
import type { AnalyzeApplication } from './applications.dto.js';

const ID = '0123456789abcdef01234567';
const input: AnalyzeApplication = {
  jobDescription: 'Senior React developer. Required: React and TypeScript, plus Docker.',
  skills: ['React'],
};
const result: AnalyzerOutput = {
  summary: 'A React role.',
  matchScore: 60,
  requiredSkills: [{ name: 'React', importance: 'must', matchedWith: 'React' }],
  aiModel: 'test-model',
};

// A fake Mongoose model with only the two methods the analysis uses.
function fakeModel() {
  const model = {
    exists: vi.fn().mockResolvedValue({ _id: ID }),
    findByIdAndUpdate: vi.fn(),
  };
  // Returns a query whose lean() resolves to the given row.
  const returns = (row: unknown) => model.findByIdAndUpdate.mockReturnValue({ lean: () => Promise.resolve(row) });
  returns({ _id: ID, analysis: { ...result, analyzedAt: new Date('2026-12-11T10:00:00Z') } });
  return { model, returns };
}

function setup(analyze: JobAnalyzer['analyze'] = vi.fn().mockResolvedValue(result)) {
  const { model, returns } = fakeModel();
  const analyzer = { analyze: vi.fn(analyze) } as unknown as JobAnalyzer & { analyze: ReturnType<typeof vi.fn> };
  const service = new ApplicationsService(model as unknown as Model<Application>, analyzer);
  return { service, model, returns, analyzer };
}

// Returns what fn rejects with, or fails the test if it does not reject.
async function rejectionOf(promise: Promise<unknown>): Promise<unknown> {
  try {
    await promise;
  } catch (error) {
    return error;
  }
  throw new Error('expected a rejection');
}

describe('ApplicationsService.analyze', () => {
  it('answers 404 for an unknown id, and the analyzer is not called', async () => {
    const { service, model, analyzer } = setup();
    model.exists.mockResolvedValueOnce(null);

    const error = await rejectionOf(service.analyze(ID, input));
    expect(error).toBeInstanceOf(HttpException);
    expect((error as HttpException).getStatus()).toBe(404);
    expect(analyzer.analyze).not.toHaveBeenCalled();
  });

  it('answers 409 for a second analysis of the same id while the first is running', async () => {
    let finish!: (value: AnalyzerOutput) => void;
    const pending = new Promise<AnalyzerOutput>((resolve) => {
      finish = resolve;
    });
    const { service, analyzer } = setup(vi.fn().mockReturnValue(pending));

    const first = service.analyze(ID, input);
    const second = await rejectionOf(service.analyze(ID, input));
    expect((second as HttpException).getStatus()).toBe(409);
    expect(analyzer.analyze).toHaveBeenCalledTimes(1);

    finish(result);
    await expect(first).resolves.toMatchObject({ matchScore: 60 });
  });

  it('releases the id after a failed analysis, so a retry is allowed', async () => {
    const analyze = vi
      .fn()
      .mockRejectedValueOnce(new JobAnalysisError('unavailable'))
      .mockResolvedValueOnce(result);
    const { service, analyzer } = setup(analyze);

    const failure = (await rejectionOf(service.analyze(ID, input))) as HttpException;
    expect(failure.getStatus()).toBe(503);

    // Not 409: the first failure must not leave the id stuck until the process restarts.
    await expect(service.analyze(ID, input)).resolves.toMatchObject({ matchScore: 60 });
    expect(analyzer.analyze).toHaveBeenCalledTimes(2);
  });

  it('treats upper and lower case forms of the same id as one application', async () => {
    let finish!: (value: AnalyzerOutput) => void;
    const pending = new Promise<AnalyzerOutput>((resolve) => {
      finish = resolve;
    });
    const { service, analyzer } = setup(vi.fn().mockReturnValue(pending));

    const first = service.analyze(ID, input);
    const second = await rejectionOf(service.analyze(ID.toUpperCase(), input));
    expect((second as HttpException).getStatus()).toBe(409);
    expect(analyzer.analyze).toHaveBeenCalledTimes(1);

    finish(result);
    await expect(first).resolves.toMatchObject({ matchScore: 60 });
  });

  const codes: Array<[AnalysisErrorCode, number, string]> = [
    ['not_configured', 503, 'AI analysis is not set up: add JOB_TRACKER_GEMINI_API_KEY to api/.env'],
    ['rate_limited', 429, 'The free-tier limit for AI analysis was reached, try again later'],
    ['provider_rejected', 502, 'The AI provider rejected the request. Check JOB_TRACKER_GEMINI_API_KEY and GEMINI_MODEL in api/.env'],
    ['timeout', 504, 'The AI analysis took too long, try again'],
    ['unavailable', 503, 'The AI service is unavailable right now, try again later'],
    ['blocked', 422, 'The AI provider blocked this text, so no analysis was made'],
    ['bad_output', 502, 'AI returned an unexpected answer, try again'],
    ['no_skills', 422, 'No required skills were found in this job description. Paste the full post.'],
    ['unexpected', 502, 'AI returned an unexpected answer, try again'],
  ];

  it.each(codes)('maps %s to %i with the right message, and saves nothing', async (code, status, message) => {
    const { service, model, analyzer } = setup(vi.fn().mockRejectedValue(new JobAnalysisError(code)));

    const error = (await rejectionOf(service.analyze(ID, input))) as HttpException;
    expect(error.getStatus()).toBe(status);
    expect(error.message).toBe(message);
    expect(analyzer.analyze).toHaveBeenCalledTimes(1);
    expect(model.findByIdAndUpdate).not.toHaveBeenCalled();
  });

  it('maps an error that is not a JobAnalysisError to 502 unexpected', async () => {
    const { service } = setup(vi.fn().mockRejectedValue(new Error('something odd')));
    const error = (await rejectionOf(service.analyze(ID, input))) as HttpException;
    expect(error.getStatus()).toBe(502);
    expect(error.message).toBe('AI returned an unexpected answer, try again');
  });

  it('saves the analysis with a date and runValidators, and returns it', async () => {
    const { service, model } = setup();

    const returned = await service.analyze(ID, input);
    expect(returned).toEqual({ ...result, analyzedAt: expect.any(Date) });

    expect(model.findByIdAndUpdate).toHaveBeenCalledTimes(1);
    const [id, update, options] = model.findByIdAndUpdate.mock.calls[0];
    expect(id).toBe(ID);
    expect(update.$set.analysis).toEqual({ ...result, analyzedAt: expect.any(Date) });
    expect(options).toMatchObject({ returnDocument: 'after', runValidators: true });
  });

  it('answers 404 when the application is deleted during the AI call, and clears the in-flight entry', async () => {
    const { service, returns } = setup();
    returns(null); // the update finds nothing: the row was deleted meanwhile

    const error = (await rejectionOf(service.analyze(ID, input))) as HttpException;
    expect(error.getStatus()).toBe(404);

    // The entry was cleared, so a new call is allowed (it succeeds once the row exists again).
    returns({ _id: ID, analysis: { ...result, analyzedAt: new Date() } });
    await expect(service.analyze(ID, input)).resolves.toMatchObject({ matchScore: 60 });
  });
});
