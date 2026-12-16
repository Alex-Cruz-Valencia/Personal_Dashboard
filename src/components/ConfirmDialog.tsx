"use client";

import { useEffect, useRef, type ReactNode } from "react";
import { useRefreshHold } from "./useRefreshHold";

/**
 * The one confirm for actions that can't be undone (Settings phase 4): Disconnect Google, Disconnect
 * Claude chat, remove a saved key. A native modal `<dialog>`: focus stays inside, Escape cancels,
 * and focus returns to the button that opened it. Focus starts on Cancel, so Enter never destroys
 * anything by accident. It stays open while the action runs and closes only once it's done; a
 * failure shows inside it. Render it only while asking (mounting opens it).
 */
export function ConfirmDialog({
  title,
  children,
  confirmLabel,
  busyLabel,
  busy = false,
  error = null,
  onConfirm,
  onCancel,
}: {
  title: string;
  children: ReactNode;
  confirmLabel: string;
  busyLabel?: string;
  busy?: boolean;
  error?: string | null;
  onConfirm: () => void;
  onCancel: () => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useRefreshHold("confirm");
  const opener = useRef<HTMLElement | null>(null);

  useEffect(() => {
    const dialog = ref.current;
    if (!opener.current && document.activeElement instanceof HTMLElement) opener.current = document.activeElement;
    if (dialog && !dialog.open) dialog.showModal();
    // Unmounting removes the dialog; hand focus back. Closing it in this cleanup would fire
    // onCancel during Strict Mode's mount probe and hide it straight away.
    return () => {
      if (!dialog?.isConnected) opener.current?.focus();
    };
  }, []);

  return (
    <dialog
      ref={ref}
      className="cdialog"
      aria-labelledby="cdialog-title"
      aria-describedby="cdialog-body"
      onCancel={(e) => {
        // Escape: ours to handle, so a running action can't be dismissed halfway.
        e.preventDefault();
        if (!busy) onCancel();
      }}
      onClick={(e) => {
        // A click on the backdrop (the dialog element itself, outside its content) cancels.
        if (e.target === ref.current && !busy) onCancel();
      }}
    >
      <div className="cdialog__inner">
        <h2 id="cdialog-title" className="cdialog__title">
          {title}
        </h2>
        <div id="cdialog-body" className="cdialog__body">
          {children}
        </div>
        {error ? (
          <p className="cdialog__error" role="alert">
            {error}
          </p>
        ) : null}
        <div className="cdialog__actions">
          <button type="button" className="rq__btn" onClick={onCancel} disabled={busy} autoFocus>
            Cancel
          </button>
          <button type="button" className="rq__btn rq__btn--primary cdialog__danger" onClick={onConfirm} disabled={busy}>
            {busy ? (busyLabel ?? `${confirmLabel}…`) : confirmLabel}
          </button>
        </div>
      </div>
    </dialog>
  );
}
