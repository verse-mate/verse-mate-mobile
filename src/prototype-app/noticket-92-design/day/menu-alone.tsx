import { DayScreen } from '../../../prototype/noticket-92-design/screens/day';
import { PlanMenu } from '../../../prototype/noticket-92-design/screens/day-overlays';

export default function State() {
  return (
    <DayScreen menu="day/menu-alone">
      <PlanMenu closeTo="plans/starts-later" />
    </DayScreen>
  );
}
