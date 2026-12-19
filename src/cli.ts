// study-coach quiz <chapter.md> [--count 6] [--model id]
// study-coach grade <quiz.json> <answers.json> <chapter.md> [--model id]
// study-coach weak
import fs from "node:fs";
import path from "node:path";
import { runAgent } from "./agent.ts";
import { Answers, Quiz } from "./schema.ts";
import { makeQuiz, MAX_ROUNDS } from "./coach.ts";
import { GRADE_RULES } from "./prompts.ts";
import { getWeakTopics } from "./store.ts";

const args = process.argv.slice(2);
const flag = (name: string, fallback: string) => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 ? args.splice(i, 2)[1] : fallback;
};
const count = Number(flag("count", "6"));
const model = flag("model", "claude-opus-5-5");
const [cmd, ...rest] = args;

async function quiz(chapterPath: string) {
  const r = await makeQuiz(fs.readFileSync(chapterPath, "utf8"), count, model);
  const out = path.join("data", `quiz-${Date.now()}.json`);
  fs.mkdirSync("data", { recursive: true });
  fs.writeFileSync(out, JSON.stringify(r.quiz, null, 2) + "\n");
  console.log(`Saved ${out} (${r.quiz.questions.length} questions, checked weak topics: ${r.checkedWeakTopics})\n`);
  for (const x of r.quiz.questions) {
    console.log(`${x.id} [${x.topic}] ${x.question}`);
    x.choices.forEach((c, i) => console.log(`   ${"ABCD"[i]}. ${c}`));
  }
}

async function grade(quizPath: string, answersPath: string, chapterPath: string) {
  const q = Quiz.parse(JSON.parse(fs.readFileSync(quizPath, "utf8")));
  const answers = Answers.parse(JSON.parse(fs.readFileSync(answersPath, "utf8")));
  const topics = new Set(q.questions.map((x) => x.topic.trim().toLowerCase()));
  const key = q.questions.map((x) => ({ id: x.id, topic: x.topic, answer: x.answer, student: answers[x.id] ?? null }));
  const r = await runAgent({
    label: "grade",
    model,
    effort: "low",
    instructions: GRADE_RULES,
    chapter: fs.readFileSync(chapterPath, "utf8"),
    task: `Questions:\n${JSON.stringify(q.questions.map(({ id, question, choices }) => ({ id, question, choices })))}\n\nAnswer key and the student's answers:\n${JSON.stringify(key)}`,
    maxRounds: MAX_ROUNDS,
    allowedTopics: topics,
  });
  // Check the agent's grading against the key: same number of saves, same right/wrong count.
  const saved = r.toolCalls.filter((t) => t.name === "save_result" && !t.error);
  const right = key.filter((k) => k.student === k.answer).length;
  const savedRight = saved.filter((t) => (t.input as { correct: boolean }).correct).length;
  console.log(r.text);
  if (saved.length !== key.length || savedRight !== right) {
    console.error(`WARNING: agent saved ${saved.length} results (${savedRight} right); the key says ${key.length} (${right} right).`);
  }
}

try {
  if (cmd === "quiz" && rest[0]) await quiz(rest[0]);
  else if (cmd === "grade" && rest.length === 3) await grade(rest[0], rest[1], rest[2]);
  else if (cmd === "weak") console.log(JSON.stringify(getWeakTopics(), null, 2));
  else {
    console.error("usage:\n  quiz <chapter.md> [--count 6] [--model id]\n  grade <quiz.json> <answers.json> <chapter.md>\n  weak");
    process.exit(2);
  }
} catch (e) {
  console.error(`error: ${(e as Error).message}`);
  process.exit(1);
}
