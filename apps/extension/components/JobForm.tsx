import { JOB_LIMITS } from '@trackfill/shared';
import { useState } from 'react';

import { messages } from '../lib/messages.ts';
import { type Draft, FIELD_NAMES, type FieldName } from './draft.ts';
import { Button } from './ui.tsx';

const LABELS: Record<FieldName, string> = {
  title: messages.save.title,
  company: messages.save.company,
  location: messages.save.location,
  salaryText: messages.save.salary,
  expText: messages.save.experience,
  url: messages.save.url,
  description: messages.save.description,
};

const REQUIRED = new Set<FieldName>(['title', 'company']);

/** The editable job; nothing is saved until the user clicks the button. */
export function JobForm({
  draft,
  submitLabel,
  onSubmit,
}: {
  draft: Draft;
  submitLabel: string;
  onSubmit: (draft: Draft) => Promise<void>;
}) {
  const [fields, setFields] = useState(draft.fields);
  const [saving, setSaving] = useState(false);

  return (
    <form
      className="space-y-2"
      onSubmit={(event) => {
        event.preventDefault();
        setSaving(true);
        void onSubmit({ ...draft, fields }).finally(() => {
          setSaving(false);
        });
      }}
    >
      {FIELD_NAMES.map((name) => {
        const id = `field-${name}`;
        const common = {
          id,
          name,
          value: fields[name],
          maxLength: JOB_LIMITS[name],
          required: REQUIRED.has(name),
          className:
            'w-full rounded-md border border-slate-300 px-2 py-1 text-sm focus-visible:outline-2 focus-visible:outline-teal-700',
          onChange: (event: { target: { value: string } }) => {
            setFields((current) => ({ ...current, [name]: event.target.value }));
          },
        };
        return (
          <div key={name} className="space-y-0.5">
            <label htmlFor={id} className="block text-xs font-medium text-slate-700">
              {LABELS[name]}
              {REQUIRED.has(name) ? (
                <span className="sr-only"> ({messages.save.required})</span>
              ) : null}
              {REQUIRED.has(name) ? <span aria-hidden="true"> *</span> : null}
            </label>
            {name === 'description' ? (
              <textarea rows={4} {...common} />
            ) : (
              <input type={name === 'url' ? 'url' : 'text'} {...common} />
            )}
          </div>
        );
      })}
      <Button type="submit" variant="primary" disabled={saving} className="w-full">
        {saving ? messages.save.saving : submitLabel}
      </Button>
    </form>
  );
}
