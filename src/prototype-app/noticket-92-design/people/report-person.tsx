import { DayScreen } from '../../../prototype/noticket-92-design/screens/day';
import { ReportPersonSheet } from '../../../prototype/noticket-92-design/sheets';

export default function State() {
  return (
    <DayScreen>
      <ReportPersonSheet personId="user-bruno" reason="picture" />
    </DayScreen>
  );
}
