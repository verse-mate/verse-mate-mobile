import SettingsPage from '@/app/settings';
import { opens } from '../../../prototype/noticket-92-design/api';

export default function State() {
  return <SettingsPage blockedPeople={2} onOpenBlocked={opens('account/blocked-list')} />;
}
