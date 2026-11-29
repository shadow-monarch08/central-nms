import { Hono } from 'hono';
import { Bindings, Variables } from '../../config/env';
import { AlertController } from '../controllers/alert.controller';
import { deviceAuthMiddleware } from '../middlewares/auth.middleware';

const alertRoutes = new Hono<{ Bindings: Bindings; Variables: Variables }>();

alertRoutes.post('/', deviceAuthMiddleware, AlertController.record);
alertRoutes.get('/active', AlertController.listActive);

export default alertRoutes;
