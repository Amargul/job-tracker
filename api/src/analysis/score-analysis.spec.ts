import { JobAnalysisError } from './job-analyzer.js';
import {
  MAX_SKILLS,
  modelOutputSchema,
  prepareAnalysis,
  type ModelOutput,
} from './score-analysis.js';

type Item = ModelOutput['requiredSkills'][number];
const skill = (name: string, importance: 'must' | 'nice' = 'must', matchedWith: string | null = null): Item => ({
  name,
  importance,
  matchedWith,
});
const modelOutput = (requiredSkills: Item[], summary = 'A React role.'): ModelOutput => ({
  summary,
  requiredSkills,
});

// Returns the error code thrown by fn, or 'no error'.
function codeOf(fn: () => unknown): string {
  try {
    fn();
  } catch (error) {
    return error instanceof JobAnalysisError ? error.code : 'not a JobAnalysisError';
  }
  return 'no error';
}

describe('prepareAnalysis (scoring)', () => {
  it('scores the example: must React matched, must TypeScript not, nice Docker matched = 60', () => {
    const result = prepareAnalysis(
      modelOutput([
        skill('React', 'must', 'React'),
        skill('TypeScript', 'must', null),
        skill('Docker', 'nice', 'Docker'),
      ]),
      ['React', 'Docker'],
    );
    expect(result.matchScore).toBe(60);
  });

  it('rounds one must of three to 33, all matched to 100 and none matched to 0', () => {
    const candidates = ['A', 'B'];
    const oneOfThree = prepareAnalysis(
      modelOutput([skill('A', 'must', 'A'), skill('B', 'must'), skill('C', 'must')]),
      candidates,
    );
    expect(oneOfThree.matchScore).toBe(33);

    const allMatched = prepareAnalysis(
      modelOutput([skill('A', 'must', 'A'), skill('B', 'nice', 'B')]),
      candidates,
    );
    expect(allMatched.matchScore).toBe(100);

    const noneMatched = prepareAnalysis(modelOutput([skill('A'), skill('B', 'nice')]), candidates);
    expect(noneMatched.matchScore).toBe(0);
  });

  it('turns a matchedWith that is not in the candidate list into null', () => {
    const result = prepareAnalysis(modelOutput([skill('React', 'must', 'Vue')]), ['React']);
    expect(result.requiredSkills[0].matchedWith).toBeNull();
    expect(result.matchScore).toBe(0);
  });

  it('maps "react " to the candidate spelling "React"', () => {
    const result = prepareAnalysis(modelOutput([skill('React', 'must', 'react ')]), ['React']);
    expect(result.requiredSkills[0].matchedWith).toBe('React');
    expect(result.matchScore).toBe(100);
  });

  it('merges names that differ only by case: one entry, stronger importance, first spelling', () => {
    const result = prepareAnalysis(
      modelOutput([skill('react', 'nice'), skill('React', 'must', 'React')]),
      ['React'],
    );
    expect(result.requiredSkills).toEqual([
      { name: 'react', importance: 'must', matchedWith: 'React' },
    ]);
  });

  it('keeps all must-haves first, cuts the list to 30, and scores only the 30 kept', () => {
    const nice = Array.from({ length: 32 }, (_, i) => skill(`Nice ${i}`, 'nice'));
    const items = [...nice, skill('Must A', 'must', 'Must A'), skill('Must B', 'must')];
    const result = prepareAnalysis(modelOutput(items), ['Must A']);

    expect(result.requiredSkills).toHaveLength(MAX_SKILLS);
    expect(result.requiredSkills.slice(0, 2).map((s) => s.name)).toEqual(['Must A', 'Must B']);
    // Weights in the kept 30: two musts (2 each) + 28 nice (1 each) = 32 total; matched = 2.
    // 100 * 2 / 32 = 6.25, which rounds to 6.
    expect(result.matchScore).toBe(6);
  });

  it('drops empty names, and gives no_skills when every name is empty', () => {
    const result = prepareAnalysis(modelOutput([skill('   '), skill('React', 'must', 'React')]), ['React']);
    expect(result.requiredSkills.map((s) => s.name)).toEqual(['React']);

    expect(codeOf(() => prepareAnalysis(modelOutput([skill(''), skill('  ')]), ['React']))).toBe(
      'no_skills',
    );
  });

  it('gives bad_output for an empty summary, and cuts a 301-character summary to 300', () => {
    expect(codeOf(() => prepareAnalysis(modelOutput([skill('React')], '   '), []))).toBe('bad_output');

    const long = prepareAnalysis(modelOutput([skill('React')], 'a'.repeat(301)), []);
    expect(long.summary).toHaveLength(300);
  });

  it('cuts a 61-character skill name to 60 characters', () => {
    const result = prepareAnalysis(modelOutput([skill('x'.repeat(61))]), []);
    expect(result.requiredSkills[0].name).toHaveLength(60);
  });

  it('keeps the saved text within the Mongoose limits when it has emoji (two UTF-16 units each)', () => {
    // Each emoji is 2 UTF-16 units, so 250 emoji would be 500 units: the cut must stop early.
    const emoji = '\u{1F600}';
    const result = prepareAnalysis(
      modelOutput([skill(emoji.repeat(40))], emoji.repeat(250)),
      [],
    );
    expect(result.summary.length).toBeLessThanOrEqual(300);
    expect(result.summary).toBe(emoji.repeat(150));
    expect(result.requiredSkills[0].name.length).toBeLessThanOrEqual(60);
    expect(result.requiredSkills[0].name).toBe(emoji.repeat(30));
  });

  it('always gives an integer score from 0 to 100 for every input in a fixed grid', () => {
    // Every mix of 1 to 4 skills, each must or nice, each matched or not.
    for (let count = 1; count <= 4; count++) {
      for (let importanceBits = 0; importanceBits < 2 ** count; importanceBits++) {
        for (let matchBits = 0; matchBits < 2 ** count; matchBits++) {
          const items: Item[] = [];
          const candidates: string[] = [];
          for (let i = 0; i < count; i++) {
            const name = `Skill ${i}`;
            const importance = importanceBits & (1 << i) ? 'must' : 'nice';
            const matched = (matchBits & (1 << i)) !== 0;
            items.push(skill(name, importance, matched ? name : null));
            if (matched) candidates.push(name);
          }
          const { matchScore } = prepareAnalysis(modelOutput(items), candidates);
          expect(Number.isInteger(matchScore)).toBe(true);
          expect(matchScore).toBeGreaterThanOrEqual(0);
          expect(matchScore).toBeLessThanOrEqual(100);
        }
      }
    }
  });
});

describe('modelOutputSchema', () => {
  it('rejects an importance other than must or nice, and a missing summary', () => {
    expect(
      modelOutputSchema.safeParse({
        summary: 'A role.',
        requiredSkills: [{ name: 'React', importance: 'maybe', matchedWith: null }],
      }).success,
    ).toBe(false);
    expect(modelOutputSchema.safeParse({ requiredSkills: [] }).success).toBe(false);
  });

  it('accepts a skill with no matchedWith key (treated as no match)', () => {
    const parsed = modelOutputSchema.safeParse({
      summary: 'A role.',
      requiredSkills: [{ name: 'React', importance: 'must' }],
    });
    expect(parsed.success).toBe(true);
  });
});
