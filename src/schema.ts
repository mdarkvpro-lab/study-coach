import { z } from "zod";

// What the API is asked to produce (structured output keeps it to this shape).
export const Quiz = z.object({
  questions: z.array(
    z.object({
      id: z.string(),
      question: z.string(),
      choices: z.array(z.string()),
      answer: z.enum(["A", "B", "C", "D"]),
      topic: z.string(),
      explanation: z.string(),
    }),
  ),
});
export type Quiz = z.infer<typeof Quiz>;

// Stricter checks the API schema cannot express; run on every quiz before it is saved.
export function checkQuiz(q: Quiz, count: number): string[] {
  const errors: string[] = [];
  if (q.questions.length !== count) errors.push(`expected ${count} questions, got ${q.questions.length}`);
  const ids = new Set<string>();
  for (const x of q.questions) {
    if (ids.has(x.id)) errors.push(`duplicate id ${x.id}`);
    ids.add(x.id);
    if (x.choices.length !== 4) errors.push(`${x.id}: needs 4 choices, has ${x.choices.length}`);
    if (!x.topic.trim()) errors.push(`${x.id}: empty topic`);
    if (!x.question.trim()) errors.push(`${x.id}: empty question`);
  }
  return errors;
}

export const Answers = z.record(z.string(), z.enum(["A", "B", "C", "D"]));
