import { DayScreen } from '../../../prototype/noticket-92-design/screens/day';
import { ThanksSheet } from '../../../prototype/noticket-92-design/sheets';

export default function State() {
  return (
    <DayScreen>
      <ThanksSheet
        personId="user-bruno"
        body="Nothing changes on your screen until they decide."
        onCloseTo="day/five-finished"
      />
    </DayScreen>
  );
}
