import { vi } from 'vitest';

export interface Call { method: string; path: string; body: unknown }

export type Handler = (call: Call) => { status?: number; body: unknown } | undefined;

export function fakeNet(handler: Handler): { calls: Call[] } {
  const calls: Call[] = [];
  vi.stubGlobal('fetch', vi.fn(async (url: string, init?: RequestInit) => {
    const call: Call = {
      method: init?.method ?? 'GET',
      path: url.replace(/^\/api/, ''),
      body: typeof init?.body === 'string' ? JSON.parse(init.body) : undefined,
    };
    calls.push(call);
    const found = handler(call) ?? { status: 200, body: [] };
    const status = found.status ?? 200;
    return { ok: status < 400, status, json: async () => found.body } as Response;
  }));
  return { calls };
}
