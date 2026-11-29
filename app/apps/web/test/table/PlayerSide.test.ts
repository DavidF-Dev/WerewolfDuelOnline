import { render, screen, within } from '@testing-library/svelte';
import { afterEach, describe, expect, it } from 'vitest';
import type { Character, TargetCard } from '@wwd/engine';
import { createLocaliser } from '@wwd/client-core';
import PlayerSide from '../../src/table/PlayerSide.svelte';
import { planText } from '../../src/text.js';

const localiser = createLocaliser('en');

type Props = {
  who: 'you' | 'opponent';
  character: Character | null;
  initiative: { printed: number; effective: number } | null;
  targets: readonly TargetCard[] | null;
  placed: number | 'choosing' | null;
};

const KNIGHT: Props = {
  who: 'you',
  character: 'knight',
  initiative: { printed: 4, effective: 4 },
  targets: [{ character: 'wolfen' }, 'fool'],
  placed: null,
};

const FACE_DOWN: Props = {
  who: 'opponent',
  character: null,
  initiative: null,
  targets: null,
  placed: 'choosing',
};

function renderSide(props: Props) {
  const result = render(PlayerSide, { props: { localiser, ...props } });
  const side = result.container.querySelector<HTMLElement>('[role="group"]')!;
  const part = (name: string): HTMLElement | null =>
    side.querySelector<HTMLElement>(`[data-part="${name}"]`);
  const chips = (): string[] =>
    Array.from(
      side.querySelectorAll<HTMLElement>(
        '[data-part="side-target"]:not([hidden], [data-overflow])',
      ),
      (chip) => chip.querySelector('[aria-hidden="true"]')?.textContent?.trim() ?? '',
    );
  // What a screen reader hears when it reaches the side's card: its name, then its description.
  const description = (): string => {
    const card = side.querySelector<HTMLElement>('.hit');
    const ids = card?.getAttribute('aria-describedby')?.split(' ') ?? [];
    return ids.map((id) => document.getElementById(id)?.textContent ?? '').join(' ');
  };
  return { ...result, side, part, chips, description };
}

/** Lays the chips out two to a row, 20 px apart, as `offsetTop` reports them. */
function twoChipsARow(): () => void {
  const original = Object.getOwnPropertyDescriptor(HTMLElement.prototype, 'offsetTop');
  Object.defineProperty(HTMLElement.prototype, 'offsetTop', {
    configurable: true,
    get(this: HTMLElement) {
      const parent = this.parentElement;
      const out = (item: HTMLElement): boolean =>
        item.hidden || item.dataset['overflow'] !== undefined;
      if (parent === null || out(this)) return 0;
      const shown = Array.from(parent.children).filter((child) => !out(child as HTMLElement));
      return Math.floor(shown.indexOf(this) / 2) * 20;
    },
  });
  return () => {
    if (original !== undefined) Object.defineProperty(HTMLElement.prototype, 'offsetTop', original);
  };
}

let restore: (() => void) | null = null;
afterEach(() => {
  restore?.();
  restore = null;
});

describe('PlayerSide', () => {
  it('shows You or Opponent and the initiative on one line each', () => {
    for (const [props, who] of [
      [KNIGHT, 'You'],
      [{ ...KNIGHT, who: 'opponent' }, 'Opponent'],
    ] as const) {
      const { part, unmount } = renderSide(props);
      const line1 = part('side-who')!;
      const line2 = part('side-initiative')!;
      expect(line1.textContent?.trim()).toBe(who);
      expect(line2.textContent?.trim()).toBe('Initiative 4');
      for (const line of [line1, line2]) {
        expect(line.style.whiteSpace, 'a fitted one-line label').toBe('nowrap');
      }
      unmount();
    }
  });

  it('a changed initiative reads 4 → 3', () => {
    const { part, description } = renderSide({
      ...KNIGHT,
      initiative: { printed: 4, effective: 3 },
    });
    expect(part('side-initiative')?.textContent?.trim()).toBe('Initiative 4 → 3');
    expect(part('side-initiative')?.getAttribute('aria-hidden'), 'its arrow is not read').toBe(
      'true',
    );
    expect(part('side-initiative-spoken')?.textContent).toBe('Initiative 3 (printed 4)');
    expect(description()).toContain('Initiative 3 (printed 4)');
  });

  it('a face-down side reads Initiative ? and shows the pill', () => {
    const { part, side, chips } = renderSide(FACE_DOWN);
    expect(part('side-who')?.textContent?.trim()).toBe('Opponent');
    const initiative = part('side-initiative')!;
    expect(initiative.textContent?.trim()).toBe('Initiative ?');
    expect(initiative.classList).toContain('muted');
    expect(side.querySelector('.card'), 'no character card').toBeNull();
    expect(screen.getByRole('img', { name: 'Character face down' })).toBe(part('side-face-down'));
    expect(part('side-initiative-spoken')?.textContent).toBe('Initiative unknown');
    expect(part('side-pill')).not.toBeNull();
    expect(chips()).toEqual([]);
    expect(side.getAttribute('aria-label')).toBe("Opponent's side");
  });

  it('the pill reads +?, +0 and +n, muted for +? and +0', () => {
    for (const [placed, text, name, muted] of [
      ['choosing', '+?', 'Still choosing Hourglasses', true],
      [0, '+0', 'Placed 0 Hourglasses', true],
      [1, '+1', 'Placed 1 Hourglass', false],
      [3, '+3', 'Placed 3 Hourglasses', false],
    ] as const) {
      const { part, unmount } = renderSide({ ...FACE_DOWN, placed });
      const pill = part('side-pill')!;
      expect(pill.textContent?.trim(), String(placed)).toBe(text);
      expect(pill.getAttribute('role')).toBe('img');
      expect(pill.getAttribute('aria-label')).toBe(name);
      expect(pill.classList.contains('muted'), `${text} muted`).toBe(muted);
      expect(pill.querySelector('[data-part="marker"].hourglass'), 'an Hourglass token').not.toBe(
        null,
      );
      unmount();
    }
  });

  it('one chip per target in card order', () => {
    const targets: TargetCard[] = ['fool', { character: 'wolfen' }, { character: 'wolf_king' }];
    const { chips, part, description } = renderSide({ ...KNIGHT, targets });
    expect(chips()).toEqual(['→ Fool', '→ Wolfen', '→ Wolf King']);
    expect(part('side-more')?.hidden, 'no "+n" while every chip fits').toBe(true);
    expect(part('side-pill'), 'chips instead of the pill').toBeNull();
    expect(description()).toBe(
      `You: ${planText(localiser, { character: 'knight', targets })}. Initiative 4.`,
    );
  });

  it('five targets show two rows and +n', () => {
    restore = twoChipsARow();
    const targets: TargetCard[] = [
      { character: 'hunter' },
      { character: 'knight' },
      { character: 'seer' },
      { character: 'witch' },
      { character: 'villager' },
    ];
    const { chips, part, description } = renderSide({
      ...KNIGHT,
      character: 'wolf_king',
      initiative: { printed: 2, effective: 2 },
      targets,
    });
    expect(chips()).toEqual(['→ Hunter', '→ Knight', '→ Seer']);
    const more = part('side-more')!;
    expect(more.hidden).toBe(false);
    expect(more.textContent?.trim()).toBe('+2');
    const shown = Array.from(part('side-targets')!.children).filter(
      (child) => !(child as HTMLElement).hidden && !(child as HTMLElement).dataset['overflow'],
    );
    expect(new Set(shown.map((child) => (child as HTMLElement).offsetTop)).size).toBe(2);
    const label = description();
    for (const name of ['Hunter', 'Knight', 'Seer', 'Witch', 'Villager']) {
      expect(label, `the card's description names the ${name}`).toContain(name);
    }
  });

  it('with more targets than chips, every target is still heard and "+n" is not', () => {
    restore = twoChipsARow();
    const names = ['Hunter', 'Knight', 'Seer', 'Witch', 'Villager'];
    const targets: TargetCard[] = ['hunter', 'knight', 'seer', 'witch', 'villager'].map(
      (character) => ({ character }) as TargetCard,
    );
    const { side, part } = renderSide({
      ...KNIGHT,
      character: 'wolf_king',
      initiative: { printed: 2, effective: 2 },
      targets,
    });
    expect(part('side-more')?.textContent?.trim(), 'the eye sees +2').toBe('+2');
    expect(part('side-more')?.getAttribute('aria-hidden')).toBe('true');
    const list = within(side).getByRole('list', { name: 'Targets' });
    const heard = within(list)
      .getAllByRole('listitem')
      .map((item) => item.querySelector('.visually-hidden')?.textContent);
    expect(heard, 'all five names, and no "+2"').toEqual(names);
  });

  it('a showdown side says in its name whether it acts first or second', () => {
    for (const [position, said] of [
      [1, 'Acts first.'],
      [2, 'Acts second.'],
    ] as const) {
      const result = render(PlayerSide, { props: { localiser, ...KNIGHT, position } });
      const card = result.container.querySelector('.hit');
      const name = document.getElementById(
        card?.getAttribute('aria-describedby') ?? '',
      )?.textContent;
      expect(name).toBe(
        `You: ${planText(localiser, { character: 'knight', targets: [...KNIGHT.targets!] })}. Initiative 4. ${said}`,
      );
      result.unmount();
    }
    const { description } = renderSide(KNIGHT);
    expect(description(), 'unsaid without a position').not.toMatch(/Acts/);
  });

  it("a side's who, initiative and targets are in the accessibility tree", () => {
    for (const [who, name] of [
      ['you', 'Your side'],
      ['opponent', "Opponent's side"],
    ] as const) {
      const { side, part, unmount } = renderSide({ ...KNIGHT, who });
      expect(screen.getByRole('group', { name })).toBe(side);
      for (const shown of ['side-who', 'side-initiative', 'side-targets']) {
        expect(part(shown)?.closest('[aria-hidden="true"]'), shown).toBeNull();
      }
      const list = within(side).getByRole('list', { name: 'Targets' });
      const heard = within(list)
        .getAllByRole('listitem')
        .map((item) => item.querySelector('.visually-hidden')?.textContent);
      expect(heard, 'each target by name, without its arrow').toEqual(['Wolfen', 'Fool']);
      unmount();
    }
  });

  it("the card is described by its side's text", () => {
    const { side, description } = renderSide(KNIGHT);
    const card = within(side).getByRole('img', { name: /^3, Knight, Human[.] / });
    expect(card.getAttribute('aria-describedby')).not.toBeNull();
    const plan = planText(localiser, { character: 'knight', targets: [...KNIGHT.targets!] });
    expect(description()).toBe(`You: ${plan}. Initiative 4.`);
  });

  it('the character name is not repeated beside the card', () => {
    const { side } = renderSide(KNIGHT);
    const card = side.querySelector('.card')!;
    expect(card, 'the card is drawn').not.toBeNull();
    const beside = Array.from(side.querySelectorAll<HTMLElement>('[data-part^="side-"]'))
      .filter((element) => !card.contains(element))
      .map((element) => element.textContent ?? '')
      .join(' ');
    expect(beside).not.toContain('Knight');
    expect(screen.getByRole('img', { name: /Knight/ })).toBeTruthy();
  });
});
