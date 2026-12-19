// Offline tests for the eval code checks.
import { test } from "node:test";
import assert from "node:assert/strict";
import { codeChecks, messify, type Case } from "../evals/checks.ts";
import type { Quiz } from "../src/schema.ts";

const q = (id: string, topic: string, answer: "A" | "B" | "C" | "D", choices = ["a", "b", "c", "d"]) => ({ id, question: "?", choices, answer, topic, explanation: "" });
const base: Case = { id: "t", kind: "easy", chapter: "x.md", count: 4 };

test("all answers on one letter fails", () => {
  const quiz: Quiz = { questions: ["q1", "q2", "q3", "q4"].map((id) => q(id, "t", "B")) };
  assert.deepEqual(codeChecks(base, quiz, false), ["every answer is the same letter"]);
});

test("weak topics must fill half the quiz, and get_weak_topics must be called", () => {
  const c: Case = { ...base, weak: [{ topic: "Hooks", correct: 0, total: 2 }] };
  const quiz: Quiz = { questions: [q("q1", "hooks", "A"), q("q2", "other", "B"), q("q3", "other", "C"), q("q4", "other", "D")] };
  assert.deepEqual(codeChecks(c, quiz, false), ["did not call get_weak_topics", "only 1/4 questions on weak topics"]);
  quiz.questions[1].topic = "HOOKS ";
  assert.deepEqual(codeChecks(c, quiz, true), []);
});

test("a topic at 70 % or more is not weak", () => {
  const c: Case = { ...base, weak: [{ topic: "x", correct: 3, total: 4 }] };
  const quiz: Quiz = { questions: [q("q1", "a", "A"), q("q2", "b", "B"), q("q3", "c", "C"), q("q4", "d", "D")] };
  assert.deepEqual(codeChecks(c, quiz, true), []);
});

test("empty or repeated choices fail", () => {
  const quiz: Quiz = { questions: [q("q1", "t", "A", ["a", " ", "c", "d"]), q("q2", "t", "B"), q("q3", "t", "C"), q("q4", "t", "D")] };
  assert.deepEqual(codeChecks(base, quiz, false), ["q1: empty choice"]);
  quiz.questions[0].choices = ["a", "A", "c", "d"];
  assert.deepEqual(codeChecks(base, quiz, false), ["q1: two identical choices"]);
});

test("messify is deterministic and changes the text", () => {
  const t = "# Title\n\nSome words that are long enough to swap letters inside them.\n## Next\nMore text here.";
  assert.equal(messify(t), messify(t));
  assert.notEqual(messify(t), t);
});
