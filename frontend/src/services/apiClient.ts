import { ENV } from '../config/env';
import { mapApiError } from './errorMapper';

export interface ApiRequestOptions {
  headers?: Record<string, string>;
  skipGlobalError?: boolean;
}

export class ApiError extends Error {
  readonly status: number;
  readonly code: string;
  readonly details?: unknown;

  constructor(message: string, status: number, code = 'INTERNAL_SERVER_ERROR', details?: unknown) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

let isNetworkErrorActive = false;

function dispatchGlobalError(payload: unknown, status: number): void {
  const { code, title, description } = mapApiError(payload);

  if (code === 'NETWORK_ERROR') {
    if (isNetworkErrorActive) return;
    isNetworkErrorActive = true;
  }

  window.dispatchEvent(
    new CustomEvent('global_api_error', {
      detail: { title, description, status, code },
    })
  );
}

async function parseBodySafe(response: Response): Promise<unknown> {
  const contentType = response.headers.get('content-type') || '';
  if (contentType.includes('application/json')) {
    try {
      return await response.json();
    } catch {
      return null;
    }
  }
  try {
    const text = await response.text();
    return text || null;
  } catch {
    return null;
  }
}

async function executeFetch(
  endpoint: string,
  init: RequestInit,
  options?: ApiRequestOptions
): Promise<Response> {
  const url = `${ENV.NMS_API_URL}${endpoint.startsWith('/') ? endpoint : `/${endpoint}`}`;
  try {
    const response = await fetch(url, init);
    isNetworkErrorActive = false;
    return response;
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Network connection failed';
    if (!options?.skipGlobalError) {
      dispatchGlobalError({ code: 'NETWORK_ERROR', message }, 0);
    }
    throw new ApiError(message, 0, 'NETWORK_ERROR');
  }
}

async function parseOrThrow<T>(response: Response, options?: ApiRequestOptions): Promise<T> {
  const body = await parseBodySafe(response);

  if (!response.ok) {
    const mapped = mapApiError(body);
    const details = body && typeof body === 'object' ? (body as Record<string, unknown>).details : undefined;
    if (!options?.skipGlobalError) {
      dispatchGlobalError(body, response.status);
    }
    throw new ApiError(mapped.description || `HTTP ${response.status}`, response.status, mapped.code, details);
  }

  return body as T;
}

export const apiClient = {
  async get<T>(endpoint: string, options?: ApiRequestOptions): Promise<T> {
    const response = await executeFetch(
      endpoint,
      {
        method: 'GET',
        headers: options?.headers,
      },
      options
    );
    return parseOrThrow<T>(response, options);
  },

  async getRaw(endpoint: string, options?: ApiRequestOptions): Promise<Response> {
    return executeFetch(
      endpoint,
      {
        method: 'GET',
        headers: options?.headers,
      },
      options
    );
  },

  async post<T>(endpoint: string, body?: unknown, options?: ApiRequestOptions): Promise<T> {
    const response = await executeFetch(
      endpoint,
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(options?.headers || {}),
        },
        body: body !== undefined ? JSON.stringify(body) : undefined,
      },
      options
    );
    return parseOrThrow<T>(response, options);
  },

  async put<T>(endpoint: string, body?: unknown, options?: ApiRequestOptions): Promise<T> {
    const response = await executeFetch(
      endpoint,
      {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          ...(options?.headers || {}),
        },
        body: body !== undefined ? JSON.stringify(body) : undefined,
      },
      options
    );
    return parseOrThrow<T>(response, options);
  },

  async delete<T>(endpoint: string, options?: ApiRequestOptions): Promise<T> {
    const response = await executeFetch(
      endpoint,
      {
        method: 'DELETE',
        headers: options?.headers,
      },
      options
    );
    return parseOrThrow<T>(response, options);
  },
};
