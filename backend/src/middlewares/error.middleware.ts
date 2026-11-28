import { Context } from 'hono';

export function errorHandler(err: any, c: Context) {
  const status = typeof err.status === 'number' ? err.status : typeof err.statusCode === 'number' ? err.statusCode : 500;
  console.error('[Central NMS Error]', err);
  return c.json({
    success: false,
    error: err.message || 'Internal Server Error',
    message: err.message || 'Internal Server Error',
    details: err.details,
  }, status as any);
}
