import { beforeEach, describe, expect, it, vi } from 'vitest';
import { get } from 'svelte/store';
import { hrefFor, localJoinHash, routeFor } from '../src/router.js';
import { RULES_SECTIONS, rulesHref } from '../src/rules/sections.js';

describe('routes', () => {
  it('local join takes an optional code', () => {
    expect(routeFor('#/local/join')).toEqual({ name: 'local-join' });
    expect(routeFor('#/local/join?code=K7Q2MX')).toEqual({ name: 'local-join', code: 'K7Q2MX' });
    expect(routeFor(localJoinHash('K7Q2MX'))).toEqual({ name: 'local-join', code: 'K7Q2MX' });
  });

  it('each rules section has a route of its own', () => {
    expect(routeFor('#/rules/round')).toEqual({ name: 'rules', section: 'round' });
    for (const section of RULES_SECTIONS) {
      expect(routeFor(rulesHref(section))).toEqual({ name: 'rules', section });
    }
  });

  it('an unknown rules section opens How to play', () => {
    expect(routeFor('#/rules/nope')).toEqual({ name: 'how-to-play' });
    expect(routeFor('#/rules')).toEqual({ name: 'how-to-play' });
  });

  it('the How to play address still opens How to play', () => {
    expect(routeFor('#/how-to-play')).toEqual({ name: 'how-to-play' });
  });

  it('the tutorial has a route of its own', () => {
    expect(routeFor('#/tutorial')).toEqual({ name: 'tutorial' });
    expect(hrefFor('tutorial')).toBe('#/tutorial');
  });

  it('a page opened on the tutorial opens How to play instead', async () => {
    location.hash = '#/tutorial';
    vi.resetModules();
    const router = await import('../src/router.js');
    expect(location.hash).toBe('#/how-to-play');
    expect(get(router.route)).toEqual({ name: 'how-to-play' });
    location.hash = '';
  });
});

describe('going up a level', () => {
  let router: typeof import('../src/router.js');
  let settles = 0;

  /** Resolves once the address change to `hash` is reported, after every change before it. */
  const reported = (hash: string): Promise<void> =>
    new Promise((resolve) => {
      const heard = (event: HashChangeEvent): void => {
        if (new URL(event.newURL).hash !== hash) return;
        window.removeEventListener('hashchange', heard);
        resolve();
      };
      window.addEventListener('hashchange', heard);
    });

  async function visit(hash: string): Promise<void> {
    const done = reported(hash);
    location.hash = hash;
    await done;
  }

  /** Loads a fresh router on a page opened at `hash`, with `state` as its entry's state. */
  async function openAt(hash: string, state: unknown = null): Promise<void> {
    history.replaceState(state, '', hash);
    vi.resetModules();
    router = await import('../src/router.js');
  }

  beforeEach(async () => {
    // Every address change from before is reported before this one, so none is left to arrive later.
    settles += 1;
    await visit(`#/settle-${settles}`);
    await openAt('#/');
  });

  it('each entry records the address of the entry before it', async () => {
    expect(router.previousHash()).toBeNull();
    await visit('#/how-to-play');
    expect(router.previousHash()).toBe('#/');
    await visit(rulesHref('goal'));
    expect(router.previousHash()).toBe('#/how-to-play');
  });

  it('a replaced entry keeps what came before the entry it replaces', async () => {
    await visit('#/how-to-play');
    await visit(rulesHref('goal'));
    router.replaceHash(rulesHref('setup'));
    expect(location.hash).toBe(rulesHref('setup'));
    expect(router.previousHash()).toBe('#/how-to-play');
  });

  it('two quick replacements both keep what came before', async () => {
    await visit('#/how-to-play');
    await visit(rulesHref('goal'));
    router.replaceHash(rulesHref('setup'));
    router.replaceHash(rulesHref('round'));
    expect(location.hash).toBe(rulesHref('round'));
    expect(router.previousHash()).toBe('#/how-to-play');
    await reported(rulesHref('round'));
    expect(router.previousHash()).toBe('#/how-to-play');
  });

  it('goes back when the page above is the entry before', async () => {
    await visit('#/how-to-play');
    await visit(rulesHref('goal'));
    const back = vi.spyOn(history, 'back').mockImplementation(() => undefined);
    router.goUpTo('how-to-play');
    expect(back).toHaveBeenCalledOnce();
    back.mockRestore();
  });

  it('shows the page above in place of this entry when it is not the entry before', async () => {
    await visit('#/tutorial');
    await visit(rulesHref('goal'));
    const back = vi.spyOn(history, 'back').mockImplementation(() => undefined);
    router.goUpTo('how-to-play');
    expect(back).not.toHaveBeenCalled();
    expect(location.hash).toBe('#/how-to-play');
    expect(router.previousHash()).toBe('#/tutorial');
    back.mockRestore();
  });

  it('replacing an entry with its own address changes nothing', async () => {
    await visit('#/how-to-play');
    router.replaceHash('#/how-to-play');
    expect(location.hash).toBe('#/how-to-play');
    expect(router.previousHash()).toBe('#/');
  });

  it('a page opened on a rules page goes up to How to play, then home, without leaving the app', async () => {
    await openAt(rulesHref('characters'));
    expect(router.previousHash()).toBeNull();
    const back = vi.spyOn(history, 'back').mockImplementation(() => undefined);
    router.goUpTo('how-to-play');
    expect(location.hash).toBe('#/how-to-play');
    expect(router.previousHash()).toBeNull();
    const home = reported('#/');
    router.goBack();
    await home;
    expect(back).not.toHaveBeenCalled();
    expect(router.previousHash()).toBe('#/how-to-play');
    back.mockRestore();
  });

  it('goes back in the history when a screen of the app came before', async () => {
    await visit('#/settings');
    const back = vi.spyOn(history, 'back').mockImplementation(() => undefined);
    router.goBack();
    expect(back).toHaveBeenCalledOnce();
    back.mockRestore();
  });

  it('a page reloaded on the tutorial opens How to play, keeping what came before', async () => {
    await openAt('#/tutorial', { wwdPrevious: '#/how-to-play' });
    expect(location.hash).toBe('#/how-to-play');
    // How to play then comes twice in a row, but its Back stays in the app.
    expect(router.previousHash()).toBe('#/how-to-play');
    await openAt('#/tutorial');
    expect(location.hash).toBe('#/how-to-play');
    expect(router.previousHash()).toBeNull();
  });
});
