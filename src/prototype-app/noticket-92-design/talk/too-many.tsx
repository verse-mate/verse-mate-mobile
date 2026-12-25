import { drafts } from '../../../prototype/noticket-92-design/drafts';
import { TalkScreen } from '../../../prototype/noticket-92-design/screens/talk';

export default function State() {
  return <TalkScreen draft={drafts.ordinary} answer="too-many" />;
}
