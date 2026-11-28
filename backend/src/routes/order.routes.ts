import { Hono } from 'hono';
import { Bindings, Variables } from '../config/env';
import { OrderController } from '../controllers/order.controller';

const orderRoutes = new Hono<{ Bindings: Bindings; Variables: Variables }>();

orderRoutes.post('/', OrderController.createOrder);

export default orderRoutes;
