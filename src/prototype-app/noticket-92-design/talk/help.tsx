import { TalkScreen } from '../../../prototype/noticket-92-design/screens/talk';
import { HelpSheet } from '../../../prototype/noticket-92-design/sheets';

export default function State() {
  return (
    <TalkScreen>
      <HelpSheet country="us" onCloseTo="talk/help-closed" />
    </TalkScreen>
  );
}
