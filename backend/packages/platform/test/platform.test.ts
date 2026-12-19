import { afterEach, describe, expect, it } from 'vitest';
import { ZodError, z } from 'zod';
import {
  AppError,
  decodePushBody,
  memberIdOfUser,
  memberOrder,
  parseIfMatch,
  signCompact,
  StorageService,
  toAppError,
  traceIdFromHeaders,
  ulid,
  verifyCompact,
} from '../src/index.js';
import { DomainRuleError } from '@gombill/domain-core';

describe('ids', () => {
  it('ulid dài 26 ký tự, tăng theo thời gian', () => {
    const a = ulid(1_000);
    const b = ulid(2_000);
    expect(a).toHaveLength(26);
    expect(a.slice(0, 10) < b.slice(0, 10)).toBe(true);
  });

  it('signCompact / verifyCompact', () => {
    const t = signCompact({ a: 1 }, 'secret');
    expect(verifyCompact<{ a: number }>(t, 'secret')).toEqual({ a: 1 });
    expect(verifyCompact(t, 'other')).toBeNull();
    expect(verifyCompact(t.replace(/.$/, 'x'), 'secret')).toBeNull();
  });
});

describe('http', () => {
  it('parseIfMatch', () => {
    expect(parseIfMatch('"3"')).toBe(3);
    expect(parseIfMatch('W/"12"')).toBe(12);
    expect(parseIfMatch('7')).toBe(7);
    expect(() => parseIfMatch(undefined)).toThrow(AppError);
    expect(() => parseIfMatch('abc')).toThrow(AppError);
  });
});

describe('errors', () => {
  it('đổi lỗi domain sang mã API', () => {
    expect(toAppError(new DomainRuleError('SPLIT_SUM_MISMATCH', 10_000)).code).toBe('SPLIT_SUM_MISMATCH');
    expect(toAppError(new DomainRuleError('PERCENT_SUM_MISMATCH', 1)).code).toBe('SPLIT_SUM_MISMATCH');
    expect(toAppError(new DomainRuleError('EMPTY_SPLIT')).code).toBe('VALIDATION_FAILED');
    expect(toAppError(new DomainRuleError('LEDGER_INVARIANT_BROKEN', 1)).status).toBe(500);
  });

  it('ZodError → VALIDATION_FAILED kèm field', () => {
    const r = z.object({ name: z.string() }).safeParse({});
    const e = toAppError(r.error as ZodError);
    expect(e.code).toBe('VALIDATION_FAILED');
    expect(e.options.errors?.[0]?.field).toBe('name');
  });
});

describe('context', () => {
  it('đọc traceId từ traceparent và X-Cloud-Trace-Context', () => {
    expect(traceIdFromHeaders({ traceparent: '00-4bf92f3577b34da6a3ce929d0e0e4736-00f067aa0ba902b7-01' })).toBe(
      '4bf92f3577b34da6a3ce929d0e0e4736',
    );
    expect(traceIdFromHeaders({ 'x-cloud-trace-context': '4BF92F3577B34DA6A3CE929D0E0E4736/1;o=1' })).toBe(
      '4bf92f3577b34da6a3ce929d0e0e4736',
    );
  });
});

describe('events', () => {
  const event = {
    specversion: '1.0',
    id: '01JF4B9X2K',
    type: 'gombill.user.deleted.v1',
    source: '/services/identity',
    time: '2026-12-13T12:35:00Z',
    datacontenttype: 'application/json',
    data: { uid: 'u1' },
  };

  it('giải mã Pub/Sub push', () => {
    const body = { message: { data: Buffer.from(JSON.stringify(event)).toString('base64'), messageId: '1' } };
    expect(decodePushBody(body)?.id).toBe('01JF4B9X2K');
  });

  it('nhận CloudEvent trực tiếp (local)', () => {
    expect(decodePushBody(event)?.type).toBe('gombill.user.deleted.v1');
  });
});

describe('group replica helpers', () => {
  const directory = {
    members: {
      mem_b: { userId: 'u2', displayName: 'B', role: 'MEMBER' as const, status: 'ACTIVE' as const, order: 1 },
      mem_a: { userId: 'u1', displayName: 'A', role: 'ADMIN' as const, status: 'ACTIVE' as const, order: 0 },
      mem_c: { userId: 'u3', displayName: 'C', role: 'MEMBER' as const, status: 'REMOVED' as const, order: 2 },
    },
  };
  it('memberOrder theo trường order', () => {
    expect(memberOrder(directory)).toEqual(['mem_a', 'mem_b', 'mem_c']);
  });
  it('memberIdOfUser chỉ tính thành viên ACTIVE', () => {
    expect(memberIdOfUser(directory, 'u2')).toBe('mem_b');
    expect(memberIdOfUser(directory, 'u3')).toBeUndefined();
  });
});

describe('StorageService với emulator', () => {
  const saved = { ...process.env };
  afterEach(() => {
    process.env = { ...saved };
  });

  it('trả URL qua dev-gateway (điện thoại không tới được emulator 127.0.0.1)', async () => {
    process.env.FIREBASE_STORAGE_EMULATOR_HOST = '127.0.0.1:9199';
    delete process.env.STORAGE_EMULATOR_PUBLIC_URL;
    const s = new StorageService();
    const up = await s.uploadUrl('proofs/g1/01ARZ3NDEKTSV4RRFFQ69G5FAV.png', 'image/png');
    expect(up.url).toBe('http://localhost:3000/__storage/o/proofs%2Fg1%2F01ARZ3NDEKTSV4RRFFQ69G5FAV.png');
    process.env.STORAGE_EMULATOR_PUBLIC_URL = 'http://192.168.1.20:3000/';
    const down = await s.downloadUrl('receipts/g1/a.jpg');
    expect(down.url).toBe('http://192.168.1.20:3000/__storage/o/receipts%2Fg1%2Fa.jpg');
  });
});
