import { describe, expect, it } from 'vitest';

import { clampText, elementToText, htmlToText, shortText } from './html-to-text.ts';
import { htmlDocument } from './testing/dom.ts';

const owner = htmlDocument('<html><body></body></html>');

describe('htmlToText', () => {
  it('keeps paragraphs and bullets as line breaks', () => {
    const html =
      '<p>About   the role</p><ul><li>Build <b>APIs</b></li><li>Mentor</li></ul><p>Line one<br>Line two<br><br>New para</p>';
    expect(htmlToText(html, owner)).toBe(
      'About the role\n\n• Build APIs\n• Mentor\n\nLine one\nLine two\n\nNew para',
    );
  });

  it('drops scripts, styles and form controls, and runs nothing', () => {
    const html =
      '<p>Hello</p><script>window.ran = true</script><style>p{}</style><img src="x" onerror="window.ran=true"><button>Apply</button>';
    expect(htmlToText(html, owner)).toBe('Hello');
    expect((window as unknown as { ran?: boolean }).ran).toBeUndefined();
  });

  it('unescapes descriptions that were HTML-escaped twice', () => {
    expect(htmlToText('&lt;p&gt;Hi &amp;amp; bye&lt;/p&gt;', owner)).toBe('Hi & bye');
  });

  it('separates table cells and clamps long text at a word boundary', () => {
    expect(htmlToText('<table><tr><td>a</td><td>b</td></tr></table>', owner)).toBe('a b');
    const long = htmlToText(`<p>${'word '.repeat(100)}</p>`, owner, 60);
    expect(long.length).toBeLessThanOrEqual(60);
    expect(long.endsWith('word…')).toBe(true);
  });
});

describe('elementToText and helpers', () => {
  it('reads an element', () => {
    const document = htmlDocument('<div id="d"><h2>Title</h2><div>One</div><div>Two</div></div>');
    const element = document.getElementById('d');
    expect(element === null ? '' : elementToText(element)).toBe('Title\n\nOne\nTwo');
  });

  it('clamps and normalizes short fields', () => {
    expect(clampText('abc', 10)).toBe('abc');
    expect(clampText('abcdefghij', 5)).toBe('abcd…');
    expect(shortText('  Senior\n  Engineer ', 100)).toBe('Senior Engineer');
    expect(shortText('   ', 100)).toBeUndefined();
    expect(shortText(null, 100)).toBeUndefined();
  });
});
