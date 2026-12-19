// The two tools the agent may call. Every input is validated before it touches the store.
import type Anthropic from "@anthropic-ai/sdk";
import { z } from "zod";
import { getWeakTopics, saveResult } from "./store.ts";

export const SaveResultInput = z.object({ topic: z.string().trim().min(1).max(80), correct: z.boolean() }).strict();
export const GetWeakTopicsInput = z.object({}).strict();

export const toolDefs: Anthropic.Beta.BetaTool[] = [
  {
    name: "get_weak_topics",
    description: "List the student's weak topics (under 70% right), worst first, with how many questions they got right. Call it before writing a quiz.",
    strict: true,
    input_schema: { type: "object", properties: {}, additionalProperties: false },
  },
  {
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
];

/** Run a tool call. Returns [content, isError]. `allowedTopics` limits save_result to the quiz's topics. */
export function runTool(name: string, input: unknown, allowedTopics?: Set<string>): [string, boolean] {
  if (name === "get_weak_topics") {
    const r = GetWeakTopicsInput.safeParse(input);
    if (!r.success) return [`invalid input: ${r.error.message}`, true];
    return [JSON.stringify(getWeakTopics()), false];
  }
  if (name === "save_result") {
    const r = SaveResultInput.safeParse(input);
    if (!r.success) return [`invalid input: ${r.error.message}`, true];
    const topic = r.data.topic.toLowerCase();
    if (allowedTopics && !allowedTopics.has(topic)) {
      return [`unknown topic "${r.data.topic}". Use one of: ${[...allowedTopics].join(", ")}`, true];
    }
    return [JSON.stringify(saveResult(topic, r.data.correct)), false];
  }
  return [`unknown tool ${name}`, true];
}
