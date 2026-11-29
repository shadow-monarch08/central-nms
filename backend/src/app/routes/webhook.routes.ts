import { Hono } from 'hono';
import { Bindings, Variables } from '../../config/env';
import { WebhookController } from '../controllers/webhook.controller';

const webhookRoutes = new Hono<{ Bindings: Bindings; Variables: Variables }>();

webhookRoutes.post('/', WebhookController.handleWebhook);

export default webhookRoutes;
