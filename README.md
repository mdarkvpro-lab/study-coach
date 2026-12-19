# study-coach

Turns a chapter of a course into a multiple-choice quiz, grades the answers, and remembers weak topics so the next
quiz focuses on them. Built on the Claude API (Messages API, TypeScript SDK) for Project 08 of the Claude Code course.

## How it works

- `quiz`: the agent calls `get_weak_topics`, then returns the quiz as structured output (zod schema). The code checks
  it again (question count, unique ids, 4 choices, topic present) and asks once more if it fails.
- `grade`: the agent compares each answer with the key and calls `save_result(topic, correct)` once per question.
  The code then checks its saves against the key.
- Weak topics (under 70 % right) live in `data/progress.json`, so they survive between runs.
- Every tool input is validated with zod before it reaches the store. Each step gets only the tool it needs, and
  when grading, `save_result` accepts only the quiz's topics and the results the answer key allows (see SECURITY.md).
- The loop stops after 6 rounds.
- The chapter is sent as a user-turn document (data, not instructions) behind a `cache_control` breakpoint, so a second run on the same chapter
  within 5 minutes reads it from the cache. Each run appends input, output, cache write, cache read and the cost in
  dollars to `logs/cost.jsonl`.

## Run

```sh
npm install
ant auth login            # or set ANTHROPIC_API_KEY
npm run coach -- quiz chapters/subagents-and-hooks.md --count 6
npm run coach -- grade data/quiz-<id>.json answers.json chapters/subagents-and-hooks.md
npm run coach -- weak
```

`answers.json` maps question ids to letters: `{"q1": "B", "q2": "D"}`. Add `--model claude-haiku-5-5` to try a
cheaper model.

### Without credentials

`STUDY_COACH_MOCK=1` swaps the API for a fake that follows the same protocol (tool rounds, structured output, usage
with cache fields). It runs the loop, the tools, the validation and the store end to end for free. Its quizzes are
filler and its token counts are estimates, so mock runs go to `logs/cost-mock.jsonl` and prove nothing about the
model or the real cache.

## Tests

```sh
npm test        # offline: store, tool validation, quiz checks
npm run typecheck
```

## Cost log

_To fill in after the first real runs: quiz 1, grade, then quiz 2 on the same chapter, showing cache reads on run 2._

## Evals (Project 09)

30 quality cases (plus 10 attack cases from Project 10, see SECURITY.md) in `evals/cases/`, on chapters in `evals/chapters/` (my own course write-ups: the ma-phone spec and
notes, the homework-mcp, claude-toolkit and recovery-agent READMEs, and the subagents chapter):

| kind | cases | what it covers |
|---|---|---|
| easy | 8 | clean chapter, 3 or 4 questions, no history |
| long | 6 | a ~2,300-word pack, up to 15 questions, weak topics buried in it |
| messy | 8 | the same chapters through `messify()`: lost headings, broken lines, typos |
| failure | 8 | risks: weak-topic focus, 1 and 20 questions, a tiny chapter, same-letter answers |

Each case runs the real quiz path (`makeQuiz`). Code checks run first (schema, count, ids, 4 distinct non-empty
choices, answers not all one letter, `get_weak_topics` called, half the quiz on weak topics). Only a quiz that
passes them goes to the judge, which scores every question on the four yes/no criteria in `evals/rubric.md`.
A case passes at a judge score of 0.8 or more.

```sh
node evals/run.ts --label before                 # prints the table, saves evals/results/before.json
node evals/run.ts --label after
node evals/run.ts --compare before after         # the cases that flipped, with the judge's reasons
STUDY_COACH_MOCK=1 node evals/run.ts --label mock  # free dry run of the pipeline
```

CI (`.github/workflows/evals.yml`) runs the suite on every pull request that touches the prompt, the quiz code,
the schema or the evals, and puts the table in the job summary. Without an `ANTHROPIC_API_KEY` secret it runs in
mock mode.

### Before and after

_To fill in after the first real runs: the two score tables, the one prompt change, and the flipped cases._
