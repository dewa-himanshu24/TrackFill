/**
 * The floating "Fill with TrackFill" button, only on sites the user turned it on for (ADR 0016).
 * A click asks the background to fill this tab; the page itself is never submitted.
 */
import { messages } from '../messages.ts';
import { fillReplySchema, type ExtensionRequest } from '../protocol.ts';

export interface FillButtonDependencies {
  readonly document: Document;
  readonly send: (request: ExtensionRequest) => Promise<unknown>;
}

export function createFillButton({ document, send }: FillButtonDependencies) {
  const root = document.createElement('div');
  root.className = 'tf-root';
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'tf-fill';
  button.textContent = messages.fill.inPage;
  const status = document.createElement('p');
  status.className = 'tf-status';
  status.setAttribute('role', 'status');
  root.append(button, status);

  async function fill() {
    button.disabled = true;
    button.textContent = messages.fill.filling;
    const reply = fillReplySchema.safeParse(await send({ type: 'fill-form' }).catch(() => null));
    button.disabled = false;
    button.textContent = messages.fill.inPage;
    status.textContent =
      reply.success && reply.data.kind === 'filled'
        ? messages.fill.inPageDone(reply.data.filled, reply.data.fillable)
        : messages.fill.inPageFailed;
  }

  button.addEventListener('click', () => void fill());
  return { root, button, status };
}

export const FILL_BUTTON_CSS = `
.tf-root { position: fixed; right: 16px; bottom: 64px; z-index: 2147483647; font: 14px/1.4 system-ui, sans-serif; display: flex; flex-direction: column; align-items: flex-end; gap: 6px; }
.tf-fill { border: 0; border-radius: 6px; padding: 8px 12px; background: #0f766e; color: #fff; font: inherit; font-weight: 600; cursor: pointer; box-shadow: 0 2px 6px rgb(0 0 0 / 0.2); }
.tf-fill:disabled { opacity: 0.7; cursor: default; }
.tf-fill:focus-visible { outline: 2px solid #134e4a; outline-offset: 2px; }
.tf-status:empty { display: none; }
.tf-status { margin: 0; background: #fff; color: #0f172a; border-radius: 6px; padding: 4px 8px; box-shadow: 0 1px 4px rgb(0 0 0 / 0.15); }
`;
