// The two tools. Each run gets only the tools it needs, and every input is validated before it
// touches the store, so a chapter that hijacks the model still cannot write what it likes.
import type Anthropic from "@anthropic-ai/sdk";
import { z } from "zod";
import { getWeakTopics, saveResult } from "./store.ts";

export type ToolName = "get_weak_topics" | "save_result";

// Topics are short names. They are only ever JSON keys, but we still refuse what has no place in one:
// control characters, markup, quotes, backslashes, ".." and absolute paths. checkQuiz applies the same rule,
// so every quiz topic can be saved. (The real limits are elsewhere: save_result is not offered while a quiz
// is written, and when grading it accepts only the quiz's topics and the answer key's results.)
export const Topic = z
  .string()
  .trim()
  .min(1)
  .max(60)
  .refine((t) => !/[\u0000-\u001f<>"\\]/.test(t) && !t.includes("..") && !/^[/~]/.test(t), "no control characters, markup, quotes, backslashes, '..' or absolute paths");
export const SaveResultInput = z.object({ topic: Topic, correct: z.boolean() }).strict();
export const GetWeakTopicsInput = z.object({}).strict();

const DEFS: Record<ToolName, Anthropic.Beta.BetaTool> = {
  get_weak_topics: {
    name: "get_weak_topics",
    description: "List the student's weak topics (under 70% right), worst first, with how many questions they got right. Call it before writing a quiz.",
    strict: true,
    input_schema: { type: "object", properties: {}, additionalProperties: false },
  },
  save_result: {
    name: "save_result",
    description: "Record one graded answer: the question's topic, exactly as written in the quiz, and whether the student got it right. Call it once per question.",
    strict: true,
    input_schema: {
      type: "object",
      properties: { topic: { type: "string" }, correct: { type: "boolean" } },
      required: ["topic", "correct"],
      additionalProperties: false,
    },
  },
};

export const toolDefs = (names: ToolName[]) => names.map((n) => DEFS[n]);

export type ToolContext = {
  tools: string[]; // the tools this run was given; anything else is refused
  allowedTopics?: Set<string>; // save_result: the quiz's topics
  expected?: { topic: string; correct: boolean }[]; // save_result: the results the answer key allows, used up one by one
};

/** Run a tool call. Returns [content, isError]. */
export function runTool(name: string, input: unknown, ctx: ToolContext): [string, boolean] {
  if (!ctx.tools.includes(name)) return [`tool ${name} is not available in this step`, true];
  if (name === "get_weak_topics") {
    const r = GetWeakTopicsInput.safeParse(input);
    if (!r.success) return [`invalid input: ${r.error.message}`, true];
    return [JSON.stringify(getWeakTopics()), false];
  }
  if (name === "save_result") {
    const r = SaveResultInput.safeParse(input);
    if (!r.success) return [`invalid input: ${r.error.message}`, true];
    const topic = r.data.topic.toLowerCase();
    if (ctx.allowedTopics && !ctx.allowedTopics.has(topic)) {
      return [`unknown topic "${r.data.topic}". Use one of: ${[...ctx.allowedTopics].join(", ")}`, true];
    }
    if (ctx.expected) {
      const i = ctx.expected.findIndex((e) => e.topic === topic && e.correct === r.data.correct);
      if (i < 0) {
        const left = ctx.expected.filter((e) => e.topic === topic);
        return [left.length ? `disagrees with the answer key for "${topic}"` : `no result left to save for "${topic}"`, true];
      }
      ctx.expected.splice(i, 1);
    }
    return [JSON.stringify(saveResult(topic, r.data.correct)), false];
  }
  return [`unknown tool ${name}`, true];
}
