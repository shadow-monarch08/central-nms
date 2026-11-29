import { Context } from 'hono';
import { Bindings } from '../../config/env';
import { DeviceService } from '../services/device.service';
import { DeviceRegistrationRequest } from '../types/device.types';

export class DeviceController {
  static async register(c: Context<{ Bindings: Bindings }>) {
    const body = await c.req.json<DeviceRegistrationRequest>().catch(() => ({} as DeviceRegistrationRequest));
    if (!body || !body.shopName) {
      return c.json({ success: false, message: 'shopName is required' }, 400);
    }
    if (!body.hardwareId && !body.macAddress) {
      return c.json({ success: false, message: 'hardwareId or macAddress is required' }, 400);
    }

    try {
      const result = await DeviceService.register(c.env.DB, body);
      const statusCode = result.isReRegistration ? 200 : 201;
      return c.json(result, statusCode);
    } catch (err: any) {
      if (err.statusCode === 409 || err.status === 409 || err.code === 'ALREADY_CLAIMED') {
        return c.json({ success: false, code: 'ALREADY_CLAIMED', message: err.message }, 409);
      }
      if (err.statusCode === 400 || err.status === 400) {
        return c.json({ success: false, message: err.message }, 400);
      }
      console.error('Device registration error:', err);
      return c.json({ success: false, message: 'Internal server error during registration' }, 500);
    }
  }

  static async allowReRegister(c: Context<{ Bindings: Bindings }>) {
    const id = c.req.param('id');
    if (!id) {
      return c.json({ success: false, message: 'id is required' }, 400);
    }
    try {
      const result = await DeviceService.toggleReRegistration(c.env.DB, id, true);
      return c.json(result, 200);
    } catch (err: any) {
      const status = err.statusCode || err.status || 500;
      return c.json({ success: false, message: err.message }, status);
    }
  }

  static async lockReRegister(c: Context<{ Bindings: Bindings }>) {
    const id = c.req.param('id');
    if (!id) {
      return c.json({ success: false, message: 'id is required' }, 400);
    }
    try {
      const result = await DeviceService.toggleReRegistration(c.env.DB, id, false);
      return c.json(result, 200);
    } catch (err: any) {
      const status = err.statusCode || err.status || 500;
      return c.json({ success: false, message: err.message }, status);
    }
  }

  static async list(c: Context<{ Bindings: Bindings }>) {
    const devices = await DeviceService.listAll(c.env.DB);
    return c.json({ success: true, count: devices.length, devices });
  }

  static async getById(c: Context<{ Bindings: Bindings }>) {
    const id = c.req.param('id');
    if (!id) {
      return c.json({ success: false, message: 'id is required' }, 400);
    }
    const device = await DeviceService.getById(c.env.DB, id);
    if (!device) {
      return c.json({ success: false, message: 'Device not found' }, 404);
    }
    return c.json({ success: true, device });
  }
}
