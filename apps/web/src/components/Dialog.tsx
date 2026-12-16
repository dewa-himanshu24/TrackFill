import { type ReactNode, type RefObject, useEffect, useId, useRef } from 'react';

import { messages } from '../i18n/messages.ts';

/** Opens and closes the native dialog as `open` changes (with a fallback for jsdom). */
function useModal(ref: RefObject<HTMLDialogElement | null>, open: boolean) {
  useEffect(() => {
    const dialog = ref.current;
    if (dialog === null) return;
    if (open && !dialog.open) {
      if (typeof dialog.showModal === 'function') dialog.showModal();
      else dialog.setAttribute('open', '');
    }
    if (!open && dialog.open) {
      if (typeof dialog.close === 'function') dialog.close();
      else dialog.removeAttribute('open');
    }
  }, [ref, open]);
}

/**
 * A modal built on the native <dialog>: focus is trapped and restored by the browser, Escape
 * closes it. `side` renders it as a panel on the right (the job drawer).
 */
export function Dialog({
  open,
  title,
  onClose,
  children,
  side = false,
}: {
  open: boolean;
  title: string;
  onClose: () => void;
  children: ReactNode;
  side?: boolean;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();

  useModal(ref, open);

  const layout = side
    ? 'ml-auto mr-0 h-full max-h-none w-full max-w-xl rounded-none'
    : 'm-auto w-full max-w-lg rounded-lg';

  return (
    <dialog
      ref={ref}
      aria-labelledby={titleId}
      onClose={onClose}
      onCancel={(event) => {
        event.preventDefault();
        onClose();
      }}
      className={`${layout} bg-white p-0 text-slate-900 shadow-xl backdrop:bg-slate-900/40`}
    >
      {open ? (
        <div className="flex h-full flex-col">
          <header className="flex items-start justify-between gap-4 border-b border-slate-200 px-5 py-4">
            <h2 id={titleId} className="text-lg font-semibold">
              {title}
            </h2>
            <button
              type="button"
              onClick={onClose}
              className="rounded-md px-2 py-1 text-sm text-slate-600 hover:bg-slate-100 focus-visible:outline-2 focus-visible:outline-brand-700"
            >
              {messages.job.close}
            </button>
          </header>
          <div className="flex-1 overflow-y-auto px-5 py-4">{children}</div>
        </div>
      ) : null}
    </dialog>
  );
}
