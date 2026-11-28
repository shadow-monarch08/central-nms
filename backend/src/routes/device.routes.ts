import { Hono } from 'hono';
import { Bindings, Variables } from '../config/env';
import { DeviceController } from '../controllers/device.controller';
import { fleetAuthMiddleware } from '../middlewares/fleetAuth.middleware';

const deviceRoutes = new Hono<{ Bindings: Bindings; Variables: Variables }>();

deviceRoutes.post('/register', fleetAuthMiddleware, DeviceController.register);
deviceRoutes.get('/', DeviceController.list);
deviceRoutes.get('/:id', DeviceController.getById);

// Admin Claim & Re-Registration Controls
deviceRoutes.post('/:id/allow-re-enroll', DeviceController.allowReRegister);
deviceRoutes.post('/:id/lock-re-enroll', DeviceController.lockReRegister);

export default deviceRoutes;
