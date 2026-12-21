import { describe, expect, it } from 'vitest';
import { forwardHeaders, loadTargets } from '../src/targets.js';

const full = {
  IDENTITY_URL: 'identity-service:10000',
  GROUP_URL: 'https://group.example.com',
  EXPENSE_URL: 'http://expense:3003',
  LEDGER_URL: 'ledger:10000',
  NOTIFICATION_URL: 'notification:10000',
};

describe('loadTargets', () => {
  it('nhận cả host:port của Render lẫn URL đầy đủ', () => {
    const t = loadTargets(full);
    expect(t.identity.href).toBe('http://identity-service:10000/');
    expect(t.group.href).toBe('https://group.example.com/');
    expect(t.expense.port).toBe('3003');
  });

  it('báo đủ tên các biến còn thiếu', () => {
    expect(() => loadTargets({ IDENTITY_URL: 'a:1' })).toThrow(/GROUP_URL, EXPENSE_URL, LEDGER_URL, NOTIFICATION_URL/);
  });
});

describe('forwardHeaders', () => {
  it('giữ Authorization, bỏ hop-by-hop, đổi host và nối x-forwarded-for', () => {
    const h = forwardHeaders(
      { authorization: 'Bearer t', connection: 'keep-alive', host: 'api.gombill.app', 'x-forwarded-for': '1.1.1.1' },
      new URL('http://identity-service:10000'),
      '10.0.0.5',
    );
    expect(h).toEqual({ authorization: 'Bearer t', host: 'identity-service:10000', 'x-forwarded-for': '1.1.1.1, 10.0.0.5' });
  });
});
