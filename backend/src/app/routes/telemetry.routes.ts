import { Hono } from 'hono';
import { Bindings, Variables } from '../../config/env';
import { TelemetryController } from '../controllers/telemetry.controller';
import { deviceAuthMiddleware } from '../middlewares/auth.middleware';

const telemetryRoutes = new Hono<{ Bindings: Bindings; Variables: Variables }>();

telemetryRoutes.post('/', deviceAuthMiddleware, TelemetryController.record);
telemetryRoutes.get('/latest/:deviceId', TelemetryController.getLatest);

export default telemetryRoutes;
