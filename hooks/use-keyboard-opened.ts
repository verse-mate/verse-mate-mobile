import { useEffect, useRef } from 'react';
import { Keyboard } from 'react-native';

export function useKeyboardOpened(onOpened: () => void) {
  const latest = useRef(onOpened);
  latest.current = onOpened;
  useEffect(() => {
    const opened = Keyboard.addListener('keyboardDidShow', () => latest.current());
    return () => opened.remove();
  }, []);
}
