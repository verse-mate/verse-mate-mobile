/** One verse on the Memorize list: its text, progress and the four practice steps. */
import { router, useLocalSearchParams } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { goBack, MemorizePage } from '@/components/memorize/MemorizePage';
import { VerseView } from '@/components/memorize/VerseView';
import { Notice } from '@/components/reading-plans/ui';
import { useMemorize } from '@/hooks/use-memorize';
import { reference } from '@/lib/memorize/progress';
import { currentId } from '@/lib/memorize/store';

export default function MemorizeVerseScreen() {
  const { t } = useTranslation();
  const { itemId } = useLocalSearchParams<{ itemId: string }>();
  const memorize = useMemorize();
  const item = memorize.items.find((i) => i.id === currentId(itemId ?? ''));

  return (
    <MemorizePage title={item ? reference(item) : t('memorize.title')} missing={!item}>
      {item ? (
        item.text ? (
          <VerseView
            item={item}
            memorize={memorize}
            onMethod={(method) => router.push(`/memorize/${item.id}/${method}`)}
            onOpenItem={(id) => router.replace(`/memorize/${id}`)}
            onRemoved={goBack}
          />
        ) : (
          <Loading name={reference(item)} />
        )
      ) : null}
    </MemorizePage>
  );
}

function Loading({ name }: { name: string }) {
  const { t } = useTranslation();
  return (
    <Notice
      icon="book-heart-outline"
      title={name}
      body={t('memorize.verse.loading', { reference: name })}
    />
  );
}
