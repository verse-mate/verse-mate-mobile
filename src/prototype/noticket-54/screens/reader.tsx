import { type ReactNode, useEffect, useRef, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import ChapterScreen from '@/app/bible/[bookId]/[chapterNumber]';
import { useActiveView } from '@/hooks/bible';
import { go } from '../api';
import { PlanBar } from '../plan-bar';

const DAY = ['Psalm 1', 'Genesis 1:1-13', 'Genesis 1:14-23', 'Genesis 1:24-2:3'];

export type ReaderVariant = 'plan-bar' | 'plan-bar-last' | 'plan-bar-explanation';

export function Reader({
  view,
  children,
}: {
  view: 'bible' | 'explanations';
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
  if (!viewSet) return null;
  return (
    <View style={styles.flex}>
      <ChapterScreen />
      {children}
    </View>
  );
}

export function PlanReader({ variant }: { variant: ReaderVariant }) {
  const insets = useSafeAreaInsets();
  const position = variant === 'plan-bar-last' ? 4 : 2;
  return (
    <Reader view={variant === 'plan-bar-explanation' ? 'explanations' : 'bible'}>
      <PlanBar
        label={DAY[position - 1]}
        position={position}
        total={DAY.length}
        onNext={() => (position === DAY.length ? go('complete/day') : go('reader/plan-bar-last'))}
        bottom={insets.bottom + 64}
      />
    </Reader>
  );
}

const styles = StyleSheet.create({ flex: { flex: 1 } });
