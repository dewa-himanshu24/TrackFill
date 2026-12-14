import { type ReactNode, useCallback, useMemo, useState } from 'react';

import { ToastContext } from './toast-context.ts';

interface Toast {
  readonly id: number;
  readonly message: string;
  readonly tone: 'info' | 'error';
}
const VISIBLE_MS = 6000;

/** Short messages announced to screen readers through a live region. */
export function ToastProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<Toast[]>([]);

  const show = useCallback((message: string, tone: Toast['tone'] = 'info') => {
    const id = Date.now() + Math.random();
    setToasts((current) => [...current, { id, message, tone }]);
    setTimeout(() => {
      setToasts((current) => current.filter((toast) => toast.id !== id));
    }, VISIBLE_MS);
  }, []);
  const value = useMemo(() => ({ show }), [show]);

  return (
    <ToastContext value={value}>
      {children}
      <div
        aria-live="polite"
        className="fixed bottom-4 left-1/2 z-50 flex -translate-x-1/2 flex-col gap-2"
      >
        {toasts.map((toast) => (
          <p
            key={toast.id}
            className={`rounded-md px-4 py-2 text-sm shadow-lg ${toast.tone === 'error' ? 'bg-red-800 text-white' : 'bg-slate-900 text-white'}`}
          >
            {toast.message}
          </p>
        ))}
      </div>
    </ToastContext>
  );
}
