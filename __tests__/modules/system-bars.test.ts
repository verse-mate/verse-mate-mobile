import * as NavigationBar from 'expo-navigation-bar';
import { setNavigationBarButtonStyle } from '@/modules/system-bars';

const mockNativeSetStyle = jest.fn((_style: string) => Promise.resolve());

jest.mock('expo-modules-core', () => ({
  requireOptionalNativeModule: (name: string) =>
    name === 'SystemBars'
      ? { setNavigationBarButtonStyle: (style: string) => mockNativeSetStyle(style) }
      : null,
}));
jest.mock('expo-navigation-bar', () => ({
  NavigationBar: { setStyle: jest.fn() },
}));

describe('setNavigationBarButtonStyle', () => {
  beforeEach(() => jest.clearAllMocks());

  it.each(['light', 'dark'] as const)(
    'writes %s buttons through the platform appearance and expo-navigation-bar on every call, even when the style repeats',
    (style) => {
      setNavigationBarButtonStyle(style);
      setNavigationBarButtonStyle(style);

      expect(mockNativeSetStyle).toHaveBeenCalledTimes(2);
      expect(mockNativeSetStyle).toHaveBeenLastCalledWith(style);
      expect(NavigationBar.NavigationBar.setStyle).toHaveBeenLastCalledWith(style);
    }
  );
});
