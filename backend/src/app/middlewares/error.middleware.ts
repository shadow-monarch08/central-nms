import { Context } from 'hono';
import { AppError, GatewayError } from '../utils/errors';

export function errorHandler(err: any, c: Context) {
  let status = 500;
  let code = 'INTERNAL_SERVER_ERROR';
  let message = 'Internal Server Error';
  let details: any;
  let gatewayStatus: number | undefined;

  if (err instanceof AppError) {
    status = err.statusCode;
    code = err.code;
    message = err.message;
    details = err.details;
    if (err instanceof GatewayError) {
      gatewayStatus = err.gatewayStatus;
    }
  } else if (err && typeof err === 'object') {
    status = typeof err.statusCode === 'number' ? err.statusCode : typeof err.status === 'number' ? err.status : 500;
    code = typeof err.code === 'string' ? err.code : 'INTERNAL_SERVER_ERROR';
    message = err.message || 'Internal Server Error';
    details = err.details;
    gatewayStatus = err.gatewayStatus;
  }

  console.error(`[Central NMS Error] [${code}] (${status}):`, err);

  return c.json(
    {
      success: false,
      code,
      error: message,
      message,
      ...(gatewayStatus !== undefined ? { statusCode: gatewayStatus } : {}),
      ...(details !== undefined ? { details } : {}),
    },
    status as any
  );
}
