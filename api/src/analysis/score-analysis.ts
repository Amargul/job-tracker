import { z } from 'zod';
import {
  JobAnalysisError,
  type AnalyzerOutput,
  type RequiredSkillResult,
} from './job-analyzer.js';

// The shape we accept from the model. Zod checks it; the code below checks the rest.
export const modelOutputSchema = z.object({
  summary: z.string().trim().min(1),
  requiredSkills: z.array(
    z.object({
      // An empty name is dropped in code, not rejected here.
      name: z.string().trim(),
      importance: z.enum(['must', 'nice']),
      // Missing or null means "the candidate does not have it".
      matchedWith: z.string().nullish(),
    }),
  ),
  // No maximum here: the code keeps only the first MAX_SKILLS.
});
export type ModelOutput = z.infer<typeof modelOutputSchema>;

export const MAX_SKILLS = 30;
export const MAX_SUMMARY = 300;
export const MAX_SKILL_NAME = 60;

/** Lower-case key for comparing two skill names: "  React  " and "react" give the same key. */
export function normalize(text: string): string {
  return collapseSpaces(text).toLowerCase();
}

/** Trim the ends and turn any run of spaces into one space. */
export function collapseSpaces(text: string): string {
  return text.trim().replace(/\s+/g, ' ');
}

// Cuts to at most `max` UTF-16 units, the same way Mongoose counts maxlength.
// It walks one character at a time (not one code unit), so an emoji is never split in half.
function cut(text: string, max: number): string {
  let out = '';
  let length = 0;
  for (const char of text) {
    if (length + char.length > max) break;
    out += char;
    length += char.length;
  }
  return out;
}

// A "must" skill counts double, so a missing must-have hurts the score more.
const weightOf = (skill: RequiredSkillResult) => (skill.importance === 'must' ? 2 : 1);

/**
 * Turns the model's answer into the saved analysis.
 * The model never gives the score: the code computes it, so a wrong
 * number from the model cannot reach the user.
 */
export function prepareAnalysis(
  output: ModelOutput,
  candidateSkills: string[],
): Omit<AnalyzerOutput, 'aiModel'> {
  const summary = cut(collapseSpaces(output.summary), MAX_SUMMARY);
  if (summary === '') throw new JobAnalysisError('bad_output');

  // Map each normalized candidate skill back to the candidate's own spelling.
  const candidateByKey = new Map(candidateSkills.map((skill) => [normalize(skill), skill]));

  // Merge duplicates ("React" and "react") into one entry.
  const merged = new Map<string, RequiredSkillResult>();
  for (const item of output.requiredSkills) {
    const name = cut(collapseSpaces(item.name), MAX_SKILL_NAME);
    if (name === '') continue;

    const key = normalize(name);
    const matchedWith = item.matchedWith ? (candidateByKey.get(normalize(item.matchedWith)) ?? null) : null;

    const existing = merged.get(key);
    if (existing) {
      // Keep the stronger importance and the first spelling of the name.
      if (item.importance === 'must') existing.importance = 'must';
      existing.matchedWith ??= matchedWith;
    } else {
      merged.set(key, { name, importance: item.importance, matchedWith });
    }
  }

  // "must" first. Array sort is stable, so the model's order is kept inside each group.
  const skills = [...merged.values()]
    .sort((a, b) => Number(a.importance === 'nice') - Number(b.importance === 'nice'))
    .slice(0, MAX_SKILLS);
  if (skills.length === 0) throw new JobAnalysisError('no_skills');

  const total = skills.reduce((sum, skill) => sum + weightOf(skill), 0);
  const matched = skills
    .filter((skill) => skill.matchedWith !== null)
    .reduce((sum, skill) => sum + weightOf(skill), 0);
  const matchScore = Math.round((100 * matched) / total);

  return { summary, matchScore, requiredSkills: skills };
}
