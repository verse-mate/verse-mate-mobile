import { useEffect } from 'react';
import { coachPortal } from '@/lib/coach/portal';

export default function CoachScreen() {
  useEffect(() => {
    const portal = coachPortal(process.env.EXPO_PUBLIC_WEB_URL);
    if (portal) window.location.replace(portal.url.replace(/\?.*$/, ''));
  }, []);
  return null;
}
