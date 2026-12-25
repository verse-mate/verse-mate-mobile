import { DayScreen } from '../../../prototype/noticket-92-design/screens/day';
import { PersonSheet } from '../../../prototype/noticket-92-design/sheets';

export default function State() {
  return (
    <DayScreen>
      <PersonSheet personId="user-bruno" onCloseTo="day/five-finished" />
    </DayScreen>
  );
}
