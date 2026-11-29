<script lang="ts" module>
  /** Each screen's code once loaded, so a later visit draws the screen at once. */
  const loadedCode = new Map<() => Promise<unknown>, unknown>();
</script>

<script lang="ts" generics="T">
  import { tick, untrack, type Snippet } from 'svelte';
  import Spinner from '../kit/Spinner.svelte';
  import { reloadApp } from '../pwa/update.js';
  import { focusScreenHeading } from '../shell.js';
  import Button from './Button.svelte';
  import Screen from './Screen.svelte';

  let {
    load,
    title,
    back,
    onback,
    status,
    failed,
    reload,
    testId,
    children,
  }: {
    /** Loads the screen's code, which is fetched apart from the start-up code. */
    load: () => Promise<T>;
    /** The screen's title, shown in the bar while its code loads. */
    title: string;
    /** The back button's accessible name. */
    back: string;
    /** What the back button does; by default it returns to the previous screen. */
    onback?: () => void;
    /** What the screen says while its code loads; a spinner alone without it. */
    status?: string;
    /** What the screen says when its code can't be fetched. */
    failed: string;
    /** The label of the button that reloads the app after a failed fetch. */
    reload: string;
    testId: string;
    /** The screen itself, drawn from the loaded code. */
    children: Snippet<[T]>;
  } = $props();
  let standIn = $state<HTMLElement>();

  const loading = untrack((): T | Promise<T> => {
    if (loadedCode.has(load)) return loadedCode.get(load) as T;
    const promise = load();
    // The screen's heading, or the failure's, takes focus over from the stand-in's, which leaves.
    const handOver = async (): Promise<void> => {
      const active = document.activeElement;
      if (active === null || !(standIn?.contains(active) ?? false)) return;
      await tick();
      focusScreenHeading();
    };
    void promise.then((code) => {
      loadedCode.set(load, code);
      return handOver();
    }, handOver);
    return promise;
  });
</script>

{#await loading}
  <div class="stand-in" bind:this={standIn}>
    <Screen {title} {back} {onback} testId="{testId}-loading">
      <p role="status">{status}<Spinner spaced={status !== undefined} /></p>
    </Screen>
  </div>
{:then loaded}
  {@render children(loaded)}
{:catch}
  <Screen {title} {back} {onback} testId="{testId}-failed">
    <p role="alert">{failed}</p>
    <Button onclick={() => void reloadApp()}>{reload}</Button>
  </Screen>
{/await}

<style>
  .stand-in {
    display: contents;
  }
</style>
