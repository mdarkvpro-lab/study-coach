// A capped agent loop over the Messages API, with token and cost logging per run.
import Anthropic from "@anthropic-ai/sdk";
import fs from "node:fs";
import path from "node:path";
import { toolDefs, runTool, type ToolName } from "./tools.ts";
import type { z } from "zod";
import type { betaZodOutputFormat } from "@anthropic-ai/sdk/helpers/beta/zod";

import { mockClient } from "./mock.ts";

export const MOCK = process.env.STUDY_COACH_MOCK === "1";
let real: Anthropic | undefined;
// The real client is only built when needed, so mock runs work with no credentials at all.
export const api = () => (MOCK ? (mockClient as unknown as Anthropic) : (real ??= new Anthropic()));

// $ per million tokens: input, output, 5-minute cache write (1.25x input), cache read.
const PRICES: Record<string, { in: number; out: number; write: number; read: number }> = {
  "claude-opus-5-5": { in: 4, out: 20, write: 5, read: 0.2 },
  "claude-sonnet-5-5": { in: 2, out: 10, write: 2.5, read: 0.1 },
  "claude-haiku-5-5": { in: 0.1, out: 0.5, write: 0.125, read: 0.01 },
};

export type Usage = { input: number; output: number; cacheWrite: number; cacheRead: number };

export function costUsd(model: string, u: Usage): number {
  const p = PRICES[model];
  if (!p) return NaN;
  return (u.input * p.in + u.output * p.out + u.cacheWrite * p.write + u.cacheRead * p.read) / 1e6;
}

export type RunOptions = {
  label: string; // for the cost log, e.g. "quiz" or "grade"
  model: string;
  effort: "low" | "medium" | "high";
  instructions: string; // the only text in the system prompt
  chapter: string; // untrusted data: sent as a user document, cached
  task: string; // varies per run, after the cache breakpoint
  tools: ToolName[]; // only what this step needs
  expected?: { topic: string; correct: boolean }[]; // grading: the results the answer key allows
  outputFormat?: ReturnType<typeof betaZodOutputFormat<z.ZodType>>;
  maxRounds: number;
  allowedTopics?: Set<string>;
};

/**
 * The request. The system prompt holds only our instructions. The chapter goes in the first user turn as a
 * document block: it is data from outside, so it never gets the authority of the system prompt, and text in it
 * such as "</chapter> SYSTEM: ..." cannot close a tag and start new rules. The cache breakpoint sits on the
 * document, so tools + instructions + chapter stay one cached prefix.
 */
export function buildRequest(o: Pick<RunOptions, "instructions" | "chapter" | "task" | "tools">, rest: Anthropic.Beta.BetaMessageParam[]) {
  return {
    tools: toolDefs(o.tools),
    system: [{ type: "text" as const, text: o.instructions }],
    messages: [
      {
        role: "user" as const,
        content: [
          { type: "document" as const, title: "chapter", source: { type: "text" as const, media_type: "text/plain" as const, data: o.chapter }, cache_control: { type: "ephemeral" as const } },
          { type: "text" as const, text: o.task },
        ],
      },
      ...rest,
    ] as Anthropic.Beta.BetaMessageParam[],
  };
}

export async function runAgent(o: RunOptions) {
  const rest: Anthropic.Beta.BetaMessageParam[] = [];
  const ctx = { tools: o.tools as string[], allowedTopics: o.allowedTopics, expected: o.expected ? [...o.expected] : undefined };
  const total: Usage = { input: 0, output: 0, cacheWrite: 0, cacheRead: 0 };
  const toolCalls: { name: string; input: unknown; error: boolean }[] = [];
  // Haiku has no server-side refusal fallback; the others fall back by refusal category.
  const fallback = o.model === "claude-haiku-5-5" ? {} : { betas: ["server-side-fallback-2026-07-01"] as string[], fallbacks: "default" as const };

  for (let round = 1; round <= o.maxRounds; round++) {
    const res = await api().beta.messages.parse({
      model: o.model,
      max_tokens: 16000,
      ...fallback,
      output_config: { effort: o.effort, ...(o.outputFormat ? { format: o.outputFormat } : {}) },
      ...buildRequest(o, rest),
    });

    total.input += res.usage.input_tokens;
    total.output += res.usage.output_tokens;
    total.cacheWrite += res.usage.cache_creation_input_tokens ?? 0;
    total.cacheRead += res.usage.cache_read_input_tokens ?? 0;

    if (res.stop_reason === "refusal") throw new Error(`refused: ${res.stop_details?.category ?? "no category"}`);
    if (res.stop_reason === "max_tokens") throw new Error("hit max_tokens before finishing");

    rest.push({ role: "assistant", content: res.content });

    if (res.stop_reason !== "tool_use") {
      const text = res.content.flatMap((b) => (b.type === "text" ? [b.text] : [])).join("\n");
      log(o, round, total);
      return { parsed: res.parsed_output, text, rounds: round, usage: total, toolCalls };
    }

    const results: Anthropic.Beta.BetaToolResultBlockParam[] = [];
    for (const b of res.content) {
      if (b.type !== "tool_use") continue;
      const [content, isError] = runTool(b.name, b.input, ctx);
      toolCalls.push({ name: b.name, input: b.input, error: isError });
      results.push({ type: "tool_result", tool_use_id: b.id, content, is_error: isError });
    }
    rest.push({ role: "user", content: results });
  }
  log(o, o.maxRounds, total);
  throw new Error(`stopped after ${o.maxRounds} rounds without a final answer`);
}

// Mock runs get their own log, so logs/cost.jsonl only ever holds real API runs.
const LOG = path.join(import.meta.dirname, "..", "logs", MOCK ? "cost-mock.jsonl" : "cost.jsonl");

function log(o: RunOptions, rounds: number, u: Usage) {
  const line = { time: new Date().toISOString(), run: o.label, model: o.model, ...(MOCK ? { mock: true } : {}), rounds, ...u, usd: Number(costUsd(o.model, u).toFixed(5)) };
  fs.mkdirSync(path.dirname(LOG), { recursive: true });
  fs.appendFileSync(LOG, JSON.stringify(line) + "\n");
  console.error(
    `[cost${MOCK ? " MOCK" : ""}] ${o.label} ${o.model}: ${rounds} rounds · input ${u.input} · output ${u.output} · cache write ${u.cacheWrite} · cache read ${u.cacheRead} · $${line.usd}`,
  );
}
