import {endpoint} from '../lib/story-store.mjs';
import {submit} from '../lib/moderate.mjs';
export default endpoint(submit);
export const config={rateLimit:{action:'rate_limit',aggregateBy:['ip','domain'],windowSize:60,windowLimit:4}};
