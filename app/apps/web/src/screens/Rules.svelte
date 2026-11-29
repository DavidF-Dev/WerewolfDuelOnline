<script lang="ts">
  import type { Localiser } from '@wwd/client-core';
  import Screen from '../components/Screen.svelte';
  import { goUpTo, replaceHash } from '../router.js';
  import RulesPage from '../rules/RulesPage.svelte';
  import { rulesHref, type RulesSection } from '../rules/sections.js';

  interface Props {
    localiser: Localiser;
    section: RulesSection;
  }

  let { localiser: l, section }: Props = $props();
</script>

<Screen
  title={l.t(`rules-${section}-title`)}
  testId="rules"
  back={l.t('back')}
  onback={() => goUpTo('how-to-play')}
>
  <RulesPage
    localiser={l}
    {section}
    titled={false}
    onNavigate={(to) => replaceHash(rulesHref(to))}
  />
</Screen>
