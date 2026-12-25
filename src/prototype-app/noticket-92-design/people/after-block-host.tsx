import { AfterBlockDialog } from '../../../prototype/noticket-92-design/dialogs';
import { TalkScreen } from '../../../prototype/noticket-92-design/screens/talk';

export default function State() {
  return (
    <TalkScreen>
      <AfterBlockDialog host personId="user-bruno" />
    </TalkScreen>
  );
}
