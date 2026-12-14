import { AsyncLocalStorage } from 'node:async_hooks';
import { randomBytes } from 'node:crypto';
import type { NextFunction, Request, Response } from 'express';

export interface RequestContext {
  traceId: string;
  uid?: string;
  groupId?: string;
  eventId?: string;
}

const storage = new AsyncLocalStorage<RequestContext>();

export const currentContext = (): RequestContext | undefined => storage.getStore();
export const currentTraceId = (): string | undefined => storage.getStore()?.traceId;

export function runWithContext<T>(ctx: RequestContext, fn: () => T): T {
  return storage.run(ctx, fn);
}

export function patchContext(patch: Partial<RequestContext>): void {
  const ctx = storage.getStore();
  if (ctx) Object.assign(ctx, patch);
}

export const newTraceId = () => randomBytes(16).toString('hex');

/** Lấy traceId từ `traceparent` (W3C) hoặc `X-Cloud-Trace-Context` (Google). */
export function traceIdFromHeaders(headers: Record<string, string | string[] | undefined>): string | undefined {
  const tp = headers['traceparent'];
  if (typeof tp === 'string') {
    const parts = tp.split('-');
    if (parts.length >= 3 && /^[0-9a-f]{32}$/.test(parts[1]!)) return parts[1];
  }
  const xc = headers['x-cloud-trace-context'];
  if (typeof xc === 'string') {
    const id = xc.split('/')[0];
    if (id && /^[0-9a-f]{32}$/i.test(id)) return id.toLowerCase();
  }
  return undefined;
}

/** `traceparent` để gắn vào sự kiện / request đi ra. */
export function outgoingTraceparent(): string | undefined {
  const traceId = currentTraceId();
  return traceId ? `00-${traceId}-${randomBytes(8).toString('hex')}-01` : undefined;
}

export function traceMiddleware() {
  return (req: Request, res: Response, next: NextFunction) => {
    const traceId = traceIdFromHeaders(req.headers) ?? newTraceId();
    res.setHeader('X-Trace-Id', traceId);
    runWithContext({ traceId }, next);
  };
}
