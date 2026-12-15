import { useEffect, useState } from 'react';

import { messages } from '../lib/messages.ts';
import type { FillReply } from '../lib/protocol.ts';
import { useServices } from './services.ts';
import { Button, Notice } from './ui.tsx';

type State =
  | { readonly name: 'idle' }
  | { readonly name: 'busy' }
  | { readonly name: 'done'; readonly reply: FillReply };

function hostOf(origin: string): string {
  return new URL(origin).host;
}

function errorText(reply: Extract<FillReply, { kind: 'error' }>): string {
  if (reply.reason === 'not-connected') return messages.errors.notConnected;
  return messages.errors.failed;
}

function Result({ reply, onAllow }: { reply: FillReply; onAllow: (origin: string) => void }) {
  const services = useServices();
  if (reply.kind === 'unsupported') return <Notice tone="info">{messages.fill.unsupported}</Notice>;
  if (reply.kind === 'error') return <Notice tone="error">{errorText(reply)}</Notice>;
  const nothing = reply.filled === 0 && reply.fillable > 0;
  return (
    <div className="space-y-2">
      <Notice tone={nothing ? 'info' : 'success'}>
        {messages.fill.result(reply.filled, reply.fillable)}
      </Notice>
      {nothing ? (
        <Button
          variant="ghost"
          onClick={() => void services.openTab(`${services.webOrigin}/profile`)}
        >
          {messages.fill.openProfile}
        </Button>
      ) : null}
      {reply.blocked.map((origin) => (
        <div key={origin} className="space-y-1">
          <Notice tone="warning">{messages.fill.blocked(hostOf(origin))}</Notice>
          <Button
            onClick={() => {
              onAllow(origin);
            }}
          >
            {messages.fill.allow(hostOf(origin))}
          </Button>
        </div>
      ))}
    </div>
  );
}

type Site = { readonly origin: string; readonly enabled: boolean } | null;

/** "Show a Fill button on this site": a checkbox, since it is a setting the user can undo. */
function SiteButtonToggle() {
  const services = useServices();
  const [site, setSite] = useState<Site>(null);

  useEffect(() => {
    let live = true;
    void services.fillButton.site().then((found) => {
      if (live) setSite(found);
    });
    return () => {
      live = false;
    };
  }, [services]);

  if (site === null) return null;
  const host = hostOf(site.origin);

  async function toggle(enabled: boolean) {
    if (site === null) return;
    if (await services.fillButton.set(site.origin, enabled)) setSite({ ...site, enabled });
  }

  return (
    <div className="space-y-1 text-sm">
      <label className="flex items-center gap-2">
        <input
          type="checkbox"
          className="size-4 accent-teal-700"
          checked={site.enabled}
          aria-describedby="fill-site-help"
          onChange={(event) => void toggle(event.currentTarget.checked)}
        />
        {messages.fill.siteButton(host)}
      </label>
      <p id="fill-site-help" className="text-xs text-slate-600">
        {messages.fill.siteButtonHelp}
      </p>
    </div>
  );
}

/**
 * "Fill this form": fills the tab in front from the profile, after this click only. It never
 * submits; the page outlines every field it filled. Embedded forms on another site (an ATS iframe)
 * need that site's permission, asked for here on a click.
 */
export function FillCard() {
  const services = useServices();
  const [state, setState] = useState<State>({ name: 'idle' });

  async function fill() {
    setState({ name: 'busy' });
    setState({ name: 'done', reply: await services.fillForm() });
  }

  async function allow(origin: string) {
    if (await services.allowSite(origin)) await fill();
  }

  return (
    <section aria-labelledby="fill-title" className="mt-4 space-y-2 border-t border-slate-200 pt-3">
      <h2 id="fill-title" className="text-base font-semibold">
        {messages.fill.heading}
      </h2>
      <Button variant="primary" disabled={state.name === 'busy'} onClick={() => void fill()}>
        {state.name === 'busy' ? messages.fill.filling : messages.fill.button}
      </Button>
      <SiteButtonToggle />
      {state.name === 'done' ? (
        <Result reply={state.reply} onAllow={(origin) => void allow(origin)} />
      ) : null}
    </section>
  );
}
