import { Timestamp } from 'firebase-admin/firestore';

export type TimeLike = Timestamp | Date | string | null | undefined;

export function toIso(value: TimeLike): string | null {
  if (value === null || value === undefined) return null;
  if (value instanceof Timestamp) return value.toDate().toISOString();
  if (value instanceof Date) return value.toISOString();
  return new Date(value).toISOString();
}

/** Như toIso nhưng bắt buộc có giá trị (trường bắt buộc trong response). */
export function iso(value: TimeLike): string {
  return toIso(value) ?? new Date(0).toISOString();
}

export function toDate(value: TimeLike): Date | null {
  if (value === null || value === undefined) return null;
  if (value instanceof Timestamp) return value.toDate();
  if (value instanceof Date) return value;
  return new Date(value);
}

export const now = () => Timestamp.now();
export const tsFromMillis = (ms: number) => Timestamp.fromMillis(ms);
export const HOUR_MS = 3_600_000;
export const DAY_MS = 24 * HOUR_MS;
