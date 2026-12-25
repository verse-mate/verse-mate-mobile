import { DayScreen } from '../../../prototype/noticket-92-design/screens/day';
import { PlanMenu } from '../../../prototype/noticket-92-design/screens/day-overlays';

export default function State() {
  return (
    <DayScreen>
      <PlanMenu shared closeTo="day/five-finished" />
    </DayScreen>
  );
}
