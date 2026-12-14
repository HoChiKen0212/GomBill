import 'reflect-metadata';
import type { CloudEvent } from '@gombill/contracts';
import { EventDispatcher } from '@gombill/platform';
import type { Transaction } from 'firebase-admin/firestore';
import { describe, expect, it, vi } from 'vitest';
import { Notifier } from '../src/application/notifier.js';
import { INBOX_RETENTION_MS, type InboxDoc } from '../src/domain/notification.js';
import { NotificationEventHandlers } from '../src/events/notification-event.handlers.js';
import { NotificationRepository } from '../src/infrastructure/notification.repository.js';

const DAY = 24 * 3_600_000;

/** Firestore giả, chỉ đủ cho các đường dẫn mà NotificationRepository dùng; ghi lại mọi lệnh xóa. */
function fakeFirestore(devices: { id: string; uid: string; expoPushToken: string }[]) {
  const deleted: string[] = [];
  const recursivelyDeleted: string[] = [];
  const docRef = (path: string): Record<string, unknown> => ({
    path,
    id: path.split('/').at(-1),
    delete: async () => {
      deleted.push(path);
    },
    collection: (name: string) => colRef(`${path}/${name}`),
  });
  const colRef = (path: string) => ({
    path,
    doc: (id: string) => docRef(`${path}/${id}`),
    where: (field: 'uid' | 'expoPushToken', op: string, values: string[]) => ({
      get: async () => ({
        docs: path === 'devices' && op === 'in'
          ? devices.filter((d) => values.includes(d[field])).map((d) => ({ id: d.id, data: () => d, ref: docRef(`devices/${d.id}`) }))
          : [],
      }),
    }),
  });
  const db = {
    collection: (name: string) => colRef(name),
    recursiveDelete: async (ref: { path: string }) => {
      recursivelyDeleted.push(ref.path);
    },
  };
  return { db, deleted, recursivelyDeleted };
}

const DEVICES = [
  { id: 'inst_a1', uid: 'uid_a', expoPushToken: 'ExponentPushToken[a1]' },
  { id: 'inst_a2', uid: 'uid_a', expoPushToken: 'ExponentPushToken[a2]' },
  { id: 'inst_b1', uid: 'uid_b', expoPushToken: 'ExponentPushToken[b1]' },
];

describe('K4 — xóa dữ liệu thông báo khi xóa tài khoản (NFR-05)', () => {
  it('xóa mọi thiết bị, tùy chọn và toàn bộ hộp thư của đúng người dùng', async () => {
    const f = fakeFirestore(DEVICES);
    const repo = new NotificationRepository(f.db as never);

    await repo.deleteUserData('uid_a');

    expect(f.deleted.sort()).toEqual(['devices/inst_a1', 'devices/inst_a2', 'preferences/uid_a']);
    expect(f.recursivelyDeleted).toEqual(['users/uid_a/inbox']);
  });

  it('không đụng tới dữ liệu của người khác', async () => {
    const f = fakeFirestore(DEVICES);
    await new NotificationRepository(f.db as never).deleteUserData('uid_a');
    expect(f.deleted.some((p) => p.includes('uid_b') || p.endsWith('inst_b1'))).toBe(false);
    expect(f.recursivelyDeleted.some((p) => p.includes('uid_b'))).toBe(false);
  });

  it('người dùng không có thiết bị: vẫn xóa tùy chọn và hộp thư', async () => {
    const f = fakeFirestore(DEVICES);
    await new NotificationRepository(f.db as never).deleteUserData('uid_c');
    expect(f.deleted).toEqual(['preferences/uid_c']);
    expect(f.recursivelyDeleted).toEqual(['users/uid_c/inbox']);
  });

  it('chạy lại (Pub/Sub gửi lại sự kiện) vẫn an toàn', async () => {
    const f = fakeFirestore(DEVICES);
    const repo = new NotificationRepository(f.db as never);
    await repo.deleteUserData('uid_a');
    await expect(repo.deleteUserData('uid_a')).resolves.toBeUndefined();
  });

  it('sự kiện gombill.user.deleted.v1 gọi deleteUserData với uid trong payload', async () => {
    const dispatcher = new EventDispatcher();
    const repo = { deleteUserData: vi.fn(async () => {}) };
    const handlers = new NotificationEventHandlers(dispatcher, {} as never, repo as never, {} as never, {} as never);
    handlers.onModuleInit();

    const event = {
      specversion: '1.0',
      id: 'evt_1',
      type: 'gombill.user.deleted.v1',
      source: '/services/identity',
      time: new Date().toISOString(),
      datacontenttype: 'application/json',
      data: { uid: 'uid_a' },
    } as unknown as CloudEvent;
    await dispatcher.dispatch(event);

    expect(repo.deleteUserData).toHaveBeenCalledTimes(1);
    expect(repo.deleteUserData).toHaveBeenCalledWith('uid_a');
  });
});

describe('K5 — hộp thư giữ 90 ngày', () => {
  function writeOne() {
    const created: { path: string; doc: InboxDoc }[] = [];
    const tx = { create: (ref: { path: string }, doc: InboxDoc) => created.push({ path: ref.path, doc }) };
    const repo = { inboxCol: (uid: string) => ({ doc: (id: string) => ({ path: `users/${uid}/inbox/${id}` }) }) };
    const notifier = new Notifier(repo as never, {} as never);
    const out = notifier.writeInbox(tx as unknown as Transaction, [
      { uid: 'uid_a', type: 'REMINDER', title: 'Nhắc nợ', body: 'Nhóm Đà Lạt', data: { groupId: 'g1' } },
    ]);
    return { created, out };
  }

  it('INBOX_RETENTION_MS = 90 ngày', () => {
    expect(INBOX_RETENTION_MS).toBe(90 * DAY);
  });

  it('mỗi mục hộp thư có expireAt = createdAt + 90 ngày', () => {
    const { created } = writeOne();
    expect(created).toHaveLength(1);
    const doc = created[0]!.doc;
    expect(doc.expireAt.toMillis() - doc.createdAt.toMillis()).toBe(90 * DAY);
    expect(doc.read).toBe(false);
    expect(doc.data).toEqual({ groupId: 'g1', type: 'REMINDER' });
  });

  it('expireAt không lọt vào payload push gửi cho thiết bị', () => {
    const { created, out } = writeOne();
    const id = created[0]!.path.split('/').at(-1);
    expect(out[0]!.data).toEqual({ groupId: 'g1', type: 'REMINDER', notificationId: id });
    expect(JSON.stringify(out)).not.toContain('expireAt');
  });
});
