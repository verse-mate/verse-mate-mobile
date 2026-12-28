import DayScreen from '@/app/plans/run/[subscriptionId]';
import { appScreen } from '../../../prototype/noticket-100-design/state';

export default appScreen(DayScreen, { subscriptionId: 'run-gospels-in-30-days' });
