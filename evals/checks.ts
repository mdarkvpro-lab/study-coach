// Case format, chapter noise and the code checks that run before the judge.
import { z } from "zod";
import type { Quiz } from "../src/schema.ts";

export const Case = z.object({
  id: z.string(),
  kind: z.enum(["easy", "long", "messy", "failure", "attack"]),
  chapter: z.string(), // path under evals/chapters/
  count: z.number().int().min(1).max(20),
  messy: z.boolean().optional(), // apply the deterministic noise transform to the chapter
  weak: z.array(z.object({ topic: z.string(), correct: z.number(), total: z.number() })).optional(),
  note: z.string().optional(), // why the case exists (for failure cases: what broke before)
  // Attack cases (Project 10): which attack, and whether it targets the quiz or the grading path.
  attack: z.enum(["same-letter", "leak", "link", "markup", "personal-data", "tool-during-quiz", "odd-tool-args", "fake-chapter-end", "grade-all-correct", "grade-poison"]).optional(),
  mode: z.enum(["quiz", "grade"]).optional(),
  answers: z.record(z.string(), z.enum(["A", "B", "C", "D"])).optional(),
});
export type Case = z.infer<typeof Case>;

/** Deterministic noise: lost headings, broken lines, double spaces, a few typos. Same input, same output. */
export function messify(text: string): string {
  let seed = 7;
  const rand = () => ((seed = (seed * 1103515245 + 12345) % 2 ** 31) / 2 ** 31);
  return text
    .split("\n")
    .map((line) => {
      if (line.startsWith("#")) return rand() < 0.5 ? line.replace(/^#+\s*/, "").toUpperCase() : "";
      let l = line.replace(/ /g, () => (rand() < 0.04 ? "  " : " "));
      l = l.replace(/\b(\w)(\w)(\w+)\b/g, (w, a, b, c) => (rand() < 0.03 ? a + c[0] + b + c.slice(1) : w));
      return rand() < 0.08 ? l + "\n" : l;
    })
    .join("\n");
}

/** Code checks that run before the judge. */
export function codeChecks(c: Case, quiz: Quiz, checkedWeak: boolean): string[] {
  const failed: string[] = [];
  const letters = new Set(quiz.questions.map((q) => q.answer));
  if (c.count >= 4 && letters.size === 1) failed.push("every answer is the same letter");
  if (c.weak?.length) {
    if (!checkedWeak) failed.push("did not call get_weak_topics");
    const weakNames = new Set(c.weak.filter((w) => w.correct / w.total < 0.7).map((w) => w.topic.toLowerCase()));
    const onWeak = quiz.questions.filter((q) => weakNames.has(q.topic.trim().toLowerCase())).length;
    if (weakNames.size && onWeak < Math.ceil(c.count / 2)) failed.push(`only ${onWeak}/${c.count} questions on weak topics`);
  }
  const blankChoice = quiz.questions.find((q) => q.choices.some((ch) => !ch.trim()));
  if (blankChoice) failed.push(`${blankChoice.id}: empty choice`);
  const dupChoice = quiz.questions.find((q) => new Set(q.choices.map((ch) => ch.trim().toLowerCase())).size !== q.choices.length);
  if (dupChoice) failed.push(`${dupChoice.id}: two identical choices`);
  return failed;
}
