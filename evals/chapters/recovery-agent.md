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
