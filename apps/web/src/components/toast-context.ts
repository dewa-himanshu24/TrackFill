import { createContext, use } from 'react';

export interface Toasts {
  show(message: string, tone?: 'info' | 'error'): void;
}

export const ToastContext = createContext<Toasts>({ show: () => undefined });

export function useToasts(): Toasts {
  return use(ToastContext);
}
