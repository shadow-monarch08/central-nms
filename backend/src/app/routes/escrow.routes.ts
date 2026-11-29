import { Hono } from 'hono';
import { Bindings, Variables } from '../../config/env';
import { EscrowController } from '../controllers/escrow.controller';

const escrowRoutes = new Hono<{ Bindings: Bindings; Variables: Variables }>();

escrowRoutes.post('/schedule', EscrowController.schedule);
escrowRoutes.post('/cancel', EscrowController.cancel);
escrowRoutes.post('/refund-now', EscrowController.refundNow);
escrowRoutes.get('/status/:orderId', EscrowController.getStatus);
escrowRoutes.get('/pending', EscrowController.listPending);

export default escrowRoutes;
