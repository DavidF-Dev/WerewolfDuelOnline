import raw from 'virtual:privacy';

/** A privacy notice as shown: its title line, and its paragraphs with their line breaks joined. */
export interface PrivacyNotice {
  title: string;
  paragraphs: readonly string[];
}

/** Reads a notice whose first line is its title and whose paragraphs are split by blank lines. */
export function parsePrivacy(text: string): PrivacyNotice {
  const [first = '', ...rest] = text.replace(/\r\n?/g, '\n').trim().split('\n');
  const paragraphs = rest
    .join('\n')
    .split(/\n[ \t]*\n/)
    .map((paragraph) => paragraph.trim().replace(/\s*\n\s*/g, ' '))
    .filter((paragraph) => paragraph !== '');
  return { title: first.trim(), paragraphs };
}

/** The privacy notice, which is written in English only. */
export const PRIVACY = parsePrivacy(raw);
