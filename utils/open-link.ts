import { Linking } from 'react-native';

/** Opens a page, an email or a call. Answers false when this device cannot do it */
export async function openLink(url: string): Promise<boolean> {
  try {
    await Linking.openURL(url);
    return true;
  } catch {
    return false;
  }
}
