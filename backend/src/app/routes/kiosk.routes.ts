import { Hono } from 'hono';
import { Bindings, Variables } from '../../config/env';
import { KioskController } from '../controllers/kiosk.controller';

const kioskRoutes = new Hono<{ Bindings: Bindings; Variables: Variables }>();

kioskRoutes.get('/', KioskController.list);
kioskRoutes.get('/:kioskId/status', KioskController.getStatus);
kioskRoutes.get('/:kioskId/pending', KioskController.getPending);
kioskRoutes.delete('/:kioskId/pending', KioskController.clearPending);

export default kioskRoutes;
