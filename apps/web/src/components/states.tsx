import { messages } from '../i18n/messages.ts';
import { Button } from './Button.tsx';

export function LoadingState({ label = messages.common.loading }: { label?: string }) {
  return (
    <div role="status" className="flex items-center gap-3 p-6 text-sm text-slate-600">
      <span
        aria-hidden="true"
        className="size-4 animate-spin rounded-full border-2 border-slate-300 border-t-brand-700 motion-reduce:animate-none"
      />
      {label}
    </div>
  );
}

export function ErrorState({
  message = messages.common.loadFailed,
  onRetry,
}: {
  message?: string;
  onRetry?: () => void;
}) {
  return (
    <div
      role="alert"
      className="m-6 rounded-md border border-red-200 bg-red-50 p-4 text-sm text-red-900"
    >
      <p>{message}</p>
      {onRetry === undefined ? null : (
        <Button className="mt-3" onClick={onRetry}>
          {messages.common.retry}
        </Button>
      )}
    </div>
  );
}

export function EmptyState({ message, action }: { message: string; action?: React.ReactNode }) {
  return (
    <div className="m-6 rounded-lg border border-dashed border-slate-300 p-8 text-center text-sm text-slate-600">
      <p>{message}</p>
      {action === undefined ? null : <div className="mt-4">{action}</div>}
    </div>
  );
}
