/** One practice step of a verse on the Memorize list, then its result. */
import { router, useLocalSearchParams } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { goBack, MemorizePage } from '@/components/memorize/MemorizePage';
import { PracticeView } from '@/components/memorize/PracticeView';
import { useMemorize } from '@/hooks/use-memorize';
import { isUnlocked, METHODS, type Method, reference } from '@/lib/memorize/progress';
import { currentId } from '@/lib/memorize/store';

const isMethod = (value: string | undefined): value is Method =>
  METHODS.includes(value as Method);

export default function MemorizePracticeScreen() {
  const { t } = useTranslation();
  const params = useLocalSearchParams<{ itemId: string; method: string }>();
  const memorize = useMemorize();
  const item = memorize.items.find((i) => i.id === currentId(params.itemId ?? ''));
  const method = isMethod(params.method) ? params.method : null;
  // A step that is not open yet (an old link) is not practiced: the verse's page says why
  const usable = !!item && !!item.text && !!method && isUnlocked(item, method);

  return (
    <MemorizePage title={item ? reference(item) : t('memorize.title')} missing={!usable}>
      {usable && item && method ? (
        <PracticeView
          key={`${item.id}:${method}`}
          item={item}
          method={method}
          memorize={memorize}
          // The next step takes this one's place, so Back still leads to the verse's page
          onMethod={(next) => router.replace(`/memorize/${item.id}/${next}`)}
          onDone={goBack}
        />
      ) : null}
    </MemorizePage>
  );
}
