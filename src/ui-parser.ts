/**
 * Self-contained UI parser for the IBM Bob Shell adapter.
 *
 * Contract: Paperclip UI Parser v1.0.0
 *
 * This module is loaded dynamically in the browser sandbox.
 * CONSTRAINTS (enforced by the host):
 *   - Zero runtime imports (no `import`, no `require`)
 *   - No DOM / Node.js APIs
 *   - No side effects at module level
 *   - No `throw` — return a fallback entry instead
 *
 * Bob Shell emits NDJSON when run with `--format stream-json`:
 *   { "type": "message",     "role": "assistant"|"user", "content": "...", "isReasoning"?: true }
 *   { "type": "tool_use",    "tool_name": "...", "tool_id": "...", "parameters": {...} }
 *   { "type": "tool_result", "tool_id": "...", "status": "success"|"error", "output"?: "...", "error"?: "..." }
 *   { "type": "error",       "severity": "...", "message": "..." }
 *   { "type": "result",      "status": "success"|"error", "stats": {...}, "last_message"?: "..." }
 *
 * Lines emitted by the adapter itself start with "[bob-shell]" and are
 * rendered as system entries.
 *
 * @see https://bob.ibm.com/docs/shell/getting-started/start-bobshell-non-interactive
 */

// ---------------------------------------------------------------------------
// Types (inlined — no imports allowed)
// ---------------------------------------------------------------------------

type TranscriptEntry =
  | { kind: "assistant"; ts: string; text: string; delta?: boolean }
  | { kind: "thinking"; ts: string; text: string; delta?: boolean }
  | { kind: "user"; ts: string; text: string }
  | { kind: "tool_call"; ts: string; name: string; input: unknown; toolUseId?: string }
  | { kind: "tool_result"; ts: string; toolUseId: string; content: string; isError: boolean }
  | { kind: "system"; ts: string; text: string }
  | { kind: "stderr"; ts: string; text: string }
  | { kind: "stdout"; ts: string; text: string }
  | { kind: "result"; ts: string; text: string; inputTokens: number; outputTokens: number; cachedTokens: number; costUsd?: number; subtype: "success" | "error"; isError: boolean; errors: string[] };

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function stripAnsi(text: string): string {
  return text
    .replace(/\u001B\][^\u0007]*(?:\u0007|\u001B\\)/g, "")
    .replace(/\u001B(?:[@-Z\\-_]|\[[0-?]*[ -/]*[@-~])/g, "");
}

function safeString(v: unknown): string {
  return typeof v === "string" ? v : "";
}

// ---------------------------------------------------------------------------
// Stateful parser factory (preferred over parseStdoutLine)
// ---------------------------------------------------------------------------

export function createStdoutParser(): {
  parseLine(line: string, ts: string): TranscriptEntry[];
  reset(): void;
} {
  let toolCallCounter = 0;

  function syntheticToolUseId(): string {
    return `bob-tool-${++toolCallCounter}`;
  }

  function parseLine(line: string, ts: string): TranscriptEntry[] {
    const trimmed = stripAnsi(line).trim();
    if (!trimmed) return [];

    // ── Adapter log lines ────────────────────────────────────────────────
    if (trimmed.startsWith("[bob-shell]")) {
      return [{ kind: "system", ts, text: trimmed }];
    }

    // ── Try to parse as Bob Stream-JSON NDJSON event ─────────────────────
    if (trimmed.startsWith("{")) {
      let event: Record<string, unknown>;
      try {
        event = JSON.parse(trimmed) as Record<string, unknown>;
      } catch {
        return [{ kind: "stdout", ts, text: trimmed }];
      }

      const type = event.type;

      // ── message ──────────────────────────────────────────────────────
      if (type === "message") {
        const role = safeString(event.role);
        const rawContent = event.content;
        const content =
          typeof rawContent === "string"
            ? rawContent
            : JSON.stringify(rawContent);

        if (role === "assistant") {
          if (event.isReasoning === true) {
            return [{ kind: "thinking", ts, text: content, delta: true }];
          }
          return [{ kind: "assistant", ts, text: content, delta: true }];
        }

        if (role === "user") {
          return [{ kind: "user", ts, text: content }];
        }

        return [{ kind: "stdout", ts, text: content }];
      }

      // ── tool_use ─────────────────────────────────────────────────────
      if (type === "tool_use") {
        const toolName = safeString(event.tool_name) || "tool";
        const toolId = safeString(event.tool_id) || syntheticToolUseId();
        const params = event.parameters ?? {};

        return [
          {
            kind: "tool_call",
            ts,
            name: toolName,
            input: params,
            toolUseId: toolId,
          },
        ];
      }

      // ── tool_result ───────────────────────────────────────────────────
      if (type === "tool_result") {
        const toolId = safeString(event.tool_id) || syntheticToolUseId();
        const isError = event.status === "error";
        const content =
          typeof event.output === "string"
            ? event.output
            : typeof event.error === "string"
              ? event.error
              : JSON.stringify(event);

        return [
          {
            kind: "tool_result",
            ts,
            toolUseId: toolId,
            content,
            isError,
          },
        ];
      }

      // ── error ─────────────────────────────────────────────────────────
      if (type === "error") {
        const msg =
          typeof event.message === "string" ? event.message : JSON.stringify(event);
        const severity = safeString(event.severity);

        return [
          {
            kind: "stderr",
            ts,
            text: severity ? `[${severity}] ${msg}` : msg,
          },
        ];
      }

      // ── result (terminal event) ───────────────────────────────────────
      if (type === "result") {
        const status = safeString(event.status) || "success";
        const lastMessage =
          typeof event.last_message === "string" ? event.last_message : "";
        const stats = (event.stats && typeof event.stats === "object"
          ? event.stats
          : {}) as Record<string, unknown>;

        const totalTokens =
          typeof stats.total_tokens === "number" ? stats.total_tokens : null;
        const durationMs =
          typeof stats.duration_ms === "number" ? stats.duration_ms : null;
        const cost =
          typeof stats.session_costs === "number" ? stats.session_costs : null;

        const statParts: string[] = [];
        if (totalTokens !== null) statParts.push(`${totalTokens} tokens`);
        if (durationMs !== null)
          statParts.push(`${(durationMs / 1000).toFixed(1)}s`);
        if (cost !== null) statParts.push(`cost: ${cost}`);

        const resultLine = [
          `Bob run ${status}`,
          ...(statParts.length > 0 ? [`(${statParts.join(", ")})`] : []),
        ].join(" ");

        const entries: TranscriptEntry[] = [];

        if (lastMessage) {
          entries.push({ kind: "assistant", ts, text: lastMessage });
        }

        entries.push({
          kind: "result",
          ts,
          text: resultLine,
          inputTokens:
            typeof stats.input_tokens === "number" ? stats.input_tokens : 0,
          outputTokens:
            typeof stats.output_tokens === "number" ? stats.output_tokens : 0,
          cachedTokens:
            typeof stats.cache_read_tokens === "number"
              ? stats.cache_read_tokens
              : 0,
          costUsd:
            typeof stats.session_costs === "number"
              ? stats.session_costs
              : undefined,
          subtype: status === "error" ? "error" : "success",
          isError: status === "error",
          errors: [],
        });

        return entries;
      }

      // Unknown JSON event — render as stdout
      return [{ kind: "stdout", ts, text: trimmed }];
    }

    // ── Plain text line ───────────────────────────────────────────────────
    return [{ kind: "stdout", ts, text: trimmed }];
  }

  function reset(): void {
    toolCallCounter = 0;
  }

  return { parseLine, reset };
}
