import { messages } from '../lib/messages.ts';
import { queueItem } from '../lib/storage.ts';
import { useServices } from './services.ts';
import { Button } from './ui.tsx';
import { useStored } from './use-stored.ts';

export function Footer() {
  const services = useServices();
  const queue = useStored(queueItem) ?? [];
  return (
    <footer className="mt-4 space-y-2 border-t border-slate-200 pt-2 text-xs text-slate-600">
      {queue.length === 0 ? null : (
        <p className="flex items-center justify-between gap-2" role="status">
          {messages.footer.pending(queue.length)}
          <Button variant="ghost" onClick={() => void services.background({ type: 'flush-queue' })}>
            {messages.footer.syncNow}
          </Button>
        </p>
      )}
      <div className="flex justify-between">
        {services.openSidePanel === undefined ? (
          <span />
        ) : (
          <Button variant="ghost" onClick={() => void services.openSidePanel?.()}>
            {messages.footer.sidePanel}
          </Button>
        )}
        <Button variant="ghost" onClick={() => void services.background({ type: 'disconnect' })}>
          {messages.footer.disconnect}
        </Button>
      </div>
    </footer>
  );
}
