import { Hono } from 'hono';
import { Bindings, Variables } from '../../config/env';
import { DeviceController } from '../controllers/device.controller';
import { VendorController } from '../controllers/vendor.controller';
import { fleetAuthMiddleware } from '../middlewares/fleetAuth.middleware';
import { adminAuthMiddleware } from '../middlewares/auth.middleware';

const deviceRoutes = new Hono<{ Bindings: Bindings; Variables: Variables }>();

deviceRoutes.post('/register', fleetAuthMiddleware, DeviceController.register);
deviceRoutes.get('/', DeviceController.list);
deviceRoutes.get('/:id', DeviceController.getById);

// Admin Claim, Re-Registration & Merchant Vendor Binding Controls
deviceRoutes.post('/:id/allow-re-enroll', DeviceController.allowReRegister);
deviceRoutes.post('/:id/lock-re-enroll', DeviceController.lockReRegister);
deviceRoutes.post('/:id/bind-vendor', adminAuthMiddleware, VendorController.bindDeviceVendor);

export default deviceRoutes;
