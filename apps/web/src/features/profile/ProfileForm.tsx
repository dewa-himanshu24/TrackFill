import { COUNTRIES, SELF_ID_OPTIONS, WORK_AUTHORIZATIONS } from '@trackfill/shared';

import { messages } from '../../i18n/messages.ts';
import { type OnFieldChange, Section, SelectField, TextField } from './fields.tsx';
import type { ProfileFormErrors, ProfileFormValues } from './profile-form-model.ts';

interface SectionProps {
  readonly values: ProfileFormValues;
  readonly errors: ProfileFormErrors;
  readonly onChange: OnFieldChange;
}

const text = messages.profile;
const yesNo = [
  ['', text.options.unset],
  ['yes', text.options.yes],
  ['no', text.options.no],
] as const;

function labelled<T extends string>(values: readonly T[], labels: Record<T, string>) {
  return values.map((value) => [value, labels[value]] as const);
}

export function ContactSection(props: SectionProps) {
  return (
    <Section title={text.sections.contact}>
      <TextField name="fullName" {...props} />
      <TextField name="email" {...props} />
      <TextField name="phone" {...props} />
      <TextField name="city" {...props} />
      <TextField name="linkedinUrl" {...props} />
      <TextField name="githubUrl" {...props} />
      <TextField name="portfolioUrl" {...props} />
    </Section>
  );
}

export function ExperienceSection(props: SectionProps) {
  return (
    <Section title={text.sections.experience}>
      <TextField name="yearsOfExperience" {...props} />
      <TextField name="skills" hint={text.hints.skills} {...props} />
    </Section>
  );
}

export function CountryChoice({ values, onChange }: SectionProps) {
  return (
    <fieldset className="rounded-lg border border-slate-200 p-4">
      <legend className="px-1 text-base font-semibold text-slate-900">
        {text.sections.country}
      </legend>
      <p className="text-sm text-slate-600">{text.countryHelp}</p>
      <div className="mt-3 flex gap-6">
        {COUNTRIES.map((country) => (
          <label key={country} className="flex items-center gap-2 text-sm">
            <input
              type="radio"
              name="country"
              value={country}
              checked={values.country === country}
              className="size-4 accent-brand-700 focus-visible:outline-2 focus-visible:outline-brand-700"
              onChange={() => {
                onChange('country', country);
              }}
            />
            {text.countries[country]}
          </label>
        ))}
      </div>
    </fieldset>
  );
}

export function IndiaSection(props: SectionProps) {
  return (
    <Section title={text.sections.india}>
      <TextField
        name="currentCtcLakhs"
        hint={`${text.hints.currentCtcLakhs} ${text.hints.sensitive}`}
        {...props}
      />
      <TextField name="expectedCtcLakhs" hint={text.hints.sensitive} {...props} />
      <TextField name="noticePeriodDays" {...props} />
      <TextField name="preferredCities" hint={text.hints.preferredCities} {...props} />
    </Section>
  );
}

export function UsSection(props: SectionProps) {
  return (
    <>
      <Section title={text.sections.us}>
        <TextField name="desiredSalaryUsd" hint={text.hints.sensitive} {...props} />
        <SelectField
          name="workAuthorization"
          options={[
            ['', text.options.unset],
            ...labelled(WORK_AUTHORIZATIONS, text.options.workAuthorization),
          ]}
          {...props}
        />
        <SelectField name="needsSponsorship" options={yesNo} {...props} />
        <SelectField name="willingToRelocate" options={yesNo} {...props} />
      </Section>
      <Section title={text.sections.selfId}>
        <p className="text-sm text-slate-600 sm:col-span-2">
          {text.hints.selfId} {text.hints.sensitive}
        </p>
        <SelectField
          name="gender"
          options={labelled(SELF_ID_OPTIONS.gender, text.options.gender)}
          {...props}
        />
        <SelectField
          name="ethnicity"
          options={labelled(SELF_ID_OPTIONS.ethnicity, text.options.ethnicity)}
          {...props}
        />
        <SelectField
          name="veteran"
          options={labelled(SELF_ID_OPTIONS.veteran, text.options.veteran)}
          {...props}
        />
        <SelectField
          name="disability"
          options={labelled(SELF_ID_OPTIONS.disability, text.options.disability)}
          {...props}
        />
      </Section>
    </>
  );
}
