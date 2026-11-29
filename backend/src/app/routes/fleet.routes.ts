import { Hono } from 'hono';
import { Bindings, Variables } from '../../config/env';
import { FleetController } from '../controllers/fleet.controller';

const fleetRoutes = new Hono<{ Bindings: Bindings; Variables: Variables }>();

fleetRoutes.get('/kpis', FleetController.getKPIs);

export default fleetRoutes;
