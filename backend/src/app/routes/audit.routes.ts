import { Hono } from 'hono';
import { Bindings, Variables } from '../../config/env';
import { AuditController } from '../controllers/audit.controller';
import { deviceAuthMiddleware } from '../middlewares/auth.middleware';

const auditRoutes = new Hono<{ Bindings: Bindings; Variables: Variables }>();

auditRoutes.post('/reconcile', deviceAuthMiddleware, AuditController.reconcile);

export default auditRoutes;
