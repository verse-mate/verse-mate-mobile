import { TalkScreen } from '../../../prototype/noticket-92-design/screens/talk';
import { ThanksSheet } from '../../../prototype/noticket-92-design/sheets';

export default function State() {
  return (
    <TalkScreen>
      <ThanksSheet
        personId="user-bruno"
        body="You no longer see this comment."
        onCloseTo="talk/comments"
      />
    </TalkScreen>
  );
}
