// The port: what the rest of the app needs from "something that reads a job post".
// This file has no SDK import. The Gemini code lives in gemini-job-analyzer.ts.

/** The token Nest uses to inject the analyzer. */
export const JOB_ANALYZER = 'JOB_ANALYZER';

export type RequiredSkillResult = {
  name: string;
  importance: 'must' | 'nice';
  // The candidate's own spelling of the skill they have, or null if they don't have it.
  matchedWith: string | null;
};

export type AnalyzerInput = { jobDescription: string; skills: string[] };

export type AnalyzerOutput = {
  summary: string;
  matchScore: number;
  requiredSkills: RequiredSkillResult[];
  // The model name that produced this result.
  aiModel: string;
};

// A closed list of reasons. The service maps each one to one HTTP status.
export type AnalysisErrorCode =
  | 'not_configured'
  | 'rate_limited'
  | 'provider_rejected'
  | 'timeout'
  | 'unavailable'
  | 'blocked'
  | 'bad_output'
  | 'no_skills'
  | 'unexpected';

/** An error with a known reason. The message is the code, so no secret or provider text leaks. */
export class JobAnalysisError extends Error {
  constructor(readonly code: AnalysisErrorCode) {
    super(code);
    this.name = 'JobAnalysisError';
  }
}

export interface JobAnalyzer {
  analyze(input: AnalyzerInput): Promise<AnalyzerOutput>;
}
