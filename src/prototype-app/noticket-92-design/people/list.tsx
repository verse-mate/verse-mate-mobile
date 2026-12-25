import { DayScreen } from '../../../prototype/noticket-92-design/screens/day';
import { PeopleSheet } from '../../../prototype/noticket-92-design/sheets';

export default function State() {
  return (
    <DayScreen>
      <PeopleSheet onCloseTo="day/five-finished" />
    </DayScreen>
  );
}
