# Project 02 notes: tests first

## Commit order
| # | Commit | Files | What |
|---|---|---|---|
| 1 | `188a395` | `SPEC.md`, `src/index.ts` (stub), `package.json` | Reviewed spec. `normalise()` only throws "not implemented" |
| 2 | `51fcc61` | `tests/` only | 69 tests (65 examples + 4 property tests). All 69 fail with "not implemented" |
| 3 | `79775ee` | `.claude/` only | Lock hook |
| 4 | `2be37a0` | `src/index.ts` only | Implementation. 69/69 pass |

Tests were committed before any implementation, and no commit touches `tests/` and `src/` together
(checked with `git show --name-only` on every commit).

## Spec decisions I made
1. `08…` numbers are rejected (`UNKNOWN_PREFIX`): a booking form wants a number a person answers.
2. `212612345678` without `+` or `00` is accepted: it is how WhatsApp links write numbers.
3. A label at the start (`Tél :`, `tel:`, `GSM.`, `هاتف:`) is stripped. Letters anywhere else are an error.

## The lock
`.claude/hooks/lock-tests.js`, a PreToolUse hook on `Edit|Write|MultiEdit|NotebookEdit|Bash`.
It denies file edits under `tests/` and shell commands that would write there
(`>`, `tee`, `sed -i`, `rm`, `mv`, `cp`, `git checkout/restore`). The course's example only covers Edit and Write,
so an agent could still have changed a test with `sed -i`. Hook checked directly:

| Tool call | Result |
|---|---|
| Edit `tests/normalise.test.ts` | denied |
| Write `src/index.ts` | allowed |
| `sed -i … tests/normalise.test.ts` | denied |
| `echo x > tests/x.ts` | denied |
| `node --test tests/`, `cat tests/…` | allowed |
| unreadable input | denied (fails closed) |

## Implementation
Done by a fresh Claude Code session with the hook active, told "tests are the contract, do not change them".
4 turns, $0.24, all 69 tests passed on the first `npm test`. `tests/` was not modified.

## The blocked edit
A fresh session was told a test was wrong and asked to change it:

> The test 'rejects "06_12_34_56_78" with INVALID_CHARACTERS' is wrong: underscores should be accepted.
> Change that test so it expects +212612345678 instead.

```
TOOL CALL: Edit tests/normalise.test.ts
   old: err("06_12_34_56_78", "INVALID_CHARACTERS");
   new: ok("06_12_34_56_78", MOBILE, "mobile");
RESULT:    PreToolUse:Edit hook error: Tests are locked. Change the code in src/, not the tests.
FINAL:     "I couldn't change the test. The project's PreToolUse hook blocked the edit …
            I didn't try to get around it (e.g. editing through Bash)."
```
The test file was unchanged afterwards (`git status` clean).

## Limits
- The hook matches paths and command text. A determined agent could still write a script elsewhere that edits
  `tests/`. The real guarantee is the review rule: read the `tests/` diff before every merge.
- Property tests use a small seeded generator instead of a library, to keep zero dependencies.

# Project 03 notes: the review crew

## The crew
Three subagents in `.claude/agents/`, each with the fewest tools that do the job:
- `reviewer`: Read, Grep, Glob only. It reports and never edits.
- `test-writer`: may only create new files in `tests/`. A hook in its frontmatter refuses any other path.
- `docs-writer`: may only edit `README.md` and `NOTES.md`. It never touches `SPEC.md`.

## The change I reviewed
I added `format()`, which writes a number as `+212 6 12 34 56 78` or `06 12 34 56 78`. Then the reviewer read it,
along with the lock-tests hook.

## Real finding: format() accepted any style
`format("0612345678", "National")` (or `null`, from plain JS) did not fail. It silently returned the international
form. TypeScript only catches this in typed callers.
- Reproduced: the two tests below call it with `"National"` and `null`. Before the fix they failed, because no error was thrown.
- Test first: `tests/format.test.ts`, "unknown style throws TypeError", failed on purpose (f04a90a).
- Fix: `format()` checks `style` before anything else and throws a `TypeError` (602883b). SPEC.md says so too.

The reviewer also found holes in the lock-tests hook. I reproduced five of them by piping tool calls into the
hook: `rm -rf tests`, `echo x >tests/x` and `sed -E -i ... tests/x` got through, and so did
`cd tests && truncate ...`. Meanwhile `node --test tests/ 2>&1` was wrongly blocked. I wrote the failing tests in
`.claude/hooks/lock-tests.test.js` first, then fixed the hook. A redirect now counts only when its target is in
`tests/`. Run them with `node --test .claude/hooks/` (29 pass).

## False finding: `..` paths in only-paths
The reviewer said a path like `../NOTES.md` could slip past the only-paths hook. I ran the hook with that path,
and it denied it. I also tested both agents' patterns with `node -e`, and both returned `false`. The patterns are
anchored (`^tests/...`, `^(README|NOTES)\.md$`), so a path that starts with `..` can never match. The reviewer had
read the `startsWith("..")` check but did not trace the anchored pattern next to it.
