/**
 * Memorize: learn verses by heart. Two tabs: adding a verse (the verse of the day, the Bible,
 * the top 100) and the reader's own list. The same feature as the web's Memorize panel.
 */
import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useCallback, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { AddVerses } from '@/components/memorize/AddVerses';
import { MemorizePage } from '@/components/memorize/MemorizePage';
import { MyVerses } from '@/components/memorize/MyVerses';
import { Tabs } from '@/components/reading-plans/ui';
import { useMemorize } from '@/hooks/use-memorize';
import { syncMemorize } from '@/lib/memorize/sync';

type Tab = 'add' | 'mine';

export default function MemorizeScreen() {
  const { t } = useTranslation();
  const params = useLocalSearchParams<{ tab?: string }>();
  const memorize = useMemorize();
  // Opens on adding a verse, like the web
  const [tab, setTab] = useState<Tab>(params.tab === 'mine' ? 'mine' : 'add');
  const open = (itemId: string) => router.push(`/memorize/${itemId}`);

  // Opening Memorize fetches the account's list, so a verse added on the web is here at once
  useFocusEffect(
    useCallback(() => {
      void syncMemorize();
    }, [])
  );

  return (
    <MemorizePage
      title={t('memorize.title')}
      testID="memorize-list"
      band={
        <Tabs
          items={[
            { key: 'add', label: t('memorize.tabs.add') },
            { key: 'mine', label: t('memorize.tabs.mine') },
          ]}
          active={tab}
          onChange={setTab}
          testIDPrefix="memorize-tab"
        />
      }
    >
      {tab === 'add' ? (
        <AddVerses memorize={memorize} onOpenItem={open} />
      ) : (
        <MyVerses items={memorize.items} onOpenItem={open} />
      )}
    </MemorizePage>
  );
}
