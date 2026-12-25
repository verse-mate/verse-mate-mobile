import { TalkScreen } from '../../../prototype/noticket-92-design/screens/talk';
import { HelpSheet } from '../../../prototype/noticket-92-design/sheets';

export default function State() {
  return (
    <TalkScreen language="de">
      <HelpSheet country="de" onCloseTo="talk/comments" />
    </TalkScreen>
  );
}
