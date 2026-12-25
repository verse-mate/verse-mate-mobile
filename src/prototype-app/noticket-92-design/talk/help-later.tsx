import { PlansScreen } from '../../../prototype/noticket-92-design/screens/plans';
import { HelpSheet } from '../../../prototype/noticket-92-design/sheets';

export default function State() {
  return (
    <PlansScreen>
      <HelpSheet country="us" onCloseTo="plans/starts-later" />
    </PlansScreen>
  );
}
