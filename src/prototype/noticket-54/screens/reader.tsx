import { type ReactNode, useEffect, useRef, useState } from 'react';
import { Platform, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import ChapterScreen from '@/app/bible/[bookId]/[chapterNumber]';
import { useActiveView } from '@/hooks/bible';
import { go } from '../api';
import { PlanBar } from '../plan-bar';

const DAY = ['Psalm 1', 'Genesis 1:1-13', 'Genesis 1:14-23', 'Genesis 1:24-2:3'];
const INSIGHT_TOGGLE = '[data-testid="commentary-view-toggle"]';

const SEGMENTS: Record<ReaderVariant, { verse: number; endVerse: number } | undefined> = {
  'plan-bar': { verse: 1, endVerse: 13 },
  'plan-bar-last': { verse: 24, endVerse: 31 },
  'plan-bar-explanation': undefined,
};

export type ReaderVariant = 'plan-bar' | 'plan-bar-last' | 'plan-bar-explanation';

function useOpenInsightOnWeb(open: boolean) {
  useEffect(() => {
    if (!open || Platform.OS !== 'web') return;
    let tries = 0;
    const timer = setInterval(() => {
      const toggle = document.querySelector<HTMLElement>(INSIGHT_TOGGLE);
      tries += 1;
      if (toggle) toggle.click();
      if (toggle || tries > 40) clearInterval(timer);
    }, 100);
    return () => clearInterval(timer);
  }, [open]);
}

export function Reader({
  view,
  plan,
  segment,
  children,
}: {
  view: 'bible' | 'explanations';
  plan?: string;
  segment?: { verse: number; endVerse: number };
  children?: ReactNode;
}) {
  const { setActiveView } = useActiveView();
  const [viewSet, setViewSet] = useState(false);
  const started = useRef(false);
  useEffect(() => {
    if (started.current) return;
    started.current = true;
    setActiveView(view).then(() => setViewSet(true));
  }, [view, setActiveView]);
  useOpenInsightOnWeb(viewSet && view === 'explanations');
  if (!viewSet) return null;
  return (
    <View style={styles.flex}>
      <View style={styles.flex}>
        <ChapterScreen plan={plan} segment={segment} />
      </View>
      {children}
    </View>
  );
}

export function PlanReader({ variant }: { variant: ReaderVariant }) {
  const insets = useSafeAreaInsets();
  const position = variant === 'plan-bar-last' ? 4 : 2;
  return (
    <Reader
      view={variant === 'plan-bar-explanation' ? 'explanations' : 'bible'}
      plan="run"
      segment={SEGMENTS[variant]}
    >
      <View style={{ paddingBottom: insets.bottom + 8 }}>
        <PlanBar
          label={DAY[position - 1]}
          position={position}
          total={DAY.length}
          onNext={() => (position === DAY.length ? go('complete/day') : go('reader/plan-bar-last'))}
        />
      </View>
    </Reader>
  );
}

const styles = StyleSheet.create({ flex: { flex: 1 } });
