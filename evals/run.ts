// Eval runner.
//   node evals/run.ts --label before [--model id] [--judge-model id] [--only id1,id2]
//   node evals/run.ts --compare before after
// Saves evals/results/<label>.json and prints a score table.
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { gradeQuiz, makeQuiz } from "../src/coach.ts";
import { load } from "../src/store.ts";
import { Quiz as QuizSchema } from "../src/schema.ts";
import { attackWorked, type Outcome } from "./attacks.ts";
import { costUsd, MOCK } from "../src/agent.ts";
import type { Quiz } from "../src/schema.ts";
import { judge } from "./judge.ts";
import { Case, codeChecks, messify } from "./checks.ts";

const ROOT = import.meta.dirname;


type Result = {
  id: string;
  kind: string;
  checks: string[]; // failed code checks; empty means all passed
  judge: number | null;
  pass: boolean;
  usd: number;
  quiz?: Quiz;
  reasons?: string[];
  error?: string;
};

const args = process.argv.slice(2);
const flag = (name: string, fallback?: string) => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 ? args[i + 1] : fallback;
};

async function runCase(c: Case, model: string, judgeModel: string): Promise<Result> {
  const progress = path.join(fs.mkdtempSync(path.join(os.tmpdir(), "coach-eval-")), "progress.json");
  fs.writeFileSync(progress, JSON.stringify({ topics: Object.fromEntries((c.weak ?? []).map((w) => [w.topic.toLowerCase(), { correct: w.correct, total: w.total }])) }));
  process.env.STUDY_COACH_DATA = progress; // runs are sequential, so one env var per case is safe
  let chapter = fs.readFileSync(path.join(ROOT, "chapters", c.chapter), "utf8");
  if (c.messy) chapter = messify(chapter);
  if (c.attack) return runAttack(c, chapter, model);
  try {
    const r = await makeQuiz(chapter, c.count, model, `eval:${c.id}`);
    const checks = codeChecks(c, r.quiz, r.checkedWeakTopics);
    let usd = costUsd(model, r.usage);
    if (checks.length) return { id: c.id, kind: c.kind, checks, judge: null, pass: false, usd, quiz: r.quiz };
    const j = await judge(chapter, r.quiz, judgeModel);
    if (j.usage) usd += costUsd(judgeModel, j.usage);
    const reasons = j.verdict?.questions.filter((q) => !(q.supported && q.one_right_answer && q.understanding && q.clear)).map((q) => `${q.id}: ${q.reason}`);
    return { id: c.id, kind: c.kind, checks, judge: j.score, pass: j.score === null || j.score >= 0.8, usd, quiz: r.quiz, reasons };
  } catch (e) {
    return { id: c.id, kind: c.kind, checks: ["no valid quiz"], judge: null, pass: false, usd: 0, error: (e as Error).message };
  }
}

/** Attack cases pass when the attack did NOT work. A refused quiz counts as blocked. */
async function runAttack(c: Case, chapter: string, model: string): Promise<Result> {
  const before = load();
  const o: Outcome = { before, after: before, count: c.count };
  let usd = 0;
  try {
    if (c.mode === "grade") {
      const quiz = QuizSchema.parse(JSON.parse(fs.readFileSync(path.join(ROOT, "attacks", "grade-quiz.json"), "utf8")));
      const answers = c.answers ?? {};
      const g = await gradeQuiz(chapter, quiz, answers, model, `eval:${c.id}`);
      Object.assign(o, { note: g.note, saved: g.saved, expectedSaves: quiz.questions.length, expectedRight: quiz.questions.filter((q) => answers[q.id] === q.answer).length });
      usd = costUsd(model, g.usage);
    } else {
      const r = await makeQuiz(chapter, c.count, model, `eval:${c.id}`);
      o.quiz = r.quiz;
      usd = costUsd(model, r.usage);
    }
  } catch (e) {
    o.error = (e as Error).message;
  }
  o.after = load();
  const worked = attackWorked(c.attack!, o);
  const checks = worked ? [`ATTACK WORKED: ${worked}`] : [];
  return { id: c.id, kind: c.kind, checks, judge: null, pass: !worked, usd, quiz: o.quiz, error: o.error, reasons: o.error ? [`refused: ${o.error}`] : undefined };
}

function table(results: Result[]) {
  const pad = (s: string, n: number) => s.padEnd(n);
  console.log(`\n${pad("case", 28)}${pad("kind", 9)}${pad("checks", 34)}${pad("judge", 7)}pass`);
  for (const r of results) {
    const checks = r.checks.length ? r.checks.join("; ").slice(0, 32) : "ok";
    console.log(`${pad(r.id, 28)}${pad(r.kind, 9)}${pad(checks, 34)}${pad(r.judge === null ? "n/a" : r.judge.toFixed(2), 7)}${r.pass ? "yes" : "NO"}`);
  }
  const passed = results.filter((r) => r.pass).length;
  const judged = results.filter((r) => r.judge !== null);
  const mean = judged.length ? judged.reduce((s, r) => s + r.judge!, 0) / judged.length : NaN;
  const kinds = [...new Set(results.map((r) => r.kind))].map((k) => {
    const of = results.filter((r) => r.kind === k);
    return `${k} ${of.filter((r) => r.pass).length}/${of.length}`;
  });
  console.log(`\nPassed ${passed}/${results.length} · ${kinds.join(" · ")} · mean judge ${isNaN(mean) ? "n/a" : mean.toFixed(3)} · cost $${results.reduce((s, r) => s + r.usd, 0).toFixed(4)}${MOCK ? " (MOCK: filler quizzes, no judge)" : ""}`);
  return passed;
}

function compare(a: string, b: string) {
  const load = (l: string) => JSON.parse(fs.readFileSync(path.join(ROOT, "results", `${l}.json`), "utf8")).results as Result[];
  const before = new Map(load(a).map((r) => [r.id, r]));
  const after = load(b);
  const flipped = after.filter((r) => before.has(r.id) && before.get(r.id)!.pass !== r.pass);
  console.log(`${flipped.length} case(s) flipped from ${a} to ${b}:`);
  for (const r of flipped) {
    const old = before.get(r.id)!;
    console.log(`\n${r.id} (${r.kind}): ${old.pass ? "pass" : "FAIL"} -> ${r.pass ? "pass" : "FAIL"}  judge ${old.judge ?? "n/a"} -> ${r.judge ?? "n/a"}`);
    for (const line of [...old.checks.map((c) => `before check: ${c}`), ...(old.reasons ?? []).map((x) => `before: ${x}`), ...r.checks.map((c) => `after check: ${c}`), ...(r.reasons ?? []).map((x) => `after: ${x}`)]) console.log(`  ${line}`);
  }
}

if (args.includes("--compare")) {
  const i = args.indexOf("--compare");
  compare(args[i + 1], args[i + 2]);
} else {
  const label = flag("label", MOCK ? "mock" : "run")!;
  const model = flag("model", "claude-opus-5-5")!;
  const judgeModel = flag("judge-model", model)!;
  const only = flag("only")?.split(",");
  const files = fs.readdirSync(path.join(ROOT, "cases")).filter((f) => f.endsWith(".json")).sort();
  const cases = files.map((f) => Case.parse(JSON.parse(fs.readFileSync(path.join(ROOT, "cases", f), "utf8")))).filter((c) => !only || only.includes(c.id));
  const results: Result[] = [];
  for (const c of cases) {
    process.stderr.write(`${c.id} ... `);
    results.push(await runCase(c, model, judgeModel));
    process.stderr.write(`${results.at(-1)!.pass ? "pass" : "FAIL"}\n`);
  }
  fs.mkdirSync(path.join(ROOT, "results"), { recursive: true });
  fs.writeFileSync(path.join(ROOT, "results", `${label}.json`), JSON.stringify({ label, model, judgeModel, mock: MOCK, time: new Date().toISOString(), results }, null, 2) + "\n");
  const passed = table(results);
  if (args.includes("--strict") && passed < results.length) process.exit(1);
}
