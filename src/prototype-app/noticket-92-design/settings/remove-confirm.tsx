import { RemoveDialog } from '../../../prototype/noticket-92-design/dialogs';
import { SettingsScreen } from '../../../prototype/noticket-92-design/screens/settings';

export default function State() {
  return (
    <SettingsScreen>
      <RemoveDialog personId="user-clara" />
    </SettingsScreen>
  );
}
