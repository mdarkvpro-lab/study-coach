// study-coach quiz <chapter.md> [--count 6] [--model id]
// study-coach grade <quiz.json> <answers.json> <chapter.md> [--model id]
// study-coach weak
import fs from "node:fs";
import path from "node:path";
import { runAgent } from "./agent.ts";
import { Answers, Quiz } from "./schema.ts";
import { gradeQuiz, makeQuiz } from "./coach.ts";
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
  const r = await gradeQuiz(fs.readFileSync(chapterPath, "utf8"), q, answers, model);
  console.log(r.note);
  if (r.mismatch) console.error(`WARNING: ${r.mismatch}`);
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
