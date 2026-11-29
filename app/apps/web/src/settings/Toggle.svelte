<script lang="ts">
  import Switch from '../kit/Switch.svelte';

  interface Props {
    label: string;
    /** A line under the setting that says what it does, which also describes the switch. */
    hint?: string;
    checked: boolean;
    /** The words shown for each state, so the state never depends on colour. */
    onText: string;
    offText: string;
    onchange: (checked: boolean) => void;
  }

  let { label, hint, checked, onText, offText, onchange }: Props = $props();
  const uid = $props.id();
</script>

<div data-part="setting">
  <label for="{uid}-switch" data-part="setting-name">{label}</label>
  <span data-part="setting-control">
    <Switch
      id="{uid}-switch"
      aria-describedby={hint === undefined ? undefined : `${uid}-hint`}
      {checked}
      {onText}
      {offText}
      {onchange}
    />
  </span>
  {#if hint !== undefined}
    <span id="{uid}-hint" class="note hint">{hint}</span>
  {/if}
</div>

<style>
  .hint {
    flex: 1 0 100%;
    margin-block: -6px 6px;
  }
</style>
