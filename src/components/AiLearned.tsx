"use client";

import { useCallback, useEffect, useState } from "react";
import { AI_LEARNED_EVENT } from "@/lib/ai-feedback-client";
import type { AiCorrection } from "@/lib/llm/ai-feedback";

/**
 * The AI's learning loop, made visible: how often its suggestions were kept this week, a short
 * "Noted" when a change of yours becomes a lesson, and the list of what it learned, where any
 * lesson can be forgotten. Corrections themselves are written by Clarify and Messages
 * (`ai-feedback-client.ts`); this only reads them and removes one on request.
 */

interface State {
  corrections: AiCorrection[];
  week: { kept: number; total: number };
}

export function useAiLearned(): { state: State | null; reload: () => void; noted: string | null } {
  const [state, setState] = useState<State | null>(null);
  const [noted, setNoted] = useState<string | null>(null);
  const reload = useCallback(() => {
    fetch("/api/ai/feedback")
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error())))
      .then((b: State) => setState(b))
      .catch(() => {});
  }, []);
  useEffect(() => {
    reload();
    let timer: ReturnType<typeof setTimeout> | undefined;
    const onLearned = (e: Event) => {
      const c = (e as CustomEvent<{ chosen: string }>).detail;
      setNoted(c?.chosen ?? "your change");
      clearTimeout(timer);
      timer = setTimeout(() => setNoted(null), 4000);
      // The store has it by now; a beat later the count and list catch up.
      setTimeout(reload, 600);
    };
    window.addEventListener(AI_LEARNED_EVENT, onLearned);
    return () => {
      window.removeEventListener(AI_LEARNED_EVENT, onLearned);
      clearTimeout(timer);
    };
  }, [reload]);
  return { state, reload, noted };
}

/** "AI kept 8 of 10 this week", or the lesson just noted; opens the list. */
export function AiScorePill({ state, noted, open, onToggle }: { state: State | null; noted: string | null; open: boolean; onToggle: () => void }) {
  if (!state && !noted) return null;
  const { kept, total } = state?.week ?? { kept: 0, total: 0 };
  const learned = state?.corrections.length ?? 0;
  const pct = total ? Math.round((kept / total) * 100) : 0;
  return (
    <button
      type="button"
      className={`aiscore${noted ? " aiscore--noted" : ""}${open ? " is-on" : ""}`}
      aria-expanded={open}
      aria-controls="ai-learned"
      onClick={onToggle}
      title="How often the AI's suggestions were right, and what it learned from your changes"
    >
      {noted ? (
        <span role="status">Got it. The AI will learn from that</span>
      ) : total ? (
        <>
          <span className="aiscore__ring" style={{ ["--pct" as string]: `${pct}%` }} aria-hidden="true" />
          <span>
            AI right <strong>{kept}</strong> of {total} this week
          </span>
          {learned ? <span className="aiscore__learned">· learned {learned}</span> : null}
        </>
      ) : (
        <span>{learned ? `AI learned ${learned} from you` : "AI learns from your changes"}</span>
      )}
    </button>
  );
}

/** Every lesson, newest first, each one forgettable. */
export function AiLearnedList({ state, onChanged }: { state: State | null; onChanged: () => void }) {
  const [busy, setBusy] = useState<string | null>(null);
  const forget = async (c: AiCorrection) => {
    setBusy(`${c.at}|${c.item}`);
    await fetch("/api/ai/feedback", {
      method: "DELETE",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ at: c.at, item: c.item }),
    }).catch(() => {});
    setBusy(null);
    onChanged();
  };
  const list = state?.corrections ?? [];
  return (
    <div id="ai-learned" className="ailearned" role="region" aria-label="What the AI learned">
      <p className="ailearned__lead">
        When you do something other than what the AI suggested, it keeps that as a lesson and follows it next time. Once a week the
        lasting ones become rules. Forget any that were a one-off.
      </p>
      {list.length ? (
        <ul className="ailearned__list">
          {list.map((c) => (
            <li key={`${c.at}|${c.item}`} className="ailearned__row">
              <span className={`ailearned__src ailearned__src--${c.source}`}>{c.source === "clarify" ? "Clarify" : "Messages"}</span>
              <span className="ailearned__what">
                <span className="ailearned__item">{c.item}</span>
                <span className="ailearned__swap">
                  <s>{c.suggested}</s> <span aria-hidden="true">→</span> <strong>{c.chosen}</strong>
                </span>
              </span>
              <button type="button" className="ailearned__forget" disabled={busy === `${c.at}|${c.item}`} onClick={() => forget(c)} aria-label={`Forget: ${c.item}`}>
                Forget
              </button>
            </li>
          ))}
        </ul>
      ) : (
        <p className="ailearned__empty">Nothing yet. Change a suggestion and it shows up here.</p>
      )}
    </div>
  );
}
