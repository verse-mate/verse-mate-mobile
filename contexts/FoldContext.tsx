/**
 * The fold of an open foldable (iPhone Duo): the reserved regions iOS reports and the hinge, for
 * DeviceInfoContext, which splits the reader on the fold (#458).
 *
 * react-native-reserved-regions reports regions from a native view that wraps the whole app, and its
 * first report re-renders the app synchronously during the first layout. On a real iPhone that left the
 * reader's tab pills undrawn after a cold start on Insight. Only a foldable has a fold, so only there
 * (utils/foldable.ts, by model) is that view mounted; every other device gets no regions and no hinge, as
 * before #458.
 */
import { type Hinge, useHinge } from 'expo-hinge';
import { createContext, type ReactNode, useContext, useMemo } from 'react';
import { type ReservedRegion, ReservedRegionsProvider, useReservedRegions } from 'react-native-reserved-regions';
import { isFoldable } from '@/utils/foldable';

export interface Fold {
  /** Regions iOS reserves on the display (a bent fold is a `division`) */
  regions: readonly ReservedRegion[];
  /** The hinge's state, or null on a device without one */
  hinge: Hinge | null;
}

const NO_FOLD: Fold = { regions: [], hinge: null };

const FoldContext = createContext<Fold>(NO_FOLD);

function FoldReporter({ children }: { children: ReactNode }) {
  const regions = useReservedRegions();
  const hinge = useHinge();
  const fold = useMemo(() => ({ regions, hinge }), [regions, hinge]);
  return <FoldContext.Provider value={fold}>{children}</FoldContext.Provider>;
}

/** Put it at the app's root. A device that does not fold renders its children alone. */
export function FoldProvider({ children }: { children: ReactNode }) {
  // A device's model does not change while the app runs, so this never switches trees.
  if (!isFoldable()) return children;
  return (
    <ReservedRegionsProvider style={{ flex: 1 }}>
      <FoldReporter>{children}</FoldReporter>
    </ReservedRegionsProvider>
  );
}

/** The display's fold: no regions and no hinge outside a FoldProvider or on a device that does not fold */
export function useFold(): Fold {
  return useContext(FoldContext);
}
