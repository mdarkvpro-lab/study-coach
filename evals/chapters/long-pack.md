# ma-phone: specification

## Purpose
`normalise(input)` turns the ways people write a Moroccan phone number into one standard form:
`+212` followed by exactly 9 digits, no spaces (E.164), e.g. `+212612345678`.

## API
```ts
normalise(input: string): Result
type Result =
  | { ok: true;  number: string; kind: "mobile" | "landline" }
  | { ok: false; error: ErrorCode }
type ErrorCode = "EMPTY" | "INVALID_CHARACTERS" | "TOO_SHORT" | "TOO_LONG"
               | "NOT_MOROCCAN" | "UNKNOWN_PREFIX"
```
It never throws for a string input. Non-string input (`null`, `undefined`, a number) returns `EMPTY`.

## Accepted ways of writing a number
1. National: `0` + 9 digits: `0612345678`
2. International with plus: `+212` + 9 digits: `+212612345678`
3. International with 00: `00212` + 9 digits: `00212612345678`
4. Country code without plus: `212` + 9 digits: `212612345678`
5. The common mistake of keeping the 0 after the country code: `+212 0612345678`, `002120612345678`
6. Separators anywhere between digits: spaces, dots, dashes, slashes, parentheses:
   `06 12 34 56 78`, `06.12.34.56.78`, `06-12-34-56-78`, `(+212) 6 12 34 56 78`
7. Leading and trailing whitespace, including non-breaking spaces and tabs
8. A label before the number is removed: `tel:`, `Tel`, `Tél`, `Téléphone`, `Phone`, `GSM`, `Mobile`,
   `Portable`, `هاتف`, `الهاتف` (any letter case, accents optional), followed by optional spaces, `:` or `.`
   Examples: `Tél : 06 12 34 56 78`, `tel:+212612345678`, `GSM. 0612345678`, `هاتف: 0612345678`.
   Letters anywhere else are an error.
9. Arabic-Indic digits `٠١٢٣٤٥٦٧٨٩` and Eastern Arabic-Indic digits `۰۱۲۳۴۵۶۷۸۹` count as digits

## Kinds (first of the 9 national digits)
| First digit | Kind | Example |
|---|---|---|
| 6, 7 | mobile | `0612345678`, `0712345678` |
| 5 | landline | `0522123456` (Casablanca) |
| 0–4, 8, 9 | rejected: `UNKNOWN_PREFIX` (8 = VoIP and free-phone numbers, not wanted on a booking form) | `0312345678`, `0801234567` |

## Errors
| Case | Error |
|---|---|
| Empty, only spaces, or not a string | `EMPTY` |
| Letters (other than a label at the start) or symbols other than the separators above and one leading `+` | `INVALID_CHARACTERS` |
| A `+` anywhere except the very start | `INVALID_CHARACTERS` |
| Fewer digits than a complete number | `TOO_SHORT` |
| More digits than a complete number | `TOO_LONG` |
| Starts with another country code (`+33…`, `0033…`, `+1…`) | `NOT_MOROCCAN` |
| 9 national digits, but the first one is not 5, 6 or 7 | `UNKNOWN_PREFIX` |

## Properties
- Normalising a normalised number returns the same number (idempotent).
- The output always matches `^\+212[5-7]\d{8}$`.

## format() — display form
```ts
format(input: string, style?: "international" | "national"): Formatted
type Formatted = { ok: true; text: string } | { ok: false; error: ErrorCode }
```
`format` normalises first, so it accepts exactly what `normalise` accepts and returns the same error otherwise.
The 9 national digits are written as the first digit, then four pairs:
- `"international"` (default): `+212 6 12 34 56 78`, landline `+212 5 22 12 34 56`
- `"national"`: `06 12 34 56 78`, landline `05 22 12 34 56`
Any other `style` (wrong case such as `"National"`, `null`, a typo) throws a `TypeError`, whatever the input; it is checked before the number. Leaving `style` out (or passing `undefined`) means `"international"`.

When `format(x).ok` is true:
- formatting the output again with the same style gives the same text: `format(format(x, s).text, s).text === format(x, s).text`;
- `normalise(format(x, s).text)` equals `normalise(x)`.

## Out of scope
- Checking that a number really exists or which operator it belongs to.
- Extensions (`poste 12`), several numbers in one string.
- Short codes (`15`, `19`, `177`).

## Decisions (reviewed 2026-11-28)
1. 08 numbers are rejected: a booking form wants a number a person answers.
2. `212612345678` (no plus, no 00) is accepted: it is how WhatsApp links write numbers.
3. Labels like `Tél :` or `tel:` at the start are stripped, not an error.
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
# Recovery Agent

[![CI](https://github.com/mdarkvpro-lab/Recovery-Agent/actions/workflows/ci.yml/badge.svg)](https://github.com/mdarkvpro-lab/Recovery-Agent/actions/workflows/ci.yml)

A self-healing monitor for a web app running in Docker. When the app goes down, Recovery Agent alerts your phone, asks Claude to explain why from redacted logs, and brings the app back with one fixed, rate-limited action.

**The model is not a security boundary.** Claude reads text and writes text. It has no tools, cannot run commands, and never chooses what happens next. The only action, restarting one named container, is hard-coded and runs after a human approves it or, if you turn it on, within an hourly automatic budget.

```mermaid
flowchart LR
    A[Health check<br/>every minute] -->|3 failures in a row| B[Incident opened<br/>phone alert]
    B --> C[Evidence gathered<br/>logs redacted]
    C --> D[Claude diagnosis<br/>no tools]
    D --> E{Approval<br/>or auto budget}
    E -->|approved| F[docker restart<br/>one container]
    F --> G[Health check<br/>confirms recovery]
    E -.->|budget spent| H[Waits for a human]
```

## Results from real drills

| Drill | Detected | Diagnosed | Back online |
| --- | --- | --- | --- |
| Production preview of a Next.js app, human approval | 2 min 14 s after the outage | 4 s later | 3 s after approval |
| Disposable Caddy container, automatic mode | after 3 checks | 4 s later | 2 s after the restart |

In the second drill, Claude identified from the logs that the server had received SIGTERM and exited cleanly, recommended a restart, and warned that a deliberate stop could happen again.

## What it does

- **Detects** outages with an HTTP check. An incident opens only after several failures in a row, so one slow response does not page you.
- **Alerts** your phone through [ntfy](https://ntfy.sh). Alerts are generic: no host names, logs, or error text leave the server.
- **Gathers evidence**: container state from `docker inspect`, the last log lines, and host memory, disk, and load.
- **Redacts** passwords, tokens, API keys, cookies, private keys, credentials in URLs, emails, phone numbers, and IP addresses before Claude sees anything. Timestamps and error messages stay readable.
- **Diagnoses** with Claude Code in print mode, with every tool, MCP server, and settings source turned off, from an empty temporary directory. The answer is parsed into a fixed shape. Anything unexpected falls back to "diagnosis unavailable".
- **Recovers** by restarting the one configured container, then waits for the health check to pass. A failed restart hands the incident back to you.
- **Shows** a private review page with the status, Claude's diagnosis, the redacted evidence, a timeline, and an Approve button.

## Quick start

Requirements: Linux, Python 3.11 or newer, Docker, and [Claude Code](https://docs.claude.com/en/docs/claude-code) signed in for the user that runs the agent. There are no Python dependencies.

```bash
pip install git+https://github.com/mdarkvpro-lab/Recovery-Agent.git
cp examples/recovery-agent.toml ~/recovery-agent.toml   # then edit it
recovery-agent --config ~/recovery-agent.toml check     # run once by hand
```

Run the check every minute, from cron:

```cron
* * * * * recovery-agent --config /home/you/recovery-agent.toml check
```

or with the systemd timer in [`examples/systemd`](examples/systemd).

### Review page

```bash
recovery-agent --config ~/recovery-agent.toml serve   # listens on 127.0.0.1 only
```

The page trusts an identity header set by an authenticating proxy. With [Tailscale Serve](https://tailscale.com/kb/1312/serve), only people on your tailnet can reach it, and Tailscale sets `Tailscale-User-Login` on every request:

```bash
tailscale serve --bg --set-path /recovery http://127.0.0.1:8792
```

Set `web.allowed_origin` to your tailnet URL and `web.base_path` to `/recovery`. Do not expose the port directly to the internet: without the proxy, anyone could send the header.

### Commands

| Command | What it does |
| --- | --- |
| `check` | One health check. Opens, diagnoses, recovers, or closes incidents. |
| `serve` | Runs the review page. |
| `status` | Prints the current state as JSON. |
| `pause` / `resume` | Skips checks during planned maintenance, so a deploy does not trigger a restart. |

## Configuration

See [`examples/recovery-agent.toml`](examples/recovery-agent.toml) for every option with comments. The important ones:

| Option | Default | Meaning |
| --- | --- | --- |
| `target.url` | required | URL that must return HTTP 200 with a body |
| `target.container` | required | The only container the agent may restart |
| `monitor.failures_to_open` | `3` | Failed checks in a row before an incident opens |
| `monitor.auto_restart` | `false` | Restart without waiting for approval |
| `monitor.max_auto_restarts_per_hour` | `3` | Hourly budget across all incidents |
| `diagnosis.model` | `sonnet` | Claude model used for the diagnosis |

Automatic mode tries one restart per incident. If it fails, or the hourly budget is spent, the incident waits for a human.

## Security

Read [SECURITY.md](SECURITY.md) for the threat model: what an attacker who controls your logs, your network, or the model's answer can and cannot do.

## Development

```bash
python -m venv .venv && .venv/bin/pip install -e ".[dev]"
.venv/bin/pytest         # 76 tests, no Docker or Claude needed
.venv/bin/ruff check .
```

The tests run the real state machine, web server, redaction, and parser against fakes for Docker, the clock, and the model.

## License

MIT
