<script lang="ts">
  import { encode } from 'uqr';

  interface Props {
    /** The text to encode. */
    link: string;
    /** The image's accessible name, which says what the code holds rather than spelling it out. */
    label: string;
    testId?: string;
  }

  let { link, label, testId = 'invite-qr' }: Props = $props();
  const uid = $props.id();
  const QUIET_ZONE = 2;

  const code = $derived(encode(link, { border: 0 }));
  const path = $derived(
    code.data
      .flatMap((row, y) => row.flatMap((dark, x) => (dark ? [`M${x} ${y}h1v1h-1z`] : [])))
      .join(''),
  );
  const extent = $derived(code.size + QUIET_ZONE * 2);
</script>

<svg
  class="qr"
  role="img"
  aria-labelledby="{uid}-title"
  viewBox="{-QUIET_ZONE} {-QUIET_ZONE} {extent} {extent}"
  shape-rendering="crispEdges"
  data-testid={testId}
>
  <title id="{uid}-title">{label}</title>
  <rect x={-QUIET_ZONE} y={-QUIET_ZONE} width={extent} height={extent} fill="#fff" />
  <path d={path} fill="#000" />
</svg>

<style>
  .qr {
    display: block;
    height: auto;
    inline-size: min(16rem, 100%);
    margin-inline: auto;
  }
</style>
