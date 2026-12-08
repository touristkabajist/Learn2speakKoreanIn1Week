// ABOUTME: 页面只通过本模块调用本 App 的同源 API，不直接接触 Host SDK。

import { pageConnection } from './connection';

export class ApiError extends Error {
  code: string;

  constructor(code: string, message: string) {
    super(message);
    this.name = 'ApiError';
    this.code = code;
  }
}

interface ErrorBody {
  error?: { code?: string; message?: string };
}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const page = await pageConnection;
  const response = await page.fetch(path, {
    ...init,
    headers: { 'content-type': 'application/json', ...(init?.headers ?? {}) },
  });
  const payload: unknown = await response.json().catch(() => null);
  if (!response.ok || (payload !== null && typeof payload === 'object' && 'error' in payload)) {
    const record = (payload as ErrorBody | null)?.error;
    throw new ApiError(record?.code ?? `HTTP_${response.status}`, record?.message ?? `Request failed: ${response.status}`);
  }
  return payload as T;
}

export const api = {
  get: <T>(path: string): Promise<T> => request<T>(path),
  post: <T>(path: string, body: unknown = {}): Promise<T> => request<T>(path, { method: 'POST', body: JSON.stringify(body) }),
  put: <T>(path: string, body: unknown): Promise<T> => request<T>(path, { method: 'PUT', body: JSON.stringify(body) }),
};
