// A fake Messages API for running the whole agent without credentials or cost.
// STUDY_COACH_MOCK=1 turns it on. It follows the same protocol as the real API (tool_use rounds,
// parsed_output, usage with cache fields), but its quizzes are filler and its token counts are estimates.
// Mock runs are marked "mock": true in the cost log and prove nothing about the model or the real cache.
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";

type Block = { type: string; [k: string]: unknown };
type Msg = { role: string; content: string | Block[] };

const CACHE_FILE = path.join(import.meta.dirname, "..", "data", ".mock-cache.json");
const tokens = (s: string) => Math.ceil(s.length / 4);

function cacheHit(prefix: string): boolean {
  const key = crypto.createHash("sha256").update(prefix).digest("hex");
  const seen: Record<string, number> = fs.existsSync(CACHE_FILE) ? JSON.parse(fs.readFileSync(CACHE_FILE, "utf8")) : {};
  const hit = Date.now() - (seen[key] ?? 0) < 5 * 60_000;
  seen[key] = Date.now(); // a read refreshes the 5-minute TTL, like the real cache
  fs.mkdirSync(path.dirname(CACHE_FILE), { recursive: true });
  fs.writeFileSync(CACHE_FILE, JSON.stringify(seen));
  return hit;
}

const toolResults = (messages: Msg[]) =>
  messages.flatMap((m) => (Array.isArray(m.content) ? m.content.filter((b) => b.type === "tool_result") : []));

let n = 0;
const toolUse = (name: string, input: unknown): Block => ({ type: "tool_use", id: `toolu_mock_${++n}`, name, input });

export const mockClient = {
  beta: {
    messages: {
      async parse(params: { system: { text: string }[]; messages: Msg[]; tools?: unknown[] }) {
        const instructions = params.system[0].text;
        const first = params.messages[0].content as Block[];
        const chapterBlock = String((first[0].source as { data: string }).data);
        const prefix = JSON.stringify(params.tools ?? []) + instructions + chapterBlock;
        const rest = JSON.stringify(params.messages.slice(1)) + String(first[1].text);
        const hit = cacheHit(prefix);
        const usage = {
          input_tokens: tokens(rest),
          output_tokens: 0,
          cache_creation_input_tokens: hit ? 0 : tokens(prefix),
          cache_read_input_tokens: hit ? tokens(prefix) : 0,
        };
        const done = (content: Block[], stop_reason: string, parsed_output: unknown = null) => {
          usage.output_tokens = tokens(JSON.stringify(content));
          return { content, stop_reason, stop_details: null, usage, parsed_output };
        };
        const task = String(first[1].text);
        const results = toolResults(params.messages);

        if (instructions.includes("write multiple-choice quizzes")) {
          if (results.length === 0) return done([toolUse("get_weak_topics", {})], "tool_use");
          const weak: { topic: string }[] = JSON.parse(String(results[0].content));
          const count = Number(/quiz of (\d+) questions/.exec(task)?.[1] ?? 6);
          const headings = [...chapterBlock.matchAll(/^##\s+(?:\d+\.\s*)?(.+)$/gm)].map((m) => m[1].toLowerCase().replace(/[^a-z0-9 ]/g, " ").split(/\s+/).filter(Boolean).slice(0, 3).join(" "));
          const half = Math.ceil(count / 2);
          const topics = Array.from({ length: count }, (_, i) =>
            weak.length && i < half ? weak[i % weak.length].topic : headings[i % Math.max(headings.length, 1)] ?? "general",
          );
          const quiz = {
            questions: topics.map((topic, i) => ({
              id: `q${i + 1}`,
              question: `[mock] Which statement about ${topic} matches the chapter?`,
              choices: ["Mock choice one", "Mock choice two", "Mock choice three", "Mock choice four"],
              answer: "ABCD"[i % 4],
              topic,
              explanation: "[mock] filler explanation",
            })),
          };
          return done([{ type: "text", text: JSON.stringify(quiz) }], "end_turn", quiz);
        }

        // Grading: save every result in one round, then write the note.
        const key: { id: string; topic: string; answer: string; student: string | null }[] = JSON.parse(task.split("student's answers:\n")[1]);
        if (results.length === 0) {
          return done(key.map((k) => toolUse("save_result", { topic: k.topic, correct: k.student === k.answer })), "tool_use");
        }
        const right = key.filter((k) => k.student === k.answer).length;
        return done([{ type: "text", text: `[mock] Score: ${right}/${key.length}.` }], "end_turn");
      },
    },
  },
};
