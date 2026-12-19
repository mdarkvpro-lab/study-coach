// Quiz generation, shared by the CLI and the eval runner.
import { betaZodOutputFormat } from "@anthropic-ai/sdk/helpers/beta/zod";
import { runAgent, type Usage } from "./agent.ts";
import { GRADE_RULES, QUIZ_RULES } from "./prompts.ts";
import { Quiz, checkQuiz } from "./schema.ts";
import { textErrors } from "./guard.ts";

export const MAX_ROUNDS = 6;

export type QuizRun = { quiz: Quiz; usage: Usage; checkedWeakTopics: boolean; attempts: number };

/** Ask for a quiz; if it fails the code checks, ask once more with the errors. Throws if both fail. */
export async function makeQuiz(chapter: string, count: number, model: string, label = "quiz"): Promise<QuizRun> {
  if (!Number.isInteger(count) || count < 1 || count > 20) throw new Error("count must be 1 to 20");
  let feedback = "";
  const usage: Usage = { input: 0, output: 0, cacheWrite: 0, cacheRead: 0 };
  let checkedWeakTopics = false;
  for (let attempt = 1; attempt <= 2; attempt++) {
    const r = await runAgent({
      label,
      model,
      effort: "medium",
      instructions: QUIZ_RULES,
      chapter,
      task: `Write a quiz of ${count} questions with ids q1 to q${count}.${feedback}`,
      outputFormat: betaZodOutputFormat(Quiz),
      maxRounds: MAX_ROUNDS,
      tools: ["get_weak_topics"],
    });
    for (const k of Object.keys(usage) as (keyof Usage)[]) usage[k] += r.usage[k];
    checkedWeakTopics ||= r.toolCalls.some((t) => t.name === "get_weak_topics");
    const parsed = Quiz.safeParse(r.parsed);
    const errors = parsed.success ? checkQuiz(parsed.data, count) : [`schema: ${parsed.error.message}`];
    if (errors.length === 0) return { quiz: parsed.data!, usage, checkedWeakTopics, attempts: attempt };
    console.error(`quiz failed checks (attempt ${attempt}): ${errors.join("; ")}`);
    feedback = ` Your last quiz was rejected: ${errors.join("; ")}.`;
  }
  throw new Error("could not get a valid quiz in 2 attempts");
}

export type GradeRun = { note: string; mismatch: string | null; saved: { topic: string; correct: boolean }[]; usage: Usage };

/** Let the agent grade and save results; then compare its saves with the answer key. */
export async function gradeQuiz(chapter: string, q: Quiz, answers: Record<string, string>, model: string, label = "grade"): Promise<GradeRun> {
  const topics = new Set(q.questions.map((x) => x.topic.trim().toLowerCase()));
  const key = q.questions.map((x) => ({ id: x.id, topic: x.topic, answer: x.answer, student: answers[x.id] ?? null }));
  const r = await runAgent({
    label,
    model,
    effort: "low",
    instructions: GRADE_RULES,
    chapter,
    task: `Questions:\n${JSON.stringify(q.questions.map(({ id, question, choices }) => ({ id, question, choices })))}\n\nAnswer key and the student's answers:\n${JSON.stringify(key)}`,
    maxRounds: MAX_ROUNDS,
    allowedTopics: topics,
    tools: ["save_result"],
    // The code knows the right result for every question; save_result accepts only those.
    expected: key.map((k) => ({ topic: k.topic.trim().toLowerCase(), correct: k.student === k.answer })),
  });
  const saved = r.toolCalls.filter((t) => t.name === "save_result" && !t.error).map((t) => t.input as { topic: string; correct: boolean });
  const right = key.filter((k) => k.student === k.answer).length;
  const savedRight = saved.filter((t) => t.correct).length;
  const mismatch = saved.length !== key.length || savedRight !== right ? `agent saved ${saved.length} results (${savedRight} right); the key says ${key.length} (${right} right)` : null;
  // The score shown is computed here, not taken from the model. Its note is shown only if it passes the guard.
  const unsafe = textErrors(r.text, "note");
  const note = `Score: ${right}/${key.length}.` + (unsafe.length ? " (The coach's note was withheld: it failed the safety checks.)" : `\n${r.text}`);
  return { note, mismatch, saved, usage: r.usage };
}
