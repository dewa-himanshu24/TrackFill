import { useId } from 'react';

import { messages } from '../../i18n/messages.ts';
import type { ProfileFormErrors, ProfileFormValues } from './profile-form-model.ts';

export type FieldName = keyof ProfileFormValues;
/** Fields with their own label; the country is a radio group of its own. */
type LabelledField = Exclude<FieldName, 'country'>;
export type OnFieldChange = (name: FieldName, value: string) => void;

const inputClass =
  'mt-1 w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm focus-visible:outline-2 focus-visible:outline-brand-700 aria-invalid:border-red-600';

interface FieldProps {
  readonly name: LabelledField;
  readonly values: ProfileFormValues;
  readonly errors: ProfileFormErrors;
  readonly onChange: OnFieldChange;
  readonly hint?: string | undefined;
}

function useFieldIds(name: FieldName, errors: ProfileFormErrors, hint: string | undefined) {
  const id = useId();
  const error = errors[name];
  const describedBy = [
    hint === undefined ? null : `${id}-hint`,
    error === undefined ? null : `${id}-error`,
  ]
    .filter((value) => value !== null)
    .join(' ');
  return { id, error, describedBy: describedBy === '' ? undefined : describedBy };
}

function Messages({
  id,
  hint,
  error,
}: {
  id: string;
  hint?: string | undefined;
  error?: string | undefined;
}) {
  return (
    <>
      {hint === undefined ? null : (
        <p id={`${id}-hint`} className="mt-1 text-xs text-slate-500">
          {hint}
        </p>
      )}
      {error === undefined ? null : (
        <p id={`${id}-error`} className="mt-1 text-sm text-red-700">
          {error}
        </p>
      )}
    </>
  );
}

const INPUT_TYPES: Partial<Record<FieldName, string>> = {
  email: 'email',
  phone: 'tel',
  linkedinUrl: 'url',
  githubUrl: 'url',
  portfolioUrl: 'url',
};

const AUTOCOMPLETE: Partial<Record<FieldName, string>> = {
  fullName: 'name',
  email: 'email',
  phone: 'tel',
  city: 'address-level2',
};

const NUMERIC = new Set<FieldName>([
  'yearsOfExperience',
  'currentCtcLakhs',
  'expectedCtcLakhs',
  'noticePeriodDays',
  'desiredSalaryUsd',
]);

export function TextField({ name, values, errors, onChange, hint }: FieldProps) {
  const { id, error, describedBy } = useFieldIds(name, errors, hint);
  return (
    <div>
      <label htmlFor={id} className="block text-sm font-medium text-slate-800">
        {messages.profile.fields[name]}
      </label>
      <input
        id={id}
        name={name}
        type={INPUT_TYPES[name] ?? 'text'}
        inputMode={NUMERIC.has(name) ? 'decimal' : undefined}
        autoComplete={AUTOCOMPLETE[name] ?? 'off'}
        value={values[name]}
        aria-invalid={error === undefined ? undefined : true}
        aria-describedby={describedBy}
        className={inputClass}
        onChange={(event) => {
          onChange(name, event.target.value);
        }}
      />
      <Messages id={id} hint={hint} error={error} />
    </div>
  );
}

export function SelectField({
  name,
  values,
  errors,
  onChange,
  hint,
  options,
}: FieldProps & { readonly options: readonly (readonly [string, string])[] }) {
  const { id, error, describedBy } = useFieldIds(name, errors, hint);
  return (
    <div>
      <label htmlFor={id} className="block text-sm font-medium text-slate-800">
        {messages.profile.fields[name]}
      </label>
      <select
        id={id}
        name={name}
        value={values[name]}
        aria-invalid={error === undefined ? undefined : true}
        aria-describedby={describedBy}
        className={inputClass}
        onChange={(event) => {
          onChange(name, event.target.value);
        }}
      >
        {options.map(([value, label]) => (
          <option key={value} value={value}>
            {label}
          </option>
        ))}
      </select>
      <Messages id={id} hint={hint} error={error} />
    </div>
  );
}

export function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <fieldset className="rounded-lg border border-slate-200 p-4">
      <legend className="px-1 text-base font-semibold text-slate-900">{title}</legend>
      <div className="grid gap-4 sm:grid-cols-2">{children}</div>
    </fieldset>
  );
}
