import { router } from 'expo-router';
import { HamburgerMenu } from '@/components/bible/HamburgerMenu';
import { Reader } from '../../../prototype/noticket-54/screens/reader';

export default function State() {
  return (
    <Reader view="bible">
      <HamburgerMenu visible onClose={() => router.back()} />
    </Reader>
  );
}
