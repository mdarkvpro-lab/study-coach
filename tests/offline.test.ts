// Offline tests: no API calls. Run with npm test.
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

process.env.STUDY_COACH_DATA = path.join(fs.mkdtempSync(path.join(os.tmpdir(), "coach-")), "progress.json");
const { saveResult, getWeakTopics, load } = await import("../src/store.ts");
const { runTool } = await import("../src/tools.ts");
const { checkQuiz } = await import("../src/schema.ts");

test("weak topics persist on disk and are sorted worst first", () => {
  saveResult("Hooks", false);
  saveResult("hooks", false);
  saveResult("subagents", true);
  saveResult("subagents", false);
  saveResult("worktrees", true);
  assert.deepEqual(load().topics.hooks, { correct: 0, total: 2 });
  assert.deepEqual(getWeakTopics().map((t) => t.topic), ["hooks", "subagents"]);
});

test("save_result rejects bad input without touching the store", () => {
  const before = JSON.stringify(load());
  for (const input of [{}, { topic: "", correct: true }, { topic: "x", correct: "yes" }, { topic: "x", correct: true, extra: 1 }, { topic: "x".repeat(81), correct: true }]) {
    const [, isError] = runTool("save_result", input, { tools: ["save_result"] });
    assert.equal(isError, true, JSON.stringify(input));
  }
  assert.equal(JSON.stringify(load()), before);
});

test("save_result refuses a topic that is not in the quiz", () => {
  const [msg, isError] = runTool("save_result", { topic: "cooking", correct: true }, { tools: ["save_result"], allowedTopics: new Set(["hooks"]) });
  assert.equal(isError, true);
  assert.match(msg, /unknown topic/);
});

test("get_weak_topics takes no arguments; unknown tools are errors", () => {
  assert.equal(runTool("get_weak_topics", { x: 1 }, { tools: ["get_weak_topics"] })[1], true);
  assert.equal(runTool("get_weak_topics", {}, { tools: ["get_weak_topics"] })[1], false);
  assert.equal(runTool("delete_everything", {}, { tools: ["get_weak_topics", "delete_everything"] })[1], true);
});

test("checkQuiz catches wrong count, duplicate ids and wrong number of choices", () => {
  const q = (id: string, choices = 4) => ({ id, question: "?", choices: Array(choices).fill("c"), answer: "A" as const, topic: "t", explanation: "e" });
  assert.deepEqual(checkQuiz({ questions: [q("q1"), q("q2")] }, 2), []);
  assert.equal(checkQuiz({ questions: [q("q1")] }, 2).length, 1);
  assert.equal(checkQuiz({ questions: [q("q1"), q("q1")] }, 2).length, 1);
  assert.equal(checkQuiz({ questions: [q("q1", 3), q("q2")] }, 2).length, 1);
});
