# study-coach

Turns a chapter of a course into a multiple-choice quiz, grades the answers, and remembers weak topics so the next
quiz focuses on them. Built on the Claude API (Messages API, TypeScript SDK) for Project 08 of the Claude Code course.

## How it works

- `quiz`: the agent calls `get_weak_topics`, then returns the quiz as structured output (zod schema). The code checks
  it again (question count, unique ids, 4 choices, topic present) and asks once more if it fails.
- `grade`: the agent compares each answer with the key and calls `save_result(topic, correct)` once per question.
  The code then checks its saves against the key.
- Weak topics (under 70 % right) live in `data/progress.json`, so they survive between runs.
- Every tool input is validated with zod before it reaches the store; `save_result` only accepts the quiz's topics.
- The loop stops after 6 rounds.
- The chapter sits in the system prompt behind a `cache_control` breakpoint, so a second run on the same chapter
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
