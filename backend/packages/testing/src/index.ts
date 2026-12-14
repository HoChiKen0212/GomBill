import type { CloudEvent, EventPayload, EventType, MemberSnapshot, ServiceName } from '@gombill/contracts';

/** Biến môi trường để SDK nối Firebase Emulator Suite (cổng mặc định trong backend/firebase.json). */
export function useEmulators(projectId = 'demo-gombill'): void {
  process.env.GOOGLE_CLOUD_PROJECT ??= projectId;
  process.env.FIRESTORE_EMULATOR_HOST ??= '127.0.0.1:8080';
  process.env.FIREBASE_AUTH_EMULATOR_HOST ??= '127.0.0.1:9099';
  process.env.FIREBASE_STORAGE_EMULATOR_HOST ??= '127.0.0.1:9199';
  process.env.PUBSUB_EMULATOR_HOST ??= '127.0.0.1:8085';
  process.env.INTERNAL_AUTH_DISABLED ??= 'true';
}

let seq = 0;
const nextId = (prefix: string) => `${prefix}_${String(++seq).padStart(4, '0')}`;

export function cloudEvent<T extends EventType>(
  type: T,
  data: EventPayload<T>,
  opts: { source?: ServiceName; groupId?: string; id?: string } = {},
): CloudEvent<T> {
  return {
    specversion: '1.0',
    id: opts.id ?? nextId('evt'),
    type,
    source: `/services/${opts.source ?? 'group'}`,
    time: new Date().toISOString(),
    datacontenttype: 'application/json',
    ...(opts.groupId ? { groupid: opts.groupId } : {}),
    data,
  };
}

/** Body Pub/Sub push bọc một CloudEvent — để gọi POST /internal/events trong test. */
export function pushBody(event: CloudEvent): unknown {
  return { message: { data: Buffer.from(JSON.stringify(event)).toString('base64'), messageId: event.id }, subscription: 'test' };
}

/** Nhóm mẫu: A (Admin, uid_1), B (uid_2), C (khách). */
export function sampleGroupSnapshot(groupId = 'grp_1', version = 1) {
  const members: Record<string, MemberSnapshot> = {
    mem_01: { userId: 'uid_1', displayName: 'Nguyễn Văn A', role: 'ADMIN', status: 'ACTIVE', order: 0 },
    mem_02: { userId: 'uid_2', displayName: 'Trần Thị B', role: 'MEMBER', status: 'ACTIVE', order: 1 },
    mem_03: { userId: null, displayName: 'Lê Văn C', role: 'MEMBER', status: 'GUEST', order: 2 },
  };
  return {
    groupId,
    name: 'Du lịch Đà Lạt 2026',
    archived: false,
    version,
    memberUids: ['uid_1', 'uid_2'],
    members,
  };
}
