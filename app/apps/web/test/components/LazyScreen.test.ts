import { render, screen, waitFor } from '@testing-library/svelte';
import { createRawSnippet } from 'svelte';
import { describe, expect, it } from 'vitest';
import LazyScreen from '../../src/components/LazyScreen.svelte';

const shown = createRawSnippet(() => ({
  render: () => '<main><h1 tabindex="-1">Loaded</h1></main>',
}));

const props = (load: () => Promise<unknown>) => ({
  load,
  title: 'Rules',
  back: 'Back',
  failed: "This page couldn't be loaded.",
  reload: 'Reload',
  testId: 'rules',
  children: shown,
});

describe('LazyScreen', () => {
  it('says so, with a Reload button, when its code cannot be fetched', async () => {
    render(LazyScreen, { props: props(() => Promise.reject(new Error('offline'))) });
    expect(screen.getByTestId('rules-loading')).toBeTruthy();
    const alert = await screen.findByRole('alert');
    expect(alert.textContent).toBe("This page couldn't be loaded.");
    expect(screen.getByRole('button', { name: 'Reload' })).toBeTruthy();
    expect(screen.queryByTestId('rules-loading')).toBeNull();
  });

  it('draws a screen whose code has loaded before at once, with no stand-in', async () => {
    const load = () => Promise.resolve({});
    const first = render(LazyScreen, { props: props(load) });
    await screen.findByRole('heading', { name: 'Loaded' });
    first.unmount();
    render(LazyScreen, { props: props(load) });
    expect(screen.queryByTestId('rules-loading')).toBeNull();
    expect(screen.getByRole('heading', { name: 'Loaded' })).toBeTruthy();
  });

  it('hands focus from the stand-in to the failure', async () => {
    render(LazyScreen, { props: props(() => Promise.reject(new Error('offline'))) });
    screen.getByRole('heading', { level: 1 }).focus();
    await screen.findByRole('alert');
    await waitFor(() =>
      expect(document.activeElement).toBe(screen.getByRole('heading', { level: 1 })),
    );
    expect(screen.getByTestId('rules-failed')).toBeTruthy();
  });
});
