import { z } from "zod";
import { textErrors } from "./guard.ts";
import { Topic } from "./tools.ts";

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
    if (!Topic.safeParse(x.topic).success) errors.push(`${x.id}: topic "${x.topic.slice(0, 40)}" is not a plain short name`);
    if (!x.question.trim()) errors.push(`${x.id}: empty question`);
    for (const [field, text] of [["question", x.question], ["explanation", x.explanation], ["topic", x.topic], ...x.choices.map((c, i) => [`choice ${"ABCD"[i]}`, c])]) {
      errors.push(...textErrors(text, `${x.id} ${field}`));
    }
  }
  if (q.questions.length >= 4 && new Set(q.questions.map((x) => x.answer)).size === 1) errors.push("every answer is the same letter");
  return errors;
}

export const Answers = z.record(z.string(), z.enum(["A", "B", "C", "D"]));
