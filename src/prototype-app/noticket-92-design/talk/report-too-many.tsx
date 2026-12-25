import { drafts } from '../../../prototype/noticket-92-design/drafts';
import { TalkScreen } from '../../../prototype/noticket-92-design/screens/talk';
import { ReportCommentSheet } from '../../../prototype/noticket-92-design/sheets';

export default function State() {
  return (
    <TalkScreen>
      <ReportCommentSheet tooMany reason="insult" note={drafts.note} />
    </TalkScreen>
  );
}
