"use client";

import { useState } from "react";
import type { DeadlineRisk } from "@/lib/deadline-risk";
import type { Theme } from "@/lib/settings";
import { Popover } from "./Popover";
import { usePrivacy } from "./Privacy";
import { useTaskDetail } from "./TaskDetail";

/**
 * Deadlines at risk, as one chip in the task card's header beside Overdue. It opens a short list
 * (name and why); a row opens the task's own menu, where its date can be set. Nothing is booked.
 */
export function AtRiskChip({ risks, theme }: { risks: DeadlineRisk[]; theme: Theme }) {
  const privacy = usePrivacy();
  const { openMenu } = useTaskDetail();
  const [open, setOpen] = useState<{ anchor: DOMRect; el: HTMLElement } | null>(null);
  if (!risks.length) return null;
  return (
    <>
      <button
        type="button"
        className="attn__chip attn__chip--risk card__alert"
        aria-haspopup="dialog"
        title={risks.map((r) => `${r.task.name}: ${r.reason}`).join("; ")}
        disabled={privacy}
        onClick={(e) => setOpen({ anchor: e.currentTarget.getBoundingClientRect(), el: e.currentTarget })}
      >
        <span>
          <span className="attn__count">{risks.length}</span> at risk
        </span>
      </button>
      {open ? (
        <Popover anchor={open.anchor} theme={theme} onClose={() => setOpen(null)} ariaLabel="Deadlines at risk" className="resolve">
          <p className="resolve__title">Deadlines at risk</p>
          <p className="resolve__detail">Set a day for each, or make room before it. Nothing is booked for you.</p>
          <ul className="resolve__events">
            {risks.map((r) => (
              <li key={r.task.id ?? r.task.name}>
                <button
                  type="button"
                  className="resolve__event resolve__event--pick"
                  disabled={!r.task.id}
                  onClick={(e) => {
                    const box = e.currentTarget.getBoundingClientRect();
                    // The menu's Edit opens beside the chip: this list is gone by then.
                    const chip = open.el;
                    setOpen(null);
                    openMenu(r.task, box.left + 12, box.bottom, chip);
                  }}
                >
                  <span className="resolve__name">{r.task.name}</span>
                  <span className="resolve__when resolve__why">{r.reason}</span>
                </button>
              </li>
            ))}
          </ul>
        </Popover>
      ) : null}
    </>
  );
}
