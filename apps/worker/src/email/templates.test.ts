import { describe, expect, it } from 'vitest';

import { escapeHtml, reminderEmail } from './templates.ts';

const input = {
  to: 'asha@example.com',
  name: 'Asha Rao',
  jobTitle: 'Backend Engineer',
  company: 'Acme',
  note: 'Email the recruiter',
  dueDate: '2027-01-15',
  jobUrl: 'http://localhost:5173/board?job=abc',
  settingsUrl: 'http://localhost:5173/profile',
};

describe('reminderEmail', () => {
  it('names the job, the date and the note, with links', () => {
    const email = reminderEmail(input);
    expect(email.to).toBe('asha@example.com');
    expect(email.subject).toBe('Follow up: Backend Engineer at Acme');
    expect(email.text).toContain('Hi Asha,');
    expect(email.text).toContain('15 January 2027');
    expect(email.text).toContain('Your note: Email the recruiter');
    expect(email.text).toContain('http://localhost:5173/board?job=abc');
    expect(email.html).toContain('href="http://localhost:5173/profile"');
  });

  it('leaves the note out when there is none', () => {
    const email = reminderEmail({ ...input, note: null });
    expect(email.text).not.toContain('Your note');
    expect(email.html).not.toContain('Your note');
  });

  it('escapes everything that came from the user or a job page', () => {
    const email = reminderEmail({
      ...input,
      jobTitle: '<script>alert(1)</script>',
      company: 'A & "B"',
      note: "<img src=x onerror='x'>",
    });
    expect(email.html).not.toContain('<script>');
    expect(email.html).not.toContain('<img');
    expect(email.html).toContain('&lt;script&gt;');
    expect(email.html).toContain('A &amp; &quot;B&quot;');
  });

  it('greets without a name', () => {
    expect(reminderEmail({ ...input, name: '  ' }).text.startsWith('Hi,')).toBe(true);
  });
});

describe('escapeHtml', () => {
  it('escapes the five HTML characters', () => {
    expect(escapeHtml(`<a href="x">'&'</a>`)).toBe(
      '&lt;a href=&quot;x&quot;&gt;&#39;&amp;&#39;&lt;/a&gt;',
    );
  });
});
