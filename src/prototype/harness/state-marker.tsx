import { useEffect, useState } from 'react';
import { Platform, View } from 'react-native';
import { untilQuiet } from './quiet';

const QUIET_MS = 1000;
const LIMIT_MS = 15_000;

export function StateMarker({ id }: { id: string }) {
  const [shown, setShown] = useState(Platform.OS === 'web');
  useEffect(() => {
    if (shown) return;
    let mounted = true;
    void untilQuiet(QUIET_MS, LIMIT_MS).then(() => mounted && setShown(true));
    return () => {
      mounted = false;
    };
  }, [shown]);
  if (!shown) return null;
  return (
    <View
      testID={`prototype-state:${id}`}
      accessible
      accessibilityLabel={`prototype-state:${id}`}
      pointerEvents="none"
      style={{ position: 'absolute', left: 0, top: '50%', width: 1, height: 1 }}
    />
  );
}
