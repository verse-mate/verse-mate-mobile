import { requireOptionalNativeModule } from 'expo-modules-core';
import * as NavigationBar from 'expo-navigation-bar';

export type NavigationBarButtonStyle = 'light' | 'dark';

type SystemBarsModule = {
  setNavigationBarButtonStyle(style: NavigationBarButtonStyle): Promise<void>;
};

const native = requireOptionalNativeModule<SystemBarsModule>('SystemBars');

export function setNavigationBarButtonStyle(style: NavigationBarButtonStyle): void {
  NavigationBar.NavigationBar.setStyle(style);
  void native?.setNavigationBarButtonStyle(style);
}
