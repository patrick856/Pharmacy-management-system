import type { ApiErrorDetail, ApiResponse } from '../types/api';

const apiBase = `${(import.meta.env.VITE_API_URL || '').replace(/\/+$/, '')}/api/v1`;

export class ApiClientError extends Error {
  status: number;
  code: string;
  fieldErrors?: Record<string, string>;

  constructor(status: number, detail: ApiErrorDetail) {
    super(detail.message);
    this.status = status;
    this.code = detail.code;
    this.fieldErrors = detail.fieldErrors;
  }
}

let cachedCsrfToken: string | null = null;

async function ensureCsrfToken(): Promise<string | null> {
  if (cachedCsrfToken) return cachedCsrfToken;
  try {
    const res = await fetch(`${apiBase}/auth/antiforgery`, { credentials: 'include' });
    if (res.ok) {
      const body = (await res.json()) as ApiResponse<{ token: string }>;
      cachedCsrfToken = body.data.token;
    }
  } catch {
    // Non-blocking fallback
  }
  return cachedCsrfToken;
}

export async function apiFetch<T>(
  path: string,
  options: RequestInit & { idempotencyKey?: string } = {}
): Promise<ApiResponse<T>> {
  const method = (options.method || 'GET').toUpperCase();
  const headers = new Headers(options.headers);
  if (options.body && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }
  if (options.idempotencyKey) {
    headers.set('Idempotency-Key', options.idempotencyKey);
  }
  if (method !== 'GET' && method !== 'HEAD') {
    const token = await ensureCsrfToken();
    if (token) headers.set('X-CSRF-TOKEN', token);
  }

  const res = await fetch(`${apiBase}${path}`, {
    ...options,
    method,
    headers,
    credentials: 'include',
  });

  if (res.ok && method === 'POST' && (path === '/auth/login' || path === '/auth/logout')) {
    cachedCsrfToken = null;
  }

  if (res.status === 204) {
    return { data: undefined as T };
  }

  const text = await res.text();
  const parsed = text ? JSON.parse(text) : null;

  if (!res.ok) {
    const errDetail: ApiErrorDetail = parsed?.error ?? {
      code: 'HTTP_ERROR',
      message: `Request failed with status ${res.status}.`,
      requestId: 'unknown',
    };
    throw new ApiClientError(res.status, errDetail);
  }

  return parsed as ApiResponse<T>;
}
