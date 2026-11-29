import { Hono } from 'hono';
import { Bindings, Variables } from '../../config/env';
import { VendorController } from '../controllers/vendor.controller';
import { adminAuthMiddleware } from '../middlewares/auth.middleware';

const vendorRoutes = new Hono<{ Bindings: Bindings; Variables: Variables }>();

vendorRoutes.use('*', adminAuthMiddleware);
vendorRoutes.post('/', VendorController.createVendor);
vendorRoutes.get('/', VendorController.listVendors);
vendorRoutes.get('/:vendorId/sync', VendorController.syncVendor);

export default vendorRoutes;
