import { parseJobPage, type SiteEntry } from '@trackfill/parsers';

import { jobStatus, messages } from './messages.ts';
import { type PageSaveReply, pageSaveReplySchema } from './protocol.ts';
import type { ExtensionRequest, FailureReason } from './protocol.ts';

export interface BoardButtonDependencies {
  readonly site: SiteEntry;
  readonly document: Document;
  /** Sends a request to the background service worker. */
  readonly send: (request: ExtensionRequest) => Promise<unknown>;
  readonly location: () => string;
}

type State =
  | { readonly name: 'idle' }
  | { readonly name: 'busy' }
  | { readonly name: 'done'; readonly label: string; readonly jobId?: string | undefined }
  | { readonly name: 'similar' }
  | { readonly name: 'retry'; readonly label: string };

function labelFor(reply: PageSaveReply): State {
  switch (reply.kind) {
    case 'saved':
      return { name: 'done', label: messages.board.saved, jobId: reply.job.id };
    case 'exact':
      return {
        name: 'done',
        label: messages.board.exact(jobStatus(reply.job)),
        jobId: reply.job.id,
      };
    case 'similar':
      return { name: 'similar' };
    case 'queued':
      return { name: 'done', label: messages.board.queued };
    case 'error':
      if (reply.reason === 'not-connected' || reply.reason === 'no-consent') {
        return { name: 'retry', label: messages.board.connect };
      }
      return { name: 'retry', label: errorLabel(reply.reason) };
  }
}

function errorLabel(reason: FailureReason): string {
  if (reason === 'invalid') return messages.board.incomplete;
  if (reason === 'plan-limit') return messages.board.planLimit;
  return messages.board.failed;
}

function buttonLabel(state: State): string {
  switch (state.name) {
    case 'busy':
      return messages.board.saving;
    case 'similar':
      return messages.board.similar;
    case 'done':
      return state.label;
    case 'idle':
    case 'retry':
      return messages.board.save;
  }
}

function element<K extends keyof HTMLElementTagNameMap>(
  document: Document,
  tag: K,
  className: string,
): HTMLElementTagNameMap[K] {
  const created = document.createElement(tag);
  created.className = className;
  return created;
}

function promptButton(document: Document, label: string, onClick: () => void): HTMLButtonElement {
  const button = document.createElement('button');
  button.type = 'button';
  button.textContent = label;
  button.addEventListener('click', onClick);
  return button;
}

/** Fills `prompt` with "Applied? Mark it" and Dismiss, and shows it. */
function showAppliedPrompt(prompt: HTMLElement, onMark: () => void): void {
  const document = prompt.ownerDocument;
  const hide = () => {
    prompt.hidden = true;
  };
  prompt.replaceChildren(
    promptButton(document, messages.board.appliedPrompt, () => {
      hide();
      onMark();
    }),
    promptButton(document, messages.board.dismiss, hide),
  );
  prompt.hidden = false;
}

/** Calls `onApply` when the user clicks the board's own apply button. Returns a cleanup. */
function watchClicks(document: Document, selector: string | null, onApply: () => void) {
  if (selector === null) return () => undefined;
  const onClick = (event: Event) => {
    if (event.target instanceof Element && event.target.closest(selector) !== null) onApply();
  };
  document.addEventListener('click', onClick, true);
  return () => {
    document.removeEventListener('click', onClick, true);
  };
}

function createElements(document: Document) {
  const root = element(document, 'div', 'tf-root');
  const button = element(document, 'button', 'tf-save');
  button.type = 'button';
  const status = element(document, 'p', 'tf-status');
  status.setAttribute('role', 'status');
  const prompt = element(document, 'div', 'tf-prompt');
  prompt.hidden = true;
  root.append(button, status, prompt);
  return { root, button, status, prompt };
}

/**
 * The in-page "Save to TrackFill" button on boards that allow it (never LinkedIn). It reads the page
 * only when clicked, and never clicks or submits anything on the page itself.
 */
export function createBoardButton(deps: BoardButtonDependencies) {
  const { document } = deps;
  const { root, button, status, prompt } = createElements(document);

  let state: State = { name: 'idle' };

  function setState(next: State): void {
    state = next;
    button.disabled = state.name === 'busy';
    button.textContent = buttonLabel(state);
    status.textContent = state.name === 'retry' ? state.label : '';
  }

  async function save(stage?: 'applied'): Promise<void> {
    // "Save anyway": a second click after the similar-job warning.
    const force = state.name === 'similar';
    setState({ name: 'busy' });
    const parse = parseJobPage(document, {
      url: deps.location(),
      selection: document.getSelection()?.toString(),
    });
    const reply = pageSaveReplySchema.safeParse(
      await deps.send({
        type: 'save-from-page',
        fields: parse.fields,
        source: parse.source,
        force,
        ...(stage === undefined ? {} : { stage }),
      }),
    );
    setState(
      reply.success ? labelFor(reply.data) : { name: 'retry', label: messages.board.failed },
    );
  }

  function markApplied(): void {
    const jobId = state.name === 'done' ? state.jobId : undefined;
    if (jobId === undefined) {
      void save('applied');
      return;
    }
    void deps.send({ type: 'mark-applied', jobId }).then(() => {
      setState({ name: 'done', label: messages.board.applied, jobId });
    });
  }

  button.addEventListener('click', () => {
    if (state.name !== 'done') void save();
  });
  setState(state);

  return {
    root,
    button,
    prompt,
    status,
    /** Offers "Mark as applied" after the board's own apply button is clicked. */
    watchApplyButton: () =>
      watchClicks(document, deps.site.applyButtonSelector, () => {
        showAppliedPrompt(prompt, markApplied);
      }),
  };
}

export const BOARD_BUTTON_CSS = `
.tf-root { position: fixed; right: 16px; bottom: 16px; z-index: 2147483647; font: 14px/1.4 system-ui, sans-serif; display: flex; flex-direction: column; align-items: flex-end; gap: 6px; }
.tf-save, .tf-prompt button { border: 0; border-radius: 6px; padding: 8px 12px; background: #0f766e; color: #fff; font: inherit; font-weight: 600; cursor: pointer; box-shadow: 0 2px 6px rgb(0 0 0 / 0.2); }
.tf-save:disabled { opacity: 0.7; cursor: default; }
.tf-save:focus-visible, .tf-prompt button:focus-visible { outline: 2px solid #134e4a; outline-offset: 2px; }
.tf-status:empty { display: none; }
.tf-status { margin: 0; background: #fff; color: #7f1d1d; border-radius: 6px; padding: 4px 8px; }
.tf-prompt { display: flex; gap: 6px; }
.tf-prompt[hidden] { display: none; }
.tf-prompt button + button { background: #fff; color: #334155; }
@media (prefers-reduced-motion: no-preference) { .tf-save { transition: background 120ms; } }
`;
