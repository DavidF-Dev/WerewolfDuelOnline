import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { engineFtl } from '@wwd/engine';
import { createLocaliser, localiserFromSources, type HunterOutlook } from '@wwd/client-core';
import { hunterHint, planSummaryParts } from '../src/text.js';

const repository = join(process.cwd(), '../../..');
const read = (path: string): string => readFileSync(join(repository, path), 'utf8');

describe('plan summary', () => {
  it('the Fool in a plan summary takes the form the summary declares', () => {
    const l = localiserFromSources(
      'en',
      'en-GB',
      [engineFtl['en']!, read('app/packages/client-core/locales/en/ui.ftl')],
      [
        read('engine/crates/wwd-cli/tests/fixtures/grammar.ftl'),
        `plan-summary-short = { CHARACTER($character) } → { $targets }
    .list-case = acc
    .list-article = none
plan-summary-fool = { $case ->
        [acc] Narren
       *[other] Narr
    }
`,
      ],
    );
    expect(
      planSummaryParts(l, { character: 'hunter', targets: [{ character: 'witch' }, 'fool'] }),
    ).toEqual([
      { character: 'Jäger' },
      { text: ' → ' },
      { character: 'Hexe' },
      { text: ' + ' },
      { character: 'Narren' },
    ]);
  });
});

describe('the Hunter’s rule reminder', () => {
  const l = createLocaliser('en');
  const outlook = (wouldHit: boolean): HunterOutlook => ({
    wouldHit,
    character: 'wolfen',
    targets: 1,
  });

  it('says what the hit costs the opponent, or that it wins on their last Health', () => {
    expect(hunterHint(l, outlook(true), 2)).toBe(
      'Attacking costs your opponent 1 Health. Keeping the Cross brings you closer to holding 4.',
    );
    expect(hunterHint(l, outlook(true), 1)).toBe(
      'Attacking wins the game. Keeping the Cross brings you closer to holding 4.',
    );
  });

  it('says only that attacking takes a Cross when the attack is not known to hit', () => {
    const ask = "Without spending a Cross, your Hunter doesn't attack.";
    expect(hunterHint(l, outlook(false), 2)).toBe(ask);
    expect(hunterHint(l, null, 2)).toBe(ask);
  });
});
