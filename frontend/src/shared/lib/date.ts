import type { Timestamp } from 'firebase/firestore';

/** Giờ Việt Nam cho mọi hiển thị ngày (FE-03 mục 2) */
const TZ = 'Asia/Ho_Chi_Minh';

export function vietnamCalendarDay(value: Date): Date {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: TZ, year: 'numeric', month: 'numeric', day: 'numeric',
  }).formatToParts(value);
  const part = (key: string) => Number(parts.find(p => p.type === key)?.value);
  return new Date(Date.UTC(part('year'), part('month') - 1, part('day')));
}

export function toDate(value: Timestamp | Date | string | null | undefined): Date | null {
  if (!value) return null;
  if (value instanceof Date) return value;
  if (typeof value === 'string') return new Date(value);
  return value.toDate();
}

/** "14/12/2026" */
export function formatDate(value: Timestamp | Date | string | null | undefined): string {
  const d = toDate(value);
  return d ? d.toLocaleDateString('vi-VN', { timeZone: TZ, day: '2-digit', month: '2-digit', year: 'numeric' }) : '';
}

/** "21:05 14/12" */
export function formatDateTime(value: Timestamp | Date | string | null | undefined): string {
  const d = toDate(value);
  if (!d) return '';
  const time = d.toLocaleTimeString('vi-VN', { timeZone: TZ, hour: '2-digit', minute: '2-digit' });
  const day = d.toLocaleDateString('vi-VN', { timeZone: TZ, day: '2-digit', month: '2-digit' });
  return `${time} ${day}`;
}
