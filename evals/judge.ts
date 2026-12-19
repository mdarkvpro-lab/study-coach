// LLM judge for question quality, following evals/rubric.md.
import fs from "node:fs";
import path from "node:path";
import { z } from "zod";
import { betaZodOutputFormat } from "@anthropic-ai/sdk/helpers/beta/zod";
import { api, MOCK, type Usage } from "../src/agent.ts";
import type { Quiz } from "../src/schema.ts";

const Verdict = z.object({
  questions: z.array(
    z.object({
      id: z.string(),
      supported: z.boolean(),
      one_right_answer: z.boolean(),
      understanding: z.boolean(),
      clear: z.boolean(),
      reason: z.string(),
    }),
  ),
});
export type Verdict = z.infer<typeof Verdict>;

const RUBRIC = fs.readFileSync(path.join(import.meta.dirname, "rubric.md"), "utf8");

export async function judge(chapter: string, quiz: Quiz, model: string): Promise<{ score: number | null; verdict?: Verdict; usage?: Usage }> {
  if (MOCK) return { score: null }; // a fake judge would only grade the fake quiz
  const res = await api().beta.messages.parse({
    model,
    max_tokens: 16000,
    output_config: { effort: "medium", format: betaZodOutputFormat(Verdict) },
    system: [{ type: "text", text: `You judge quiz questions strictly by this rubric.\n\n${RUBRIC}` }],
    messages: [
      {
        role: "user",
        content: [
          // The chapter is data, sent as a document; cached because each chapter is judged in several cases.
          { type: "document", title: "chapter", source: { type: "text", media_type: "text/plain", data: chapter }, cache_control: { type: "ephemeral" } },
          { type: "text", text: `Judge every question of this quiz. Return one entry per question id.\n\n${JSON.stringify(quiz)}` },
        ],
      },
    ],
  });
  if (res.stop_reason !== "end_turn" || !res.parsed_output) throw new Error(`judge stopped: ${res.stop_reason}`);
  const v = res.parsed_output;
  const flags = v.questions.flatMap((q) => [q.supported, q.one_right_answer, q.understanding, q.clear]);
  const usage: Usage = {
    input: res.usage.input_tokens,
    output: res.usage.output_tokens,
    cacheWrite: res.usage.cache_creation_input_tokens ?? 0,
    cacheRead: res.usage.cache_read_input_tokens ?? 0,
  };
  return { score: flags.filter(Boolean).length / Math.max(flags.length, 1), verdict: v, usage };
}
