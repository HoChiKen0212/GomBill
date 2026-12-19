import createClient from 'openapi-fetch';
import { auth } from './firebase';
import { endSession, sessionToken } from './session';
import type { paths } from './schema';
import { env } from '@/shared/config/env';
import { toApiError } from '@/shared/lib/errors';

/**
 * Client REST duy nhất của app — mọi lệnh ghi đi qua đây (Cloud API Gateway).
 * - Gắn `Authorization: Bearer <Firebase ID token>`.
 * - Gặp 401 → `getIdToken(true)` rồi thử lại đúng một lần (FE-01 mục 3.3).
 * - Type của path/body/response sinh từ openapi.yaml (`pnpm gen:api`) — không viết tay.
 */
function withAuth(request: Request, token: string): Request {
  const headers = new Headers(request.headers);
  headers.set('Authorization', `Bearer ${token}`);
  return new Request(request, { headers });
}

async function authedFetch(input: Request): Promise<Response> {
  const user = auth.currentUser;
  const token = user && (await sessionToken(user, false));
  if (!user || !token) return new Response(JSON.stringify({ code: 'UNAUTHENTICATED' }), {
    status: 401, headers: { 'Content-Type': 'application/problem+json' },
  });
  const retryCopy = input.clone();
  const response = await fetch(withAuth(input, token));
  if (response.status !== 401 || auth.currentUser !== user) return response;
  const fresh = await sessionToken(user, true);
  if (!fresh) return response;
  const retry = await fetch(withAuth(retryCopy, fresh));
  if (retry.status === 401) await endSession(user);
  return retry;
}

export const api = createClient<paths>({ baseUrl: env.apiBaseUrl, fetch: authedFetch });

/**
 * Bóc kết quả openapi-fetch: trả `data` khi thành công, ném `ApiError` khi lỗi.
 * Dùng trong mutationFn/queryFn của TanStack Query.
 *
 *   const group = await unwrap(api.POST('/v1/groups', { body: { name } }));
 */
export async function unwrap<T>(
  call: Promise<{ data?: T; error?: unknown; response: Response }>,
): Promise<T> {
  let result: { data?: T; error?: unknown; response: Response };
  try {
    result = await call;
  } catch {
    throw await toApiError(undefined);
  }
  if (!result.response.ok) throw await toApiError(result.response, result.error);
  return result.data as T;
}

/** If-Match theo docs/03: version đặt trong ngoặc kép, vd "3" */
export const ifMatch = (version: number) => `"${version}"`;
