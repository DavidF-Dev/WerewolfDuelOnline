<script lang="ts">
  import type { Localiser } from '@wwd/client-core';
  import Screen from '../components/Screen.svelte';
  import { COPYRIGHT, FONT_CREDITS, OFL, SOFTWARE_CREDITS, THEME_CREDITS } from '../credits.js';
  import ListRow from '../kit/ListRow.svelte';
  import NamedText from '../kit/NamedText.svelte';
  import Panel from '../kit/Panel.svelte';
  import { PRIVACY } from '../privacy.js';

  interface Props {
    localiser: Localiser;
  }

  let { localiser: l }: Props = $props();

  const CHANGELOG_URL = 'https://github.com/DavidF-Dev/WerewolfDuelOnline/blob/main/CHANGELOG.md';
  const SOURCE_URL = 'https://github.com/DavidF-Dev/WerewolfDuelOnline';
</script>

<Screen title={l.t('about-heading')} testId="about" back={l.t('back')} tight>
  <Panel>
    <p class="version">{l.t('about-version', { version: __APP_VERSION__ })}</p>
    <ul class="links">
      <li>
        <a
          class="hit-area"
          href={CHANGELOG_URL}
          target="_blank"
          rel="noopener noreferrer"
          aria-label={l.t('about-whats-new-label')}
          data-testid="whats-new-link">{l.t('about-whats-new')}</a
        >
      </li>
      <li>
        <a
          class="hit-area"
          href={SOURCE_URL}
          target="_blank"
          rel="noopener noreferrer"
          aria-label={l.t('about-source-label')}
          data-testid="source-link">{l.t('about-source')}</a
        >
      </li>
    </ul>
    <p class="note">{COPYRIGHT}</p>
  </Panel>
  <Panel title={l.t('about-privacy-heading')} data-testid="privacy">
    <div class="privacy" lang="en">
      {#each PRIVACY.paragraphs as paragraph (paragraph)}
        <p>{paragraph}</p>
      {/each}
    </div>
  </Panel>
  <Panel title={l.t('about-credits-heading')}>
    <ul class="rows">
      {#each [...FONT_CREDITS, ...SOFTWARE_CREDITS] as credit (credit.name)}
        <ListRow
          >{l.t('about-credit-line', {
            name: credit.nameId === undefined ? credit.name : l.t(credit.nameId),
            licence: credit.licence,
          })}</ListRow
        >
      {/each}
      {#each THEME_CREDITS as credit (credit)}
        <ListRow>{l.t('about-theme-credit', { credit })}</ListRow>
      {/each}
    </ul>
  </Panel>
  <Panel title={l.t('about-licences-heading')}>
    <p>{l.t('about-fonts-notice', { licence: OFL })}</p>
  </Panel>
  <Panel>
    <p data-testid="unofficial-notice">
      <NamedText localiser={l} text={l.t('footer-unofficial')} />
    </p>
    <p class="note"><NamedText localiser={l} text={l.t('footer-not-affiliated')} /></p>
  </Panel>
</Screen>

<style>
  p {
    margin: 0;
  }

  p + p {
    margin-top: 4px;
  }

  .version {
    font-weight: 600;
  }

  .links {
    display: grid;
    gap: 4px;
    list-style: none;
    margin: 4px 0;
    padding: 0;
  }

  .links li {
    margin: 0;
  }

  .links a {
    font-weight: 600;
    text-underline-offset: 2px;
  }

  .privacy p + p {
    margin-top: 8px;
  }

  /* The notice's addresses break rather than widen a narrow screen. */
  .privacy {
    overflow-wrap: anywhere;
  }

  .rows {
    list-style: none;
    margin: 0;
    padding: 0;
  }
</style>
