# @ibm.ludovic.gasc/adapter-bob-shell

> ⚠️ **WORK IN PROGRESS — NOT OFFICIALLY SUPPORTED**
>
> This package is an **unofficial, experimental** adapter. It is not part of the
> official Paperclip product, is not supported by IBM, and is provided solely for
> personal experimentation. Use at your own risk. API and behaviour may change at
> any time without notice.

External Paperclip adapter for **IBM Bob Shell** (`bob run`) — runs IBM Bob in
non-interactive mode as a managed AI agent inside a Paperclip company.

## Installation

> ⚠️ This adapter requires Paperclip `2026.1207.0` or later (external plugin API).

### From npm

In the Paperclip Board, go to **Settings → Adapters → Install from npm** and enter:

```
@ibm.ludovic.gasc/adapter-bob-shell
```

Or via the Paperclip API:

```bash
curl -X POST http://localhost:3102/api/adapters \
  -H "Authorization: Bearer <token>" \
  -H "Content-Type: application/json" \
  -d '{"packageName": "@ibm.ludovic.gasc/adapter-bob-shell"}'
```

### From local directory (development)

```bash
# 1. Build this package
npm install
npm run build

# 2. Install into a running Paperclip instance
curl -X POST http://localhost:3102/api/adapters \
  -H "Authorization: Bearer <token>" \
  -H "Content-Type: application/json" \
  -d "{\"localPath\": \"$(pwd)\"}"
```

## Prerequisites

- IBM Bob Shell CLI installed (`bob` must be on PATH)
- IBM account with Bob Shell access: https://bob.ibm.com
- License accepted: `bob --accept-license`

## Development

```bash
npm install
npm run build      # compile TypeScript → dist/
npm test           # run unit tests (43 tests)
npm run typecheck  # type-only check
```

## External adapter API

This package exports `createServerAdapter()` from its root — the
entrypoint Paperclip uses to load external adapters:

```ts
import { createServerAdapter } from "@ibm.ludovic.gasc/adapter-bob-shell";
const adapter = createServerAdapter();
// adapter.type === "bob_shell"
```

It also exports a self-contained UI parser at `./ui-parser` (Paperclip UI
Parser contract v1.0.0) for structured transcript rendering of Bob's
`--format stream-json` NDJSON output.

## Configuration fields

| Field | Type | Default | Description |
|-------|------|---------|-------------|
| `cwd` | string | process cwd | Working directory for the bob run subprocess |
| `bobCommand` | string | `bob` | Path to the bob CLI binary |
| `timeoutSec` | number | 1800 | Wall-clock kill timeout (seconds) |
| `graceSec` | number | 15 | Grace period after SIGTERM before SIGKILL |
| `maxTurns` | number | 0 | Max agentic turns (0 = no limit) |
| `maxCost` | number | 0 | Max Bobcoins per run (0 = no limit) |
| `workspace` | string | (auto) | Override workspace root directory |
| `teamId` | string | (none) | Team context (required for general API keys) |
| `mode` | string | `agent` | Starting mode: `agent`, `plan`, `ask` |
| `disableMcp` | boolean | false | Disable all MCP servers |
| `disableSubagents` | boolean | false | Disable subagent spawning |
| `extraArgs` | string[] | `[]` | Additional CLI arguments passed to `bob run` |
| `env` | object | `{}` | Extra environment variables |
| `promptTemplate` | string | (default) | Custom prompt with `{{variable}}` placeholders |

## Session persistence

Bob Shell assigns a `task_id` to each run. The adapter stores this task ID
and resumes with `bob run --resume <task-id>` on the next heartbeat.
Sessions are cwd-scoped — a cwd change discards the old session to prevent
cross-project contamination.

## Disclaimer

This is an **unofficial, unsupported** experimental package. It is not
affiliated with, endorsed by, or maintained by IBM or the Paperclip team.
No warranty is provided. Use only for personal experimentation.

## License

MIT
