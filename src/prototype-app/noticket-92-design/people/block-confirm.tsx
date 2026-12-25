import { BlockDialog } from '../../../prototype/noticket-92-design/dialogs';
import { TalkScreen } from '../../../prototype/noticket-92-design/screens/talk';

export default function State() {
  return (
    <TalkScreen>
      <BlockDialog personId="user-bruno" backTo="talk/comments" />
    </TalkScreen>
  );
}
