import type { McpLogView } from "@/lib/settings-connections";
import { LOG_KEEP_DAYS, LOG_SHOWN } from "@/lib/mcp/access-log";

/**
 * Settings → Connections → "Claude · last 20 calls": the MCP access log, newest first. Content-free:
 * when, which tool, who called, read or write, whether it worked, and a task write's id.
 */
export function McpCallLog({ log }: { log: McpLogView }) {
  if (!log.enabled) return null;
  return (
    <section className="setp__group" aria-labelledby="grp-mcp-log">
      <div className="setp__group-head">
        <div>
          <h3 id="grp-mcp-log">Claude · last {LOG_SHOWN} calls</h3>
          <p className="setp__desc">
            Each tool Claude called through the dashboard&rsquo;s MCP: when, who, and whether it worked. Never what was asked or answered. Kept {LOG_KEEP_DAYS} days.
          </p>
        </div>
      </div>
      {log.problem ? (
        <p className="setp__hint" role="status">
          {log.problem}
        </p>
      ) : log.rows.length ? (
        <ul className="setp__conns">
          {log.rows.map((r) => (
            <li key={r.key} className={`setp__conn conn__row--${r.ok ? "working" : "problem"}`}>
              <div className="setp__conn-info">
                <span className="conn__name">
                  <i className="conn__dot" aria-hidden="true" />
                  <code>{r.tool}</code>
                  <span className="conn__state">{r.ok ? (r.kind === "write" ? "Wrote" : "Read") : "Failed"}</span>
                </span>
                <span className="conn__does setp__when">
                  {r.when} · {r.who}
                  {r.taskId ? ` · task ${r.taskId}` : ""}
                </span>
              </div>
            </li>
          ))}
        </ul>
      ) : (
        <p className="setp__hint">No calls in the last {LOG_KEEP_DAYS} days.</p>
      )}
    </section>
  );
}
