import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { PRIVACY, parsePrivacy } from '../src/privacy.js';

describe('the privacy notice', () => {
  it('takes its first line as the title and splits paragraphs on blank lines', () => {
    expect(parsePrivacy('Title\nFirst line.\n\nSecond\nparagraph.\n  \nThird.\n')).toEqual({
      title: 'Title',
      paragraphs: ['First line.', 'Second paragraph.', 'Third.'],
    });
  });

  it('reads Windows line endings', () => {
    expect(parsePrivacy('Title\r\nOne.\r\n\r\nTwo.\r\n')).toEqual({
      title: 'Title',
      paragraphs: ['One.', 'Two.'],
    });
  });

  it('is the file at the repository root', () => {
    const text = readFileSync(join(process.cwd(), '../../../PRIVACY.txt'), 'utf8');
    expect(PRIVACY).toEqual(parsePrivacy(text));
    expect(PRIVACY.title).toBe('Werewolf: Duel! Online - privacy');
    expect(PRIVACY.paragraphs[0]).toMatch(/^Effective 30 November 2026\./);
    expect(PRIVACY.paragraphs.at(-1)).toBe('Contact: contact@davidfdev.com');
  });
});
