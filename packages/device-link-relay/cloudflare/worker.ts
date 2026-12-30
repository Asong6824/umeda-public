import umedaEndpoints from '../../../config/endpoint.global.json';
import { createUmedaWorker } from './createWorker';
import { personalWorkerExtensions } from './personalExtensions';

export { UmedaRelay, UmedaWork } from './createWorker';

/** One named object owns the private relay: all devices reach the same coordinator. */
export default createUmedaWorker({
  endpoints: umedaEndpoints,
  extensions: personalWorkerExtensions,
});
