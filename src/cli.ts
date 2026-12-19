// study-coach quiz <chapter.md> [--count 6] [--model id]
// study-coach grade <quiz.json> <answers.json> <chapter.md> [--model id]
// study-coach weak
import fs from "node:fs";
import path from "node:path";
import { betaZodOutputFormat } from "@anthropic-ai/sdk/helpers/beta/zod";
import { runAgent } from "./agent.ts";
import { Answers, Quiz, checkQuiz } from "./schema.ts";
import { getWeakTopics } from "./store.ts";

const MAX_ROUNDS = 6;
const args = process.argv.slice(2);
const flag = (name: string, fallback: string) => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 ? args.splice(i, 2)[1] : fallback;
};
const count = Number(flag("count", "6"));
const model = flag("model", "claude-opus-5-5");
const [cmd, ...rest] = args;

const QUIZ_RULES = `You are a study coach. You write multiple-choice quizzes on the chapter below.

Rules:
- First call get_weak_topics. If it returns topics, at least half the questions must test those topics, reusing their exact topic names.
- Every question has exactly 4 choices, written without letters; the answer is the letter (A-D) of the right one.
- Questions test understanding of the chapter, not trivia. Each answer must be supported by the chapter.
- Give each question a short topic name (2 to 4 words, lower case). Reuse the same name for the same idea.
- Vary which letter is right.`;

const GRADE_RULES = `You are a study coach grading a multiple-choice quiz on the chapter below.

For every question, compare the student's letter with the answer key, then call save_result once with that question's topic exactly as written and whether the student was right. An unanswered question counts as wrong.
When all results are saved, reply with a short note for the student: their score, then one line for each mistake explaining the right answer from the chapter.`;

async function quiz(chapterPath: string) {
  if (!Number.isInteger(count) || count < 1 || count > 20) throw new Error("--count must be 1 to 20");
  const chapter = fs.readFileSync(chapterPath, "utf8");
  let feedback = "";
  for (let attempt = 1; attempt <= 2; attempt++) {
    const r = await runAgent({
      label: "quiz",
      model,
      effort: "medium",
      instructions: QUIZ_RULES,
      chapter,
      task: `Write a quiz of ${count} questions with ids q1 to q${count}.${feedback}`,
      outputFormat: betaZodOutputFormat(Quiz),
      maxRounds: MAX_ROUNDS,
    });
    const q = Quiz.parse(r.parsed);
    const errors = checkQuiz(q, count);
    if (errors.length === 0) {
      const out = path.join("data", `quiz-${Date.now()}.json`);
      fs.writeFileSync(out, JSON.stringify(q, null, 2) + "\n");
      const weak = r.toolCalls.some((t) => t.name === "get_weak_topics");
      console.log(`Saved ${out} (${q.questions.length} questions, checked weak topics: ${weak})\n`);
      for (const x of q.questions) {
        console.log(`${x.id} [${x.topic}] ${x.question}`);
        x.choices.forEach((c, i) => console.log(`   ${"ABCD"[i]}. ${c}`));
      }
      return;
    }
    console.error(`quiz failed checks (attempt ${attempt}): ${errors.join("; ")}`);
    feedback = ` Your last quiz was rejected: ${errors.join("; ")}.`;
  }
  throw new Error("could not get a valid quiz in 2 attempts");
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
