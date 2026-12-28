export const LAUNCH_ANIMATION_SEEN_KEY = 'versemate:launch-animation-seen';

type Storage = {
  getItem(key: string): Promise<string | null>;
  setItem(key: string, value: string): Promise<void>;
};

export async function claimLaunchAnimation(storage: Storage): Promise<boolean> {
  try {
    if ((await storage.getItem(LAUNCH_ANIMATION_SEEN_KEY)) !== null) return false;
    await storage.setItem(LAUNCH_ANIMATION_SEEN_KEY, new Date().toISOString());
    return true;
  } catch {
    return false;
  }
}
