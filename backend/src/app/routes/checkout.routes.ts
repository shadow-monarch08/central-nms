import { Hono } from 'hono';
import { Bindings, Variables } from '../../config/env';
import { CheckoutController } from '../controllers/checkout.controller';

const checkoutRoutes = new Hono<{ Bindings: Bindings; Variables: Variables }>();

checkoutRoutes.get('/:orderId/session', CheckoutController.getSession);
checkoutRoutes.get('/:orderId/status', CheckoutController.getStatus);
checkoutRoutes.get('/:orderId', CheckoutController.renderCheckout);

export default checkoutRoutes;
