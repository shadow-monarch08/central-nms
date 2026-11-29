export interface ErrorMapping {
  title: string;
  defaultMessage: string;
}

export const NMS_ERROR_MAP: Record<string, ErrorMapping> = {
  NETWORK_ERROR: {
    title: 'Control Plane Unreachable',
    defaultMessage: 'Unable to communicate with Central NMS Edge API.',
  },
  UNAUTHORIZED: {
    title: 'Admin Authorization Failed',
    defaultMessage: 'Missing or invalid x-admin-key credential.',
  },
  FORBIDDEN: {
    title: 'Action Forbidden',
    defaultMessage: 'Current credential does not permit this operation.',
  },
  VALIDATION_ERROR: {
    title: 'Validation Error',
    defaultMessage: 'Verify all required fields and formatting.',
  },
  NOT_FOUND: {
    title: 'Resource Not Found',
    defaultMessage: 'The requested node, alert, or merchant record does not exist.',
  },
  CONFLICT: {
    title: 'State Conflict',
    defaultMessage: 'Resource already exists or cannot transition in its current state.',
  },
  GATEWAY_ERROR: {
    title: 'Payment Gateway Error',
    defaultMessage: 'Upstream Cashfree / Easy Split gateway rejected the request.',
  },
  INTERNAL_SERVER_ERROR: {
    title: 'NMS System Error',
    defaultMessage: 'An unexpected error occurred on the Central NMS server.',
  },
};

export function mapApiError(payload: unknown): { title: string; description: string; code: string } {
  const record = (payload && typeof payload === 'object' ? payload : {}) as Record<string, any>;

  const code: string =
    (typeof record.code === 'string' && record.code) ||
    (typeof record.error?.code === 'string' && record.error.code) ||
    'INTERNAL_SERVER_ERROR';

  const serverMessage: string | undefined =
    (typeof record.message === 'string' && record.message) ||
    (typeof record.error?.message === 'string' && record.error.message) ||
    (typeof record.error === 'string' && record.error) ||
    undefined;

  const mapping = NMS_ERROR_MAP[code];
  if (mapping) {
    return {
      code,
      title: mapping.title,
      description: serverMessage || mapping.defaultMessage,
    };
  }

  return {
    code,
    title: 'Request Error',
    description: serverMessage || 'Failed to complete Central NMS API request.',
  };
}
