import { PlansOf } from '../../../prototype/noticket-100-design/find';
import topics from '../../../prototype/noticket-100-design/topics-needing-the-server.json';

const lifeOfJesus = topics.filter(({ slug }) => slug === 'life-of-jesus')[0];

const State = () => <PlansOf topic={lifeOfJesus} />;

export default State;
