import { Hono } from 'hono';
import { Bindings, Variables } from '../config/env';
import { CheckoutController } from '../controllers/checkout.controller';

const checkoutRoutes = new Hono<{ Bindings: Bindings; Variables: Variables }>();

checkoutRoutes.get('/:orderId', CheckoutController.renderCheckout);

export default checkoutRoutes;
