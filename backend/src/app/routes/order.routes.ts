import { Hono } from 'hono';
import { Bindings, Variables } from '../../config/env';
import { OrderController } from '../controllers/order.controller';
import { orderAuthMiddleware } from '../middlewares/auth.middleware';

const orderRoutes = new Hono<{ Bindings: Bindings; Variables: Variables }>();

orderRoutes.post('/', orderAuthMiddleware, OrderController.createOrder);
orderRoutes.get('/:orderId/sync', orderAuthMiddleware, OrderController.syncOrder);

export default orderRoutes;
