import {
  createParamDecorator,
  Inject,
  Injectable,
  type CanActivate,
  type ExecutionContext,
} from '@nestjs/common';
import type { Request } from 'express';
import { OAuth2Client } from 'google-auth-library';
import type { ServiceConfig } from './config.js';
import { patchContext } from './context.js';
import { AppError } from './errors.js';
import { firebaseAuth } from './firebase.js';
import { SERVICE_CONFIG } from './tokens.js';

export interface AuthUser {
  uid: string;
  email: string | null;
  name: string | null;
}

type AuthedRequest = Request & { user?: AuthUser };

function bearer(value: string | undefined): string | undefined {
  if (!value) return undefined;
  const m = /^Bearer\s+(.+)$/i.exec(value);
  return m?.[1];
}

/**
 * Xác thực Firebase ID token (ADR-02, ADR-07 — defense-in-depth sau Gateway).
 * Cloud API Gateway thay header Authorization bằng OIDC token của nó và chuyển token gốc
 * sang `X-Forwarded-Authorization`, nên ưu tiên đọc header đó.
 */
@Injectable()
export class FirebaseAuthGuard implements CanActivate {
  async canActivate(ctx: ExecutionContext): Promise<boolean> {
    const req = ctx.switchToHttp().getRequest<AuthedRequest>();
    const token = bearer(req.header('x-forwarded-authorization')) ?? bearer(req.header('authorization'));
    if (!token) throw new AppError('UNAUTHENTICATED', 'Thiếu Firebase ID token');
    try {
      const decoded = await firebaseAuth().verifyIdToken(token);
      req.user = {
        uid: decoded.uid,
        email: decoded.email ?? null,
        name: (decoded.name as string | undefined) ?? null,
      };
      patchContext({ uid: decoded.uid });
      return true;
    } catch {
      throw new AppError('UNAUTHENTICATED', 'ID token không hợp lệ hoặc đã hết hạn');
    }
  }
}

/** Người dùng đã xác thực — dùng sau FirebaseAuthGuard. */
export const CurrentUser = createParamDecorator((_: unknown, ctx: ExecutionContext): AuthUser => {
  const user = ctx.switchToHttp().getRequest<AuthedRequest>().user;
  if (!user) throw new AppError('UNAUTHENTICATED');
  return user;
});

/**
 * Bảo vệ /internal/*: chỉ nhận OIDC token do Google ký cho service account được phép
 * (Pub/Sub push, Cloud Scheduler). Ở local có thể tắt bằng INTERNAL_AUTH_DISABLED=true.
 */
@Injectable()
export class InternalAuthGuard implements CanActivate {
  private readonly client = new OAuth2Client();

  constructor(@Inject(SERVICE_CONFIG) private readonly config: ServiceConfig) {}

  async canActivate(ctx: ExecutionContext): Promise<boolean> {
    if (this.config.internalAuth.disabled) return true;
    const req = ctx.switchToHttp().getRequest<Request>();
    const token = bearer(req.header('authorization'));
    if (!token) throw new AppError('UNAUTHENTICATED', 'Thiếu OIDC token');
    try {
      const ticket = await this.client.verifyIdToken({
        idToken: token,
        ...(this.config.internalAuth.audience ? { audience: this.config.internalAuth.audience } : {}),
      });
      const payload = ticket.getPayload();
      const allowed = this.config.internalAuth.allowedInvokers;
      if (!payload?.email || !payload.email_verified || (allowed.length > 0 && !allowed.includes(payload.email))) {
        throw new Error('invoker not allowed');
      }
      return true;
    } catch {
      throw new AppError('UNAUTHENTICATED', 'OIDC token không hợp lệ');
    }
  }
}
