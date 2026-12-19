import { describe, expect, it } from 'vitest';
import {
  CreateExpenseRequest,
  EVENT_TYPES,
  JoinGroupRequest,
  matchRoute,
  parseCloudEvent,
  ROUTES,
  topicForEventType,
} from '../src/index.js';

describe('REST schema', () => {
  it('chấp nhận ví dụ tạo khoản chi trong docs/03', () => {
    const body = {
      title: 'Ăn lẩu gà lá é',
      totalAmount: 600000,
      paidBy: 'mem_01',
      expenseDate: '2026-12-13T12:30:00Z',
      receiptPath: 'receipts/01JF3Q/01JF4A.jpg',
      split: { type: 'EQUAL', memberIds: ['mem_01', 'mem_02', 'mem_03'] },
    };
    expect(CreateExpenseRequest.parse(body).split.type).toBe('EQUAL');
  });

  it('từ chối tiền lẻ / âm', () => {
    expect(CreateExpenseRequest.safeParse({ title: 'x', totalAmount: 10.5, paidBy: 'm', expenseDate: '2026-12-13T12:30:00Z', split: { type: 'EQUAL', memberIds: ['m'] } }).success).toBe(false);
  });

  it('mã mời được viết hoa', () => {
    expect(JoinGroupRequest.parse({ inviteCode: 'dl7k2q' }).inviteCode).toBe('DL7K2Q');
  });
});

describe('Sự kiện', () => {
  it('mọi loại sự kiện đều có topic', () => {
    for (const t of EVENT_TYPES) expect(topicForEventType(t)).toMatch(/\.events$/);
  });

  it('parse envelope + payload, bỏ qua loại lạ', () => {
    const base = { specversion: '1.0', id: '01J', source: '/services/identity', time: '2026-12-13T12:35:00Z', datacontenttype: 'application/json' };
    expect(parseCloudEvent({ ...base, type: 'gombill.user.deleted.v1', data: { uid: 'u1' } })?.data).toEqual({ uid: 'u1' });
    expect(parseCloudEvent({ ...base, type: 'gombill.unknown.v1', data: {} })).toBeNull();
    expect(() => parseCloudEvent({ ...base, type: 'gombill.user.deleted.v1', data: {} })).toThrow();
  });
});

describe('Danh mục route', () => {
  it('operationId và (method, path) là duy nhất', () => {
    expect(new Set(ROUTES.map((r) => r.operationId)).size).toBe(ROUTES.length);
    expect(new Set(ROUTES.map((r) => `${r.method} ${r.path}`)).size).toBe(ROUTES.length);
  });

  it('định tuyến custom method không nhầm với path param', () => {
    expect(matchRoute('POST', '/v1/groups:join')?.operationId).toBe('joinGroup');
    expect(matchRoute('POST', '/v1/groups/g1:archive')?.operationId).toBe('archiveGroup');
    expect(matchRoute('GET', '/v1/groups/g1')?.operationId).toBe('getGroup');
    expect(matchRoute('POST', '/v1/groups/g1/settlements:record')?.operationId).toBe('recordSettlement');
    expect(matchRoute('POST', '/v1/groups/g1/settlements/K7Q2:confirm')?.operationId).toBe('confirmSettlement');
    expect(matchRoute('GET', '/v1/me/summary')?.service).toBe('ledger');
    expect(matchRoute('GET', '/v1/me')?.service).toBe('identity');
  });

  it('route ảnh chuyển khoản không nhầm với settlements', () => {
    expect(matchRoute('POST', '/v1/groups/g1/settlement-proofs:upload-url')?.operationId).toBe('createProofUploadUrl');
    expect(matchRoute('GET', '/v1/groups/g1/settlements/K7Q2/proof:download-url')?.operationId).toBe('getProofDownloadUrl');
    expect(matchRoute('POST', '/v1/groups/g1/settlements')?.operationId).toBe('createSettlement');
  });
});
