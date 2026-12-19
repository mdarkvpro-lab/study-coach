# claude-toolkit

A Claude Code plugin marketplace with two plugins: **dev-toolkit** (mine) and **caveman** (third-party, pinned). Course Project 07.

## Install (two commands, inside Claude Code)

```
/plugin marketplace add mdarkvpro-lab/claude-toolkit
/plugin install dev-toolkit@mdark-tools
```

From a shell: `claude plugin marketplace add mdarkvpro-lab/claude-toolkit`, then
`claude plugin install dev-toolkit@mdark-tools --scope project`. Project scope writes the plugin into
`.claude/settings.json`, so everyone who clones the repo gets it too.

The MCP server needs [`uv`](https://docs.astral.sh/uv/), and the hook needs Node 18 or newer.

## What's inside `plugins/dev-toolkit/`

| Part | File | What it does |
|---|---|---|
| Skill | `skills/ship-check/SKILL.md` | `/ship-check`: runs lint and tests, lists the changed files, flags risky ones, then says READY or NOT READY. `disable-model-invocation: true`, so it only runs when you type it. |
| Agent | `agents/reviewer.md` | `dev-toolkit:reviewer`: a read-only code reviewer (Read, Grep and Glob only) that gives file, line, input and confidence for each finding. |
| Hook | `hooks/hooks.json` → `hooks/lock-tests.mjs` | PreToolUse: refuses edits and shell writes to `tests/` or `test/`. Tests are the contract. |
| MCP server | `.mcp.json` → `servers/homework/` | The homework tracker from Project 06: `add_homework`, `list_due` and `mark_done` over SQLite, stored in `~/.local/share/homework-mcp/homework.db`. |

## caveman (third-party)

`/plugin install caveman@mdark-tools` installs [akramsystems/caveman](https://github.com/akramsystems/caveman) (MIT) at commit
`a9cc1f7`, the one I read: a single SKILL.md with no scripts or hooks. The pin means a later change upstream is not installed
until someone reviews it and moves the `sha` in `marketplace.json`.

## Trust

A plugin runs with your rights. This one runs `node` on every edit and shell command (the hook) and starts a Python
server with `uv` (the MCP server). Neither makes network calls, and there are no secrets in the repo. Read
`hooks/lock-tests.mjs` and `servers/homework/homework/` before you install it.

## Proof

- [`proof/install-and-ship-check.txt`](proof/install-and-ship-check.txt): a brand-new repo, the two install commands from GitHub, then `/ship-check`.
- [`proof/update-to-1.1.0.txt`](proof/update-to-1.1.0.txt): stretch goal. Version bumped to 1.1.0 with a new skill, updated in the same repo, and the new skill used.

## Changelog

- **1.2.0**: removed the copied `caveman` skill. It is now its own plugin in this marketplace, pinned to a commit.
- **1.1.0**: added the `caveman` skill.
- **1.0.0**: reviewer agent, `/ship-check`, lock-tests hook, homework MCP server.
